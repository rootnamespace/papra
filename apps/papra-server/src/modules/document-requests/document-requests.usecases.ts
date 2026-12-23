import type { Readable } from 'node:stream';
import type { EventServices } from '../app/events/events.services';
import type { Config } from '../config/config.types';
import type { DocumentsRepository } from '../documents/documents.repository';
import type { CreateDocumentUsecase } from '../documents/documents.usecases';
import type { OrganizationsRepository } from '../organizations/organizations.repository';
import type { Clock } from '../shared/clock/clock.types';
import type { TagsRepository } from '../tags/tags.repository';
import type { DocumentRequestsRepository } from './document-requests.repository';
import type { DbSelectableDocumentRequest } from './document-requests.types';
import { safely } from '@corentinth/chisels';
import {
  hashPassword,
  verifyPassword,
} from '../document-share-links/document-share-links.password';
import { DOCUMENT_ALREADY_EXISTS_ERROR_CODE } from '../documents/documents.errors';
import { systemClock } from '../shared/clock/clock';
import { isErrorWithCode } from '../shared/errors/errors';
import { isNil } from '../shared/utils';
import { createTagNotFoundError } from '../tags/tags.errors';
import { applyTagsToDocuments } from '../tags/tags.usecases';
import {
  isDocumentRequestAccessTokenValid,
  issueDocumentRequestAccessToken,
} from './document-requests.access-token';
import {
  createDocumentRequestGoneError,
  createDocumentRequestInvalidPasswordError,
  createDocumentRequestLimitReachedError,
  createDocumentRequestNotFoundError,
  createDocumentRequestNotPasswordProtectedError,
  createDocumentRequestPasswordRequiredError,
  createDocumentRequestUploadLimitReachedError,
} from './document-requests.errors';
import {
  buildDocumentRequestUploadNotes,
  generateDocumentRequestToken,
  hasDocumentRequestReachedUploadLimit,
  isDocumentRequestExpired,
} from './document-requests.models';

async function resolvePasswordHash({ password }: { password: string | undefined | null }) {
  if (password === undefined) {
    return { passwordHash: undefined };
  }

  // null explicitly removes the password in updates
  if (password === null) {
    return { passwordHash: null };
  }

  const { passwordHash } = await hashPassword({ password });
  return { passwordHash };
}

// Tags are applied to uploaded documents later, so they must belong to the request organization
async function ensureTagsBelongToOrganization({
  tagIds,
  organizationId,
  tagsRepository,
}: {
  tagIds: string[] | undefined;
  organizationId: string;
  tagsRepository: TagsRepository;
}) {
  if (isNil(tagIds) || tagIds.length === 0) {
    return;
  }

  const uniqueTagIds = [...new Set(tagIds)];
  const { tags } = await tagsRepository.getTagsByIds({ tagIds: uniqueTagIds, organizationId });

  if (tags.length !== uniqueTagIds.length) {
    throw createTagNotFoundError();
  }
}

export async function createDocumentRequest({
  organizationId,
  userId,
  title,
  description,
  expiresAt,
  password,
  maxUploads,
  tagIds = [],
  documentRequestsRepository,
  tagsRepository,
  config,
}: {
  organizationId: string;
  userId: string;
  title: string;
  description?: string | null;
  expiresAt?: Date | null;
  password?: string;
  maxUploads?: number | null;
  tagIds?: string[];
  documentRequestsRepository: DocumentRequestsRepository;
  tagsRepository: TagsRepository;
  config: Config;
}) {
  const { documentRequestsCount } =
    await documentRequestsRepository.countOrganizationDocumentRequests({ organizationId });

  if (documentRequestsCount >= config.documentRequests.maxRequestsPerOrganization) {
    throw createDocumentRequestLimitReachedError();
  }

  await ensureTagsBelongToOrganization({ tagIds, organizationId, tagsRepository });

  const { token } = generateDocumentRequestToken();
  const { passwordHash } = await resolvePasswordHash({ password });

  const { documentRequest } = await documentRequestsRepository.createDocumentRequest({
    organizationId,
    createdBy: userId,
    title,
    description,
    expiresAt,
    passwordHash,
    maxUploads,
    token,
    tagIds,
  });

  return { documentRequest, tagIds: [...new Set(tagIds)] };
}

export async function updateDocumentRequest({
  documentRequestId,
  organizationId,
  title,
  description,
  expiresAt,
  password,
  maxUploads,
  isEnabled,
  tagIds,
  documentRequestsRepository,
  tagsRepository,
}: {
  documentRequestId: string;
  organizationId: string;
  title?: string;
  description?: string | null;
  expiresAt?: Date | null;
  password?: string | null;
  maxUploads?: number | null;
  isEnabled?: boolean;
  tagIds?: string[];
  documentRequestsRepository: DocumentRequestsRepository;
  tagsRepository: TagsRepository;
}) {
  await ensureTagsBelongToOrganization({ tagIds, organizationId, tagsRepository });

  const { passwordHash } = await resolvePasswordHash({ password });

  const { documentRequest } = await documentRequestsRepository.updateDocumentRequest({
    documentRequestId,
    organizationId,
    title,
    description,
    expiresAt,
    passwordHash,
    maxUploads,
    isEnabled,
    tagIds,
  });

  const { tagIds: updatedTagIds } = await documentRequestsRepository.getDocumentRequestTagIds({
    documentRequestId,
  });

  return { documentRequest, tagIds: updatedTagIds };
}

// Resolves a request by its public token, throwing 404 if unknown and 410 if it no longer accepts uploads.
export async function resolveUsableDocumentRequestByToken({
  documentRequestToken,
  documentRequestsRepository,
  organizationsRepository,
  clock = systemClock,
}: {
  documentRequestToken: string;
  documentRequestsRepository: DocumentRequestsRepository;
  organizationsRepository: OrganizationsRepository;
  clock?: Clock;
}) {
  const { documentRequest } = await documentRequestsRepository.getDocumentRequestByToken({
    token: documentRequestToken,
  });

  if (!documentRequest) {
    throw createDocumentRequestNotFoundError();
  }

  const { organization } = await organizationsRepository.getOrganizationById({
    organizationId: documentRequest.organizationId,
  });

  if (!organization || !isNil(organization.deletedAt)) {
    throw createDocumentRequestGoneError();
  }

  if (!documentRequest.isEnabled || isDocumentRequestExpired({ documentRequest, clock })) {
    throw createDocumentRequestGoneError();
  }

  if (hasDocumentRequestReachedUploadLimit({ documentRequest })) {
    throw createDocumentRequestUploadLimitReachedError();
  }

  return { documentRequest, organization };
}

// Throws 401 when the request is password protected and no valid access token was provided.
export async function ensureDocumentRequestAccessGranted({
  documentRequest,
  accessToken,
  config,
  clock = systemClock,
}: {
  documentRequest: DbSelectableDocumentRequest;
  accessToken: string | undefined;
  config: Config;
  clock?: Clock;
}) {
  if (isNil(documentRequest.passwordHash)) {
    return;
  }

  const { isValid } = await isDocumentRequestAccessTokenValid({
    accessToken,
    documentRequestId: documentRequest.id,
    passwordHash: documentRequest.passwordHash,
    authSecret: config.auth.secret,
    clock,
  });

  if (!isValid) {
    throw createDocumentRequestPasswordRequiredError();
  }
}

export async function verifyDocumentRequestPassword({
  documentRequestToken,
  password,
  documentRequestsRepository,
  organizationsRepository,
  config,
  clock = systemClock,
}: {
  documentRequestToken: string;
  password: string;
  documentRequestsRepository: DocumentRequestsRepository;
  organizationsRepository: OrganizationsRepository;
  config: Config;
  clock?: Clock;
}) {
  const { documentRequest } = await resolveUsableDocumentRequestByToken({
    documentRequestToken,
    documentRequestsRepository,
    organizationsRepository,
    clock,
  });

  if (documentRequest.passwordHash === null) {
    throw createDocumentRequestNotPasswordProtectedError();
  }

  const { isValid } = await verifyPassword({
    password,
    passwordHash: documentRequest.passwordHash,
  });

  if (!isValid) {
    throw createDocumentRequestInvalidPasswordError();
  }

  const { accessToken } = await issueDocumentRequestAccessToken({
    documentRequestId: documentRequest.id,
    passwordHash: documentRequest.passwordHash,
    authSecret: config.auth.secret,
    ttlMinutes: config.documentRequests.accessTokenTtlMinutes,
    clock,
  });

  return { accessToken };
}

// Stores a file sent through a public request. The uploader never learns anything about the organization
// documents: a file that already exists is silently accepted without touching the existing document.
export async function uploadDocumentThroughRequest({
  documentRequest,
  fileStream,
  fileName,
  mimeType,
  uploaderName,
  message,
  createDocument,
  documentRequestsRepository,
  documentsRepository,
  tagsRepository,
  eventServices,
}: {
  documentRequest: DbSelectableDocumentRequest;
  fileStream: Readable;
  fileName: string;
  mimeType: string;
  uploaderName?: string;
  message?: string;
  createDocument: CreateDocumentUsecase;
  documentRequestsRepository: DocumentRequestsRepository;
  documentsRepository: DocumentsRepository;
  tagsRepository: TagsRepository;
  eventServices: EventServices;
}) {
  const { organizationId } = documentRequest;

  const { isReserved } = await documentRequestsRepository.reserveUploadSlot({
    documentRequestId: documentRequest.id,
  });

  if (!isReserved) {
    fileStream.resume();
    throw createDocumentRequestUploadLimitReachedError();
  }

  const [result, error] = await safely(
    createDocument({ fileStream, fileName, mimeType, organizationId }),
  );

  if (error) {
    await documentRequestsRepository.releaseUploadSlot({ documentRequestId: documentRequest.id });

    if (isErrorWithCode({ error, code: DOCUMENT_ALREADY_EXISTS_ERROR_CODE })) {
      return;
    }

    throw error;
  }

  const { document } = result;

  const { tagIds } = await documentRequestsRepository.getDocumentRequestTagIds({
    documentRequestId: documentRequest.id,
  });

  const { notes } = buildDocumentRequestUploadNotes({
    requestTitle: documentRequest.title,
    uploaderName,
    message,
    existingNotes: document.notes,
  });

  await Promise.all([
    documentsRepository.updateDocument({ documentId: document.id, organizationId, notes }),
    applyTagsToDocuments({
      documentIds: [document.id],
      addTagIds: tagIds,
      organizationId,
      tagsRepository,
      eventServices,
    }),
  ]);
}
