import type { Context, RouteDefinitionContext } from '../app/server.types';
import * as v from 'valibot';
import { requireAuthentication } from '../app/auth/auth.middleware';
import { getUser } from '../app/auth/auth.models';
import { scopeKvStoreForRateLimit } from '../app/rate-limit/rate-limit.kv-store';
import { checkRateLimit } from '../app/rate-limit/rate-limit.usecases';
import { isDocumentSizeLimitEnabled } from '../documents/documents.models';
import { createDocumentsRepository } from '../documents/documents.repository';
import { createDocumentCreationUsecase } from '../documents/documents.usecases';
import { joinKeyParts } from '../kv-store/kv-store.models';
import { organizationIdSchema } from '../organizations/organization.schemas';
import { createOrganizationsRepository } from '../organizations/organizations.repository';
import { ensureUserIsInOrganization } from '../organizations/organizations.usecases';
import { createPlanEntitlementsRepository } from '../plan-entitlements/plan-entitlements.repository';
import { createPlansRepository } from '../plans/plans.repository';
import { getOrganizationPlan } from '../plans/plans.usecases';
import { getFileStreamFromMultipartForm } from '../shared/streams/file-upload';
import { validateJsonBody, validateParams } from '../shared/validation/validation';
import { createSubscriptionsRepository } from '../subscriptions/subscriptions.repository';
import { createTagsRepository } from '../tags/tags.repository';
import { createDocumentRequestInvalidUploadFieldsError } from './document-requests.errors';
import {
  formatDocumentRequestForApi,
  formatPublicDocumentRequest,
} from './document-requests.models';
import { createDocumentRequestsRepository } from './document-requests.repository';
import {
  createDocumentRequestBodySchema,
  documentRequestIdSchema,
  documentRequestTokenSchema,
  documentRequestUploadFieldsSchema,
  updateDocumentRequestBodySchema,
  verifyDocumentRequestPasswordBodySchema,
} from './document-requests.schemas';
import {
  createDocumentRequest,
  ensureDocumentRequestAccessGranted,
  resolveUsableDocumentRequestByToken,
  updateDocumentRequest,
  uploadDocumentThroughRequest,
  verifyDocumentRequestPassword,
} from './document-requests.usecases';

export function registerDocumentRequestsRoutes(context: RouteDefinitionContext) {
  // Organization-scoped management endpoints (authenticated)
  setupCreateDocumentRequestRoute(context);
  setupGetOrganizationDocumentRequestsRoute(context);
  setupUpdateDocumentRequestRoute(context);
  setupDeleteDocumentRequestRoute(context);

  // Public endpoints (no authentication)
  setupGetPublicDocumentRequestRoute(context);
  setupVerifyDocumentRequestPasswordRoute(context);
  setupUploadThroughDocumentRequestRoute(context);
}

function getAccessToken({ context }: { context: Context }) {
  const authorization = context.req.header('Authorization');

  if (authorization !== undefined && authorization.startsWith('Bearer ')) {
    return { accessToken: authorization.slice('Bearer '.length) };
  }

  return { accessToken: undefined };
}

function setupCreateDocumentRequestRoute({ app, db, config }: RouteDefinitionContext) {
  app.post(
    '/api/organizations/:organizationId/document-requests',
    requireAuthentication({ apiKeyPermissions: ['documents:create'] }),
    validateParams(v.strictObject({ organizationId: organizationIdSchema })),
    validateJsonBody(createDocumentRequestBodySchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');
      const body = context.req.valid('json');

      const organizationsRepository = createOrganizationsRepository({ db });
      await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository });

      const { documentRequest, tagIds } = await createDocumentRequest({
        ...body,
        organizationId,
        userId,
        documentRequestsRepository: createDocumentRequestsRepository({ db }),
        tagsRepository: createTagsRepository({ db }),
        config,
      });

      return context.json(
        { documentRequest: formatDocumentRequestForApi({ documentRequest, tagIds, config }) },
        201,
      );
    },
  );
}

function setupGetOrganizationDocumentRequestsRoute({ app, db, config }: RouteDefinitionContext) {
  app.get(
    '/api/organizations/:organizationId/document-requests',
    requireAuthentication({ apiKeyPermissions: ['documents:read'] }),
    validateParams(v.strictObject({ organizationId: organizationIdSchema })),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId } = context.req.valid('param');

      const organizationsRepository = createOrganizationsRepository({ db });
      await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository });

      const documentRequestsRepository = createDocumentRequestsRepository({ db });
      const { documentRequests } = await documentRequestsRepository.getOrganizationDocumentRequests(
        { organizationId },
      );

      return context.json({
        documentRequests: documentRequests.map(({ documentRequest, tagIds }) =>
          formatDocumentRequestForApi({ documentRequest, tagIds, config }),
        ),
      });
    },
  );
}

function setupUpdateDocumentRequestRoute({ app, db, config }: RouteDefinitionContext) {
  app.patch(
    '/api/organizations/:organizationId/document-requests/:documentRequestId',
    requireAuthentication({ apiKeyPermissions: ['documents:create'] }),
    validateParams(
      v.strictObject({
        organizationId: organizationIdSchema,
        documentRequestId: documentRequestIdSchema,
      }),
    ),
    validateJsonBody(updateDocumentRequestBodySchema),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, documentRequestId } = context.req.valid('param');
      const body = context.req.valid('json');

      const organizationsRepository = createOrganizationsRepository({ db });
      await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository });

      const { documentRequest, tagIds } = await updateDocumentRequest({
        ...body,
        documentRequestId,
        organizationId,
        documentRequestsRepository: createDocumentRequestsRepository({ db }),
        tagsRepository: createTagsRepository({ db }),
      });

      return context.json({
        documentRequest: formatDocumentRequestForApi({ documentRequest, tagIds, config }),
      });
    },
  );
}

function setupDeleteDocumentRequestRoute({ app, db }: RouteDefinitionContext) {
  app.delete(
    '/api/organizations/:organizationId/document-requests/:documentRequestId',
    requireAuthentication({ apiKeyPermissions: ['documents:create'] }),
    validateParams(
      v.strictObject({
        organizationId: organizationIdSchema,
        documentRequestId: documentRequestIdSchema,
      }),
    ),
    async (context) => {
      const { userId } = getUser({ context });
      const { organizationId, documentRequestId } = context.req.valid('param');

      const organizationsRepository = createOrganizationsRepository({ db });
      await ensureUserIsInOrganization({ userId, organizationId, organizationsRepository });

      const documentRequestsRepository = createDocumentRequestsRepository({ db });
      await documentRequestsRepository.deleteDocumentRequest({ documentRequestId, organizationId });

      return context.body(null, 204);
    },
  );
}

function setupGetPublicDocumentRequestRoute({
  app,
  db,
  config,
  kvStore,
  planEntitlementDefinitionRegistry,
}: RouteDefinitionContext) {
  app.get(
    '/api/document-requests/:documentRequestToken',
    validateParams(v.strictObject({ documentRequestToken: documentRequestTokenSchema })),
    async (context) => {
      const { documentRequestToken } = context.req.valid('param');
      const { accessToken } = getAccessToken({ context });

      await checkRateLimit({
        ...config.documentRequests.requestAccessRateLimit,
        key: joinKeyParts(['public-document-request-access', documentRequestToken]),
        kvStore: scopeKvStoreForRateLimit({ kvStore }),
      });

      const { documentRequest, organization } = await resolveUsableDocumentRequestByToken({
        documentRequestToken,
        documentRequestsRepository: createDocumentRequestsRepository({ db }),
        organizationsRepository: createOrganizationsRepository({ db }),
      });

      await ensureDocumentRequestAccessGranted({ documentRequest, accessToken, config });

      const { organizationPlan } = await getOrganizationPlan({
        organizationId: documentRequest.organizationId,
        plansRepository: createPlansRepository({ config }),
        subscriptionsRepository: createSubscriptionsRepository({ db }),
        planEntitlementsRepository: createPlanEntitlementsRepository({ db }),
        planEntitlementDefinitionRegistry,
      });
      const { maxFileSize } = organizationPlan.limits;

      return context.json({
        documentRequest: formatPublicDocumentRequest({
          documentRequest,
          organizationName: organization.name,
          maxFileSize: isDocumentSizeLimitEnabled({ maxUploadSize: maxFileSize })
            ? maxFileSize
            : null,
        }),
      });
    },
  );
}

function setupVerifyDocumentRequestPasswordRoute({
  app,
  db,
  config,
  kvStore,
}: RouteDefinitionContext) {
  app.post(
    '/api/document-requests/:documentRequestToken/verify',
    validateParams(v.strictObject({ documentRequestToken: documentRequestTokenSchema })),
    validateJsonBody(verifyDocumentRequestPasswordBodySchema),
    async (context) => {
      const { documentRequestToken } = context.req.valid('param');
      const { password } = context.req.valid('json');

      // Strong rate limit per token to prevent distributed brute-force
      await checkRateLimit({
        ...config.documentRequests.passwordVerificationRateLimit,
        key: joinKeyParts(['public-document-request-password-verification', documentRequestToken]),
        kvStore: scopeKvStoreForRateLimit({ kvStore }),
      });

      const { accessToken } = await verifyDocumentRequestPassword({
        documentRequestToken,
        password,
        documentRequestsRepository: createDocumentRequestsRepository({ db }),
        organizationsRepository: createOrganizationsRepository({ db }),
        config,
      });

      return context.json({ accessToken });
    },
  );
}

function setupUploadThroughDocumentRequestRoute({ app, ...deps }: RouteDefinitionContext) {
  const { config, db, kvStore, eventServices, planEntitlementDefinitionRegistry } = deps;

  app.post(
    '/api/document-requests/:documentRequestToken/upload',
    validateParams(v.strictObject({ documentRequestToken: documentRequestTokenSchema })),
    async (context) => {
      const { documentRequestToken } = context.req.valid('param');
      const { accessToken } = getAccessToken({ context });

      // Prevent abuse of public request links as an unbounded upload endpoint
      await checkRateLimit({
        ...config.documentRequests.uploadRateLimit,
        key: joinKeyParts(['public-document-request-upload', documentRequestToken]),
        kvStore: scopeKvStoreForRateLimit({ kvStore }),
      });

      const documentRequestsRepository = createDocumentRequestsRepository({ db });

      const { documentRequest } = await resolveUsableDocumentRequestByToken({
        documentRequestToken,
        documentRequestsRepository,
        organizationsRepository: createOrganizationsRepository({ db }),
      });

      await ensureDocumentRequestAccessGranted({ documentRequest, accessToken, config });

      const { organizationPlan } = await getOrganizationPlan({
        organizationId: documentRequest.organizationId,
        plansRepository: createPlansRepository({ config }),
        subscriptionsRepository: createSubscriptionsRepository({ db }),
        planEntitlementsRepository: createPlanEntitlementsRepository({ db }),
        planEntitlementDefinitionRegistry,
      });
      const { maxFileSize } = organizationPlan.limits;

      const { fileStream, fileName, mimeType, fields } = await getFileStreamFromMultipartForm({
        body: context.req.raw.body,
        headers: context.req.header(),
        maxFileSize: isDocumentSizeLimitEnabled({ maxUploadSize: maxFileSize })
          ? maxFileSize
          : undefined,
      });

      const fieldsParseResult = v.safeParse(documentRequestUploadFieldsSchema, fields);

      if (!fieldsParseResult.success) {
        fileStream.resume();
        throw createDocumentRequestInvalidUploadFieldsError();
      }

      const { uploaderName, message } = fieldsParseResult.output;

      await uploadDocumentThroughRequest({
        documentRequest,
        fileStream,
        fileName,
        mimeType,
        uploaderName,
        message,
        createDocument: createDocumentCreationUsecase({ ...deps }),
        documentRequestsRepository,
        documentsRepository: createDocumentsRepository({ db }),
        tagsRepository: createTagsRepository({ db }),
        eventServices,
      });

      return context.body(null, 204);
    },
  );
}
