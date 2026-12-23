import * as v from 'valibot';
import { createRegexSchema } from '../shared/schemas/string.schemas';
import { tagIdSchema } from '../tags/tags.schemas';
import {
  DOCUMENT_REQUEST_DESCRIPTION_MAX_LENGTH,
  DOCUMENT_REQUEST_ID_REGEX,
  DOCUMENT_REQUEST_MAX_UPLOADS_LIMIT,
  DOCUMENT_REQUEST_TITLE_MAX_LENGTH,
  DOCUMENT_REQUEST_TOKEN_REGEX,
  DOCUMENT_REQUEST_UPLOADER_MESSAGE_MAX_LENGTH,
  DOCUMENT_REQUEST_UPLOADER_NAME_MAX_LENGTH,
} from './document-requests.constants';

export const documentRequestIdSchema = createRegexSchema(DOCUMENT_REQUEST_ID_REGEX);
export const documentRequestTokenSchema = createRegexSchema(DOCUMENT_REQUEST_TOKEN_REGEX);

const titleSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(DOCUMENT_REQUEST_TITLE_MAX_LENGTH),
);
const descriptionSchema = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(DOCUMENT_REQUEST_DESCRIPTION_MAX_LENGTH),
);
const passwordSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(256));
const expiresAtSchema = v.pipe(v.string(), v.isoTimestamp(), v.toDate());
const maxUploadsSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(1),
  v.maxValue(DOCUMENT_REQUEST_MAX_UPLOADS_LIMIT),
);
const tagIdsSchema = v.pipe(v.array(tagIdSchema), v.maxLength(50));

export const createDocumentRequestBodySchema = v.strictObject({
  title: titleSchema,
  description: v.optional(v.nullable(descriptionSchema)),
  expiresAt: v.optional(v.nullable(expiresAtSchema)),
  password: v.optional(passwordSchema),
  maxUploads: v.optional(v.nullable(maxUploadsSchema)),
  tagIds: v.optional(tagIdsSchema, []),
});

export const updateDocumentRequestBodySchema = v.pipe(
  v.strictObject({
    title: v.optional(titleSchema),
    description: v.optional(v.nullable(descriptionSchema)),
    expiresAt: v.optional(v.nullable(expiresAtSchema)),
    password: v.optional(v.nullable(passwordSchema)),
    maxUploads: v.optional(v.nullable(maxUploadsSchema)),
    tagIds: v.optional(tagIdsSchema),
    isEnabled: v.optional(v.boolean()),
  }),
  v.check(
    (data) => Object.values(data).some((value) => value !== undefined),
    'At least one field must be provided',
  ),
);

export const verifyDocumentRequestPasswordBodySchema = v.strictObject({
  password: passwordSchema,
});

const emptyToUndefined = (value: string) => (value === '' ? undefined : value);

// Text fields sent alongside the file in the public upload multipart form
export const documentRequestUploadFieldsSchema = v.object({
  uploaderName: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(DOCUMENT_REQUEST_UPLOADER_NAME_MAX_LENGTH),
      v.transform(emptyToUndefined),
    ),
  ),
  message: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(DOCUMENT_REQUEST_UPLOADER_MESSAGE_MAX_LENGTH),
      v.transform(emptyToUndefined),
    ),
  ),
});
