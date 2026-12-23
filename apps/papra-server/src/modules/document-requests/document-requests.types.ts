import type { Expand } from '@corentinth/chisels';
import type { documentRequestsTable } from './document-requests.table';

export type DbInsertableDocumentRequest = Expand<typeof documentRequestsTable.$inferInsert>;
export type DbSelectableDocumentRequest = Expand<typeof documentRequestsTable.$inferSelect>;

export type DocumentRequest = DbSelectableDocumentRequest;
