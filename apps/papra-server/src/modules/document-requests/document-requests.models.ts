import type { Config } from '../config/config.types';
import type { Clock } from '../shared/clock/clock.types';
import type { DbSelectableDocumentRequest } from './document-requests.types';
import { buildUrl } from '@corentinth/chisels';
import { getClientBaseUrl } from '../config/config.models';
import { omit } from '../shared/objects';
import { generateId } from '../shared/random/ids';
import { generateRandomString } from '../shared/random/random.services';
import { isNil } from '../shared/utils';
import {
  DOCUMENT_REQUEST_ID_PREFIX,
  DOCUMENT_REQUEST_TOKEN_LENGTH,
} from './document-requests.constants';

export function generateDocumentRequestId() {
  return generateId({ prefix: DOCUMENT_REQUEST_ID_PREFIX });
}

export function generateDocumentRequestToken() {
  return { token: generateRandomString({ length: DOCUMENT_REQUEST_TOKEN_LENGTH }) };
}

export function buildDocumentRequestUrl({ token, config }: { token: string; config: Config }) {
  const { baseUrl } = config.documentRequests;
  const { clientBaseUrl } = getClientBaseUrl({ config });

  return { url: buildUrl({ baseUrl: baseUrl ?? clientBaseUrl, path: `/request/${token}` }) };
}

export function formatDocumentRequestForApi({
  documentRequest,
  tagIds,
  config,
}: {
  documentRequest: DbSelectableDocumentRequest;
  tagIds: string[];
  config: Config;
}) {
  const { url } = buildDocumentRequestUrl({ token: documentRequest.token, config });

  return {
    ...omit(documentRequest, ['passwordHash']),
    isPasswordProtected: !isNil(documentRequest.passwordHash),
    tagIds,
    url,
  };
}

// Public-facing request details, exposing only what an anonymous uploader is allowed to see.
export function formatPublicDocumentRequest({
  documentRequest,
  organizationName,
  maxFileSize,
}: {
  documentRequest: DbSelectableDocumentRequest;
  organizationName: string;
  maxFileSize: number | null;
}) {
  return {
    title: documentRequest.title,
    description: documentRequest.description,
    organizationName,
    maxFileSize,
  };
}

export function isDocumentRequestExpired({
  documentRequest,
  clock,
}: {
  documentRequest: DbSelectableDocumentRequest;
  clock: Clock;
}) {
  if (isNil(documentRequest.expiresAt)) {
    return false;
  }

  return documentRequest.expiresAt.getTime() <= clock.now().epochMilliseconds;
}

export function hasDocumentRequestReachedUploadLimit({
  documentRequest,
}: {
  documentRequest: DbSelectableDocumentRequest;
}) {
  return (
    !isNil(documentRequest.maxUploads) && documentRequest.uploadsCount >= documentRequest.maxUploads
  );
}

// Notes added to a document uploaded through a request, so the organization knows where it came from.
export function buildDocumentRequestUploadNotes({
  requestTitle,
  uploaderName,
  message,
  existingNotes,
}: {
  requestTitle: string;
  uploaderName?: string;
  message?: string;
  existingNotes?: string | null;
}) {
  const lines = [
    isNil(uploaderName)
      ? `Uploaded through the document request "${requestTitle}".`
      : `Uploaded by ${uploaderName} through the document request "${requestTitle}".`,
  ];

  if (!isNil(message)) {
    lines.push('', message);
  }

  const notes = lines.join('\n');

  return {
    notes: isNil(existingNotes) || existingNotes === '' ? notes : `${existingNotes}\n\n${notes}`,
  };
}
