import { createErrorFactory } from '../shared/errors/errors';

export const createDocumentRequestNotFoundError = createErrorFactory({
  message: 'Document request not found.',
  code: 'document_request.not_found',
  statusCode: 404,
});

// 410 Gone: the request exists but no longer accepts uploads (disabled or expired).
export const createDocumentRequestGoneError = createErrorFactory({
  message: 'Document request is no longer available.',
  code: 'document_request.gone',
  statusCode: 410,
});

export const createDocumentRequestUploadLimitReachedError = createErrorFactory({
  message: 'This document request has reached its maximum number of uploads.',
  code: 'document_request.upload_limit_reached',
  statusCode: 410,
});

export const createDocumentRequestPasswordRequiredError = createErrorFactory({
  message: 'A valid access token is required to access this document request.',
  code: 'document_request.password_required',
  statusCode: 401,
});

export const createDocumentRequestInvalidPasswordError = createErrorFactory({
  message: 'Invalid password.',
  code: 'document_request.invalid_password',
  statusCode: 401,
});

export const createDocumentRequestNotPasswordProtectedError = createErrorFactory({
  message: 'This document request is not password protected.',
  code: 'document_request.not_password_protected',
  statusCode: 400,
});

export const createDocumentRequestLimitReachedError = createErrorFactory({
  message: 'This organization has reached the maximum number of document requests.',
  code: 'document_request.limit_reached',
  statusCode: 409,
});

export const createDocumentRequestInvalidUploadFieldsError = createErrorFactory({
  message: 'Invalid uploader name or message.',
  code: 'document_request.invalid_upload_fields',
  statusCode: 400,
});
