import type { Database } from '../app/database/database.types';
import type { DbInsertableDocumentRequest } from './document-requests.types';
import { injectArguments } from '@corentinth/chisels';
import { and, count, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { createError } from '../shared/errors/errors';
import { omitUndefined } from '../shared/objects';
import { isNil } from '../shared/utils';
import { createDocumentRequestNotFoundError } from './document-requests.errors';
import { documentRequestsTable, documentRequestTagsTable } from './document-requests.table';

export type DocumentRequestsRepository = ReturnType<typeof createDocumentRequestsRepository>;

export function createDocumentRequestsRepository({ db }: { db: Database }) {
  return injectArguments(
    {
      createDocumentRequest,
      getDocumentRequestByToken,
      getDocumentRequestById,
      getOrganizationDocumentRequests,
      getDocumentRequestTagIds,
      countOrganizationDocumentRequests,
      updateDocumentRequest,
      deleteDocumentRequest,
      reserveUploadSlot,
      releaseUploadSlot,
    },
    { db },
  );
}

async function setDocumentRequestTags({
  documentRequestId,
  tagIds,
  db,
}: {
  documentRequestId: string;
  tagIds: string[];
  db: Database;
}) {
  await db
    .delete(documentRequestTagsTable)
    .where(eq(documentRequestTagsTable.documentRequestId, documentRequestId));

  if (tagIds.length > 0) {
    await db
      .insert(documentRequestTagsTable)
      .values([...new Set(tagIds)].map((tagId) => ({ documentRequestId, tagId })));
  }
}

async function createDocumentRequest({
  tagIds,
  db,
  ...documentRequestToInsert
}: { tagIds: string[]; db: Database } & DbInsertableDocumentRequest) {
  const [documentRequest] = await db
    .insert(documentRequestsTable)
    .values(documentRequestToInsert)
    .returning();

  if (isNil(documentRequest)) {
    // shouldn't happen because of the returning, but for type safety
    throw createError({
      message: 'Error while creating document request',
      code: 'document_request.save_error',
      statusCode: 500,
      isInternal: true,
    });
  }

  await setDocumentRequestTags({ documentRequestId: documentRequest.id, tagIds, db });

  return { documentRequest };
}

async function getDocumentRequestByToken({ token, db }: { token: string; db: Database }) {
  const [documentRequest] = await db
    .select()
    .from(documentRequestsTable)
    .where(eq(documentRequestsTable.token, token));

  return { documentRequest };
}

async function getDocumentRequestById({
  documentRequestId,
  organizationId,
  db,
}: {
  documentRequestId: string;
  organizationId: string;
  db: Database;
}) {
  const [documentRequest] = await db
    .select()
    .from(documentRequestsTable)
    .where(
      and(
        eq(documentRequestsTable.id, documentRequestId),
        eq(documentRequestsTable.organizationId, organizationId),
      ),
    );

  return { documentRequest };
}

async function getOrganizationDocumentRequests({
  organizationId,
  db,
}: {
  organizationId: string;
  db: Database;
}) {
  const documentRequests = await db
    .select()
    .from(documentRequestsTable)
    .where(eq(documentRequestsTable.organizationId, organizationId))
    .orderBy(desc(documentRequestsTable.createdAt));

  const requestTags =
    documentRequests.length === 0
      ? []
      : await db
          .select()
          .from(documentRequestTagsTable)
          .where(
            inArray(
              documentRequestTagsTable.documentRequestId,
              documentRequests.map(({ id }) => id),
            ),
          );

  const tagIdsByRequestId = Map.groupBy(requestTags, ({ documentRequestId }) => documentRequestId);

  return {
    documentRequests: documentRequests.map((documentRequest) => ({
      documentRequest,
      tagIds: (tagIdsByRequestId.get(documentRequest.id) ?? []).map(({ tagId }) => tagId),
    })),
  };
}

async function getDocumentRequestTagIds({
  documentRequestId,
  db,
}: {
  documentRequestId: string;
  db: Database;
}) {
  const requestTags = await db
    .select({ tagId: documentRequestTagsTable.tagId })
    .from(documentRequestTagsTable)
    .where(eq(documentRequestTagsTable.documentRequestId, documentRequestId));

  return { tagIds: requestTags.map(({ tagId }) => tagId) };
}

async function countOrganizationDocumentRequests({
  organizationId,
  db,
}: {
  organizationId: string;
  db: Database;
}) {
  const [record] = await db
    .select({ documentRequestsCount: count(documentRequestsTable.id) })
    .from(documentRequestsTable)
    .where(eq(documentRequestsTable.organizationId, organizationId));

  return { documentRequestsCount: record?.documentRequestsCount ?? 0 };
}

async function updateDocumentRequest({
  documentRequestId,
  organizationId,
  title,
  description,
  expiresAt,
  passwordHash,
  maxUploads,
  isEnabled,
  tagIds,
  db,
}: {
  documentRequestId: string;
  organizationId: string;
  title?: string;
  description?: string | null;
  expiresAt?: Date | null;
  passwordHash?: string | null;
  maxUploads?: number | null;
  isEnabled?: boolean;
  tagIds?: string[];
  db: Database;
}) {
  const [documentRequest] = await db
    .update(documentRequestsTable)
    .set({
      ...omitUndefined({ title, description, expiresAt, passwordHash, maxUploads, isEnabled }),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(documentRequestsTable.id, documentRequestId),
        eq(documentRequestsTable.organizationId, organizationId),
      ),
    )
    .returning();

  if (isNil(documentRequest)) {
    throw createDocumentRequestNotFoundError();
  }

  if (tagIds !== undefined) {
    await setDocumentRequestTags({ documentRequestId, tagIds, db });
  }

  return { documentRequest };
}

async function deleteDocumentRequest({
  documentRequestId,
  organizationId,
  db,
}: {
  documentRequestId: string;
  organizationId: string;
  db: Database;
}) {
  const deleted = await db
    .delete(documentRequestsTable)
    .where(
      and(
        eq(documentRequestsTable.id, documentRequestId),
        eq(documentRequestsTable.organizationId, organizationId),
      ),
    )
    .returning({ id: documentRequestsTable.id });

  if (deleted.length === 0) {
    throw createDocumentRequestNotFoundError();
  }
}

// Atomically claims one upload slot, so concurrent uploads can't exceed the request's max uploads
async function reserveUploadSlot({
  documentRequestId,
  now = new Date(),
  db,
}: {
  documentRequestId: string;
  now?: Date;
  db: Database;
}) {
  const reserved = await db
    .update(documentRequestsTable)
    .set({ uploadsCount: sql`${documentRequestsTable.uploadsCount} + 1`, lastUploadAt: now })
    .where(
      and(
        eq(documentRequestsTable.id, documentRequestId),
        or(
          isNull(documentRequestsTable.maxUploads),
          lt(documentRequestsTable.uploadsCount, documentRequestsTable.maxUploads),
        ),
      ),
    )
    .returning({ id: documentRequestsTable.id });

  return { isReserved: reserved.length > 0 };
}

// Gives back a slot claimed by an upload that did not produce a new document
async function releaseUploadSlot({
  documentRequestId,
  db,
}: {
  documentRequestId: string;
  db: Database;
}) {
  await db
    .update(documentRequestsTable)
    .set({ uploadsCount: sql`max(${documentRequestsTable.uploadsCount} - 1, 0)` })
    .where(eq(documentRequestsTable.id, documentRequestId));
}
