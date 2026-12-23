import type { Component } from 'solid-js';
import type { DocumentRequest } from '../document-requests.types';
import { useParams } from '@solidjs/router';
import { useQuery } from '@tanstack/solid-query';
import { createSignal, For, Show, Suspense } from 'solid-js';
import { RelativeTime } from '@/modules/i18n/components/RelativeTime';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useCopy } from '@/modules/shared/utils/copy';
import { Button } from '@/modules/ui/components/button';
import { EmptyState } from '@/modules/ui/components/empty';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/modules/ui/components/table';
import { DocumentRequestActions } from '../components/document-request-actions.component';
import { DocumentRequestFormDialog } from '../components/document-request-form-dialog.component';
import {
  DocumentRequestStatus,
  getDocumentRequestStatus,
} from '../components/document-request-status.component';
import { fetchOrganizationDocumentRequests } from '../document-requests.services';

const CopyLink: Component<{ url: string }> = (props) => {
  const { copy, getIsJustCopied } = useCopy();

  return (
    <Button
      class="group gap-1 cursor-pointer bg-transparent! px-0 text-muted-foreground transition max-w-150px"
      variant="ghost"
      onClick={() => copy({ text: props.url })}
    >
      <span class="truncate max-w-full group-hover:text-foreground transition" title={props.url}>
        {new URL(props.url).pathname}
      </span>

      {getIsJustCopied() ? (
        <div class="i-tabler-check size-4 opacity-0 group-hover:opacity-100 transition text-green flex-shrink-0" />
      ) : (
        <div class="i-tabler-copy size-4 opacity-0 group-hover:opacity-100 transition flex-shrink-0" />
      )}
    </Button>
  );
};

const OptionalDate: Component<{ date: Date | undefined }> = (props) => {
  const { t } = useI18n();

  return (
    <Show
      when={props.date}
      fallback={<span class="text-muted-foreground">{t('document-requests.list.never')}</span>}
    >
      {(getDate) => <RelativeTime date={getDate()} />}
    </Show>
  );
};

export const DocumentRequestsPage: Component = () => {
  const params = useParams();
  const { t } = useI18n();

  // undefined: dialog closed, null: creating, DocumentRequest: editing
  const [getEditedRequest, setEditedRequest] = createSignal<DocumentRequest | null | undefined>(
    undefined,
  );

  const query = useQuery(() => ({
    queryKey: ['organizations', params.organizationId, 'document-requests'],
    queryFn: async () =>
      fetchOrganizationDocumentRequests({ organizationId: params.organizationId }),
  }));

  const createButton = () => (
    <Button onClick={() => setEditedRequest(null)}>
      <div class="i-tabler-plus size-4 mr-2" />
      {t('document-requests.list.create')}
    </Button>
  );

  return (
    <div class="p-6 mt-4 pb-32">
      <Suspense>
        <Show when={query.data?.documentRequests}>
          {(getDocumentRequests) => (
            <Show
              when={getDocumentRequests().length > 0}
              fallback={
                <EmptyState
                  title={t('document-requests.list.empty.title')}
                  icon="i-tabler-file-upload"
                  description={t('document-requests.list.empty.description')}
                  cta={createButton()}
                />
              }
            >
              <div class="pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h2 class="text-xl font-bold">{t('document-requests.list.title')}</h2>
                  <p class="text-muted-foreground mt-1">
                    {t('document-requests.list.description')}
                  </p>
                </div>
                {createButton()}
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('document-requests.list.table.title')}</TableHead>
                    <TableHead>{t('document-requests.list.table.link')}</TableHead>
                    <TableHead>{t('document-requests.list.table.status')}</TableHead>
                    <TableHead>{t('document-requests.list.table.uploads')}</TableHead>
                    <TableHead>{t('document-requests.list.table.expiry')}</TableHead>
                    <TableHead>{t('document-requests.list.table.last-upload')}</TableHead>
                    <TableHead class="text-right">
                      {t('document-requests.list.table.actions')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <For each={getDocumentRequests()}>
                    {(documentRequest) => (
                      <TableRow>
                        <TableCell>
                          <div class="max-w-xs flex flex-col">
                            <div class="flex items-center gap-1.5 font-medium">
                              <span class="truncate" title={documentRequest.title}>
                                {documentRequest.title}
                              </span>
                              <Show when={documentRequest.isPasswordProtected}>
                                <div
                                  class="i-tabler-lock size-3.5 text-muted-foreground flex-shrink-0"
                                  title={t('document-requests.list.password-protected')}
                                />
                              </Show>
                            </div>
                            <Show when={documentRequest.description}>
                              {(getDescription) => (
                                <span
                                  class="text-xs text-muted-foreground truncate"
                                  title={getDescription()}
                                >
                                  {getDescription()}
                                </span>
                              )}
                            </Show>
                          </div>
                        </TableCell>
                        <TableCell>
                          <CopyLink url={documentRequest.url} />
                        </TableCell>
                        <TableCell>
                          <DocumentRequestStatus
                            status={getDocumentRequestStatus({ documentRequest })}
                          />
                        </TableCell>
                        <TableCell>
                          {documentRequest.maxUploads === null
                            ? documentRequest.uploadsCount
                            : `${documentRequest.uploadsCount} / ${documentRequest.maxUploads}`}
                        </TableCell>
                        <TableCell>
                          <OptionalDate date={documentRequest.expiresAt} />
                        </TableCell>
                        <TableCell>
                          <OptionalDate date={documentRequest.lastUploadAt} />
                        </TableCell>
                        <TableCell class="text-right">
                          <DocumentRequestActions
                            documentRequest={documentRequest}
                            onEdit={() => setEditedRequest(documentRequest)}
                          />
                        </TableCell>
                      </TableRow>
                    )}
                  </For>
                </TableBody>
              </Table>
            </Show>
          )}
        </Show>
      </Suspense>

      <Show when={getEditedRequest() !== undefined}>
        <DocumentRequestFormDialog
          open
          onOpenChange={(isOpen) => !isOpen && setEditedRequest(undefined)}
          organizationId={params.organizationId}
          documentRequest={getEditedRequest() ?? undefined}
        />
      </Show>
    </div>
  );
};
