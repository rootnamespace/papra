export type DocumentRequest = {
  id: string;
  organizationId: string;
  token: string;
  url: string;
  title: string;
  description: string | null;
  isPasswordProtected: boolean;
  isEnabled: boolean;
  maxUploads: number | null;
  uploadsCount: number;
  tagIds: string[];
  expiresAt?: Date;
  lastUploadAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
};

export type PublicDocumentRequest = {
  title: string;
  description: string | null;
  organizationName: string;
  maxFileSize: number | null;
};

export type DocumentRequestDraft = {
  title: string;
  description: string | null;
  expiresAt: Date | null;
  maxUploads: number | null;
  tagIds: string[];
  // undefined keeps the current password, null removes it
  password?: string | null;
};
