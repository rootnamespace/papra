import { createPrefixedIdRegex } from '../shared/random/ids.constants.models';

export const DOCUMENT_REQUEST_ID_PREFIX = 'dreq';
export const DOCUMENT_REQUEST_ID_REGEX = createPrefixedIdRegex({
  prefix: DOCUMENT_REQUEST_ID_PREFIX,
});

export const DOCUMENT_REQUEST_TOKEN_LENGTH = 64;
export const DOCUMENT_REQUEST_TOKEN_REGEX = new RegExp(
  `^[a-z0-9]{${DOCUMENT_REQUEST_TOKEN_LENGTH}}$`,
  'i',
);

export const DOCUMENT_REQUEST_TITLE_MAX_LENGTH = 255;
export const DOCUMENT_REQUEST_DESCRIPTION_MAX_LENGTH = 2_000;
export const DOCUMENT_REQUEST_MAX_UPLOADS_LIMIT = 10_000;
export const DOCUMENT_REQUEST_UPLOADER_NAME_MAX_LENGTH = 255;
export const DOCUMENT_REQUEST_UPLOADER_MESSAGE_MAX_LENGTH = 2_000;
