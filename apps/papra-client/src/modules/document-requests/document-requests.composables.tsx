import { useI18n } from '@/modules/i18n/i18n.provider';
import { useConfirmModal } from '../shared/confirm';
import { queryClient } from '../shared/query/query-client';
import { createToast } from '../ui/components/sonner';
import { deleteDocumentRequest, updateDocumentRequest } from './document-requests.services';

export async function invalidateDocumentRequestsQueries({
  organizationId,
}: {
  organizationId: string;
}) {
  return queryClient.invalidateQueries({
    queryKey: ['organizations', organizationId, 'document-requests'],
  });
}

export function useCopyDocumentRequestLink() {
  const { t } = useI18n();

  return {
    copyDocumentRequestLink: async ({ url }: { url: string }) => {
      try {
        await navigator.clipboard.writeText(url);
        createToast({ type: 'success', message: t('document-requests.copied') });
      } catch {
        createToast({ type: 'error', message: t('document-requests.copy-error') });
      }
    },
  };
}

export function useToggleDocumentRequest() {
  const { t } = useI18n();

  return {
    toggleDocumentRequest: async ({
      organizationId,
      documentRequestId,
      isEnabled,
    }: {
      organizationId: string;
      documentRequestId: string;
      isEnabled: boolean;
    }) => {
      await updateDocumentRequest({
        organizationId,
        documentRequestId,
        documentRequest: { isEnabled },
      });
      await invalidateDocumentRequestsQueries({ organizationId });
      createToast({
        type: 'success',
        message: isEnabled ? t('document-requests.enabled') : t('document-requests.disabled'),
      });
    },
  };
}

export function useDeleteDocumentRequest() {
  const { confirm } = useConfirmModal();
  const { t } = useI18n();

  return {
    deleteDocumentRequest: async ({
      organizationId,
      documentRequestId,
    }: {
      organizationId: string;
      documentRequestId: string;
    }) => {
      const isConfirmed = await confirm({
        title: t('document-requests.delete.confirm.title'),
        message: t('document-requests.delete.confirm.message'),
        confirmButton: {
          text: t('document-requests.delete.confirm.confirm-button'),
          variant: 'destructive',
        },
        cancelButton: { text: t('document-requests.delete.confirm.cancel-button') },
      });

      if (!isConfirmed) {
        return;
      }

      await deleteDocumentRequest({ organizationId, documentRequestId });
      await invalidateDocumentRequestsQueries({ organizationId });
      createToast({ type: 'success', message: t('document-requests.deleted') });
    },
  };
}
