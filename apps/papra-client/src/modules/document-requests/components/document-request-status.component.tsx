import type { Component } from 'solid-js';
import type { DocumentRequest } from '../document-requests.types';
import { Match, Switch } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';

type DocumentRequestStatusType = 'disabled' | 'expired' | 'full' | 'enabled';

export function getDocumentRequestStatus({
  documentRequest,
}: {
  documentRequest: DocumentRequest;
}): DocumentRequestStatusType {
  if (!documentRequest.isEnabled) {
    return 'disabled';
  }

  if (documentRequest.expiresAt && documentRequest.expiresAt < new Date()) {
    return 'expired';
  }

  if (
    documentRequest.maxUploads !== null &&
    documentRequest.uploadsCount >= documentRequest.maxUploads
  ) {
    return 'full';
  }

  return 'enabled';
}

export const DocumentRequestStatus: Component<{ status: DocumentRequestStatusType }> = (props) => {
  const { t } = useI18n();

  return (
    <Switch>
      <Match when={props.status === 'enabled'}>
        <span class="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium border border-primary/20 inline-flex items-center gap-2 lh-tight">
          <div class="size-1 bg-current rounded-full" />
          {t('document-requests.status.enabled')}
        </span>
      </Match>
      <Match when={props.status === 'expired' || props.status === 'full'}>
        <span class="rounded-full bg-warning/10 text-warning px-2 py-0.5 text-xs font-medium border border-warning/20 inline-flex items-center gap-2 lh-tight">
          <div class="size-1 bg-current rounded-full" />
          {props.status === 'expired'
            ? t('document-requests.status.expired')
            : t('document-requests.status.full')}
        </span>
      </Match>
      <Match when={props.status === 'disabled'}>
        <span class="rounded-full bg-muted text-muted-foreground px-2 py-0.5 text-xs font-medium border border-muted-foreground/20 inline-flex items-center gap-2 lh-tight">
          <div class="size-1 bg-current rounded-full" />
          {t('document-requests.status.disabled')}
        </span>
      </Match>
    </Switch>
  );
};
