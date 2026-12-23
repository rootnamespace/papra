import type { ConfigDefinition } from 'figue';
import * as v from 'valibot';
import { RATE_LIMIT_CONFIG_FORMAT_DOC } from '../app/rate-limit/rate-limit.config.constants';
import { rateLimitConfigSchema } from '../app/rate-limit/rate-limit.config.schemas';
import { urlSchema } from '../config/config.schemas';
import { coercedStrictlyPositiveIntegerSchema } from '../shared/schemas/number.schemas';

export const documentRequestsConfig = {
  baseUrl: {
    doc: "The base URL used to generate document request links, if not specified it'll use the application `APP_BASE_URL` and the `CLIENT_BASE_URL` as fallback.",
    schema: v.optional(urlSchema),
    env: 'DOCUMENT_REQUESTS_BASE_URL',
    default: undefined,
  },
  maxRequestsPerOrganization: {
    doc: 'The maximum number of document requests an organization can have at the same time.',
    schema: coercedStrictlyPositiveIntegerSchema,
    default: 100,
    env: 'DOCUMENT_REQUESTS_MAX_REQUESTS_PER_ORGANIZATION',
  },
  accessTokenTtlMinutes: {
    doc: 'The lifetime, in minutes, of the access token issued after a successful document request password verification.',
    schema: coercedStrictlyPositiveIntegerSchema,
    default: 60,
    env: 'DOCUMENT_REQUESTS_ACCESS_TOKEN_TTL_MINUTES',
  },
  passwordVerificationRateLimit: {
    doc: `The rate limit applied to document request password verification attempts, per request link, to prevent brute-force attacks. ${RATE_LIMIT_CONFIG_FORMAT_DOC}`,
    schema: rateLimitConfigSchema,
    default: '30/1h',
    env: 'DOCUMENT_REQUESTS_PASSWORD_VERIFICATION_RATE_LIMIT',
  },
  requestAccessRateLimit: {
    doc: `The rate limit applied to viewing a document request page, per request link. ${RATE_LIMIT_CONFIG_FORMAT_DOC}`,
    schema: rateLimitConfigSchema,
    default: '3600/1h',
    env: 'DOCUMENT_REQUESTS_ACCESS_RATE_LIMIT',
  },
  uploadRateLimit: {
    doc: `The rate limit applied to file uploads through a document request, per request link. ${RATE_LIMIT_CONFIG_FORMAT_DOC}`,
    schema: rateLimitConfigSchema,
    default: '200/1h',
    env: 'DOCUMENT_REQUESTS_UPLOAD_RATE_LIMIT',
  },
} as const satisfies ConfigDefinition;
