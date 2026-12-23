import type { DropdownMenuSubTriggerProps } from '@kobalte/core/dropdown-menu';
import type { Component } from 'solid-js';
import type { DocumentRequest } from '../document-requests.types';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { Button } from '@/modules/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/modules/ui/components/dropdown-menu';
import {
  useCopyDocumentRequestLink,
  useDeleteDocumentRequest,
  useToggleDocumentRequest,
} from '../document-requests.composables';

export const DocumentRequestActions: Component<{
  documentRequest: DocumentRequest;
  onEdit: () => void;
}> = (props) => {
  const { t } = useI18n();
  const { copyDocumentRequestLink } = useCopyDocumentRequestLink();
  const { toggleDocumentRequest } = useToggleDocumentRequest();
  const { deleteDocumentRequest } = useDeleteDocumentRequest();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        as={(triggerProps: DropdownMenuSubTriggerProps) => (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('document-requests.actions.menu')}
            {...triggerProps}
          >
            <div class="i-tabler-dots-vertical size-4" />
          </Button>
        )}
      />
      <DropdownMenuContent class="w-48">
        <DropdownMenuItem
          class="cursor-pointer"
          onClick={async () => copyDocumentRequestLink({ url: props.documentRequest.url })}
        >
          <div class="i-tabler-copy size-4 mr-2" />
          <span>{t('document-requests.actions.copy')}</span>
        </DropdownMenuItem>

        <DropdownMenuItem class="cursor-pointer" onClick={() => props.onEdit()}>
          <div class="i-tabler-edit size-4 mr-2" />
          <span>{t('document-requests.actions.edit')}</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          class="cursor-pointer"
          onClick={async () =>
            toggleDocumentRequest({
              organizationId: props.documentRequest.organizationId,
              documentRequestId: props.documentRequest.id,
              isEnabled: !props.documentRequest.isEnabled,
            })
          }
        >
          <div
            class={`${props.documentRequest.isEnabled ? 'i-tabler-eye-off' : 'i-tabler-eye'} size-4 mr-2`}
          />
          <span>
            {props.documentRequest.isEnabled
              ? t('document-requests.actions.disable')
              : t('document-requests.actions.enable')}
          </span>
        </DropdownMenuItem>

        <DropdownMenuItem
          class="cursor-pointer text-red"
          onClick={async () =>
            deleteDocumentRequest({
              organizationId: props.documentRequest.organizationId,
              documentRequestId: props.documentRequest.id,
            })
          }
        >
          <div class="i-tabler-trash size-4 mr-2" />
          <span>{t('document-requests.actions.delete')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
