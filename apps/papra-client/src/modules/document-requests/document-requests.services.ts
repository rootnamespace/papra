import type {
  DocumentRequest,
  DocumentRequestDraft,
  PublicDocumentRequest,
} from './document-requests.types';
import { buildTimeConfig } from '@/modules/config/config';
import { apiClient } from '../shared/http/api-client';
import { httpClient } from '../shared/http/http-client';
import { getFormData } from '../shared/http/http-client.models';

// Wire shape returned by the server: dates are ISO strings (or null).
type DocumentRequestDto = Omit<
  DocumentRequest,
  'expiresAt' | 'lastUploadAt' | 'createdAt' | 'updatedAt'
> & {
  expiresAt: string | null;
  lastUploadAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

function toDocumentRequest(dto: DocumentRequestDto): DocumentRequest {
  const toDate = (value: string | null) => (value ? new Date(value) : undefined);

  return {
    ...dto,
    expiresAt: toDate(dto.expiresAt),
    lastUploadAt: toDate(dto.lastUploadAt),
    createdAt: toDate(dto.createdAt),
    updatedAt: toDate(dto.updatedAt),
  };
}

export async function fetchOrganizationDocumentRequests({
  organizationId,
}: {
  organizationId: string;
}) {
  const { documentRequests } = await apiClient<{ documentRequests: DocumentRequestDto[] }>({
    method: 'GET',
    path: `/api/organizations/${organizationId}/document-requests`,
  });

  return { documentRequests: documentRequests.map(toDocumentRequest) };
}

export async function createDocumentRequest({
  organizationId,
  documentRequest,
}: {
  organizationId: string;
  documentRequest: DocumentRequestDraft;
}) {
  const { password, ...rest } = documentRequest;

  const { documentRequest: created } = await apiClient<{ documentRequest: DocumentRequestDto }>({
    method: 'POST',
    path: `/api/organizations/${organizationId}/document-requests`,
    body: { ...rest, password: password ?? undefined },
  });

  return { documentRequest: toDocumentRequest(created) };
}

export async function updateDocumentRequest({
  organizationId,
  documentRequestId,
  documentRequest,
}: {
  organizationId: string;
  documentRequestId: string;
  documentRequest: Partial<DocumentRequestDraft> & { isEnabled?: boolean };
}) {
  const { documentRequest: updated } = await apiClient<{ documentRequest: DocumentRequestDto }>({
    method: 'PATCH',
    path: `/api/organizations/${organizationId}/document-requests/${documentRequestId}`,
    body: documentRequest,
  });

  return { documentRequest: toDocumentRequest(updated) };
}

export async function deleteDocumentRequest({
  organizationId,
  documentRequestId,
}: {
  organizationId: string;
  documentRequestId: string;
}) {
  await apiClient({
    method: 'DELETE',
    path: `/api/organizations/${organizationId}/document-requests/${documentRequestId}`,
  });
}

// - Public endpoints
// These intentionally use the lower-level `httpClient` instead of `apiClient`: `apiClient` redirects to /login on any 401,
// but the public request flow uses 401 to signal "password required", which must be handled in-page.

function getAuthorizationHeaders({
  accessToken,
}: {
  accessToken?: string;
}): Record<string, string> {
  return accessToken === undefined ? {} : { Authorization: `Bearer ${accessToken}` };
}

export async function fetchPublicDocumentRequest({
  token,
  accessToken,
}: {
  token: string;
  accessToken?: string;
}) {
  const { documentRequest } = await httpClient<{ documentRequest: PublicDocumentRequest }>({
    method: 'GET',
    baseUrl: buildTimeConfig.baseApiUrl,
    url: `/api/document-requests/${token}`,
    headers: getAuthorizationHeaders({ accessToken }),
  });

  return { documentRequest };
}

export async function verifyDocumentRequestPassword({
  token,
  password,
}: {
  token: string;
  password: string;
}) {
  const { accessToken } = await httpClient<{ accessToken: string }>({
    method: 'POST',
    baseUrl: buildTimeConfig.baseApiUrl,
    url: `/api/document-requests/${token}/verify`,
    body: { password },
  });

  return { accessToken };
}

export async function uploadThroughDocumentRequest({
  token,
  accessToken,
  file,
  uploaderName,
  message,
}: {
  token: string;
  accessToken?: string;
  file: File;
  uploaderName: string;
  message: string;
}) {
  await httpClient({
    method: 'POST',
    baseUrl: buildTimeConfig.baseApiUrl,
    url: `/api/document-requests/${token}/upload`,
    headers: getAuthorizationHeaders({ accessToken }),
    // Text fields must come before the file for the server to read them
    body: getFormData({ uploaderName, message, file }),
  });
}
