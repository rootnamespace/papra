import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { organizationsTable } from '../organizations/organizations.table';
import { createPrimaryKeyField, createTimestampColumns } from '../shared/db/columns.helpers';
import { tagsTable } from '../tags/tags.table';
import { usersTable } from '../users/users.table';
import { generateDocumentRequestId } from './document-requests.models';

export const documentRequestsTable = sqliteTable(
  'document_requests',
  {
    ...createPrimaryKeyField({ idGenerator: generateDocumentRequestId }),
    ...createTimestampColumns(),

    organizationId: text('organization_id')
      .notNull()
      .references(() => organizationsTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    createdBy: text('created_by').references(() => usersTable.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),

    title: text('title').notNull(),
    description: text('description'),
    token: text('token').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
    passwordHash: text('password_hash'),
    maxUploads: integer('max_uploads'),
    uploadsCount: integer('uploads_count').notNull().default(0),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(true),
    lastUploadAt: integer('last_upload_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    uniqueIndex('document_requests_token_unique').on(table.token),
    index('document_requests_organization_id_index').on(table.organizationId),
  ],
);

// Tags automatically applied to every document uploaded through a request
export const documentRequestTagsTable = sqliteTable(
  'document_request_tags',
  {
    documentRequestId: text('document_request_id')
      .notNull()
      .references(() => documentRequestsTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tagsTable.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.documentRequestId, table.tagId] })],
);
