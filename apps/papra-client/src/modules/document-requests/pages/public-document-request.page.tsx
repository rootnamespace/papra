import type { Component } from 'solid-js';
import type { PublicDocumentRequest } from '../document-requests.types';
import { formatBytes } from '@corentinth/chisels';
import { useParams } from '@solidjs/router';
import { useMutation, useQuery } from '@tanstack/solid-query';
import { createSignal, For, Match, Show, Switch } from 'solid-js';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { PublicPageHeader } from '@/modules/shared/components/public-page-header.component';
import {
  isHttpErrorWithCode,
  isHttpErrorWithStatusCode,
  isRateLimitError,
} from '@/modules/shared/http/http-errors';
import { cn } from '@/modules/shared/style/cn';
import { Button } from '@/modules/ui/components/button';
import { createToast } from '@/modules/ui/components/sonner';
import { TextArea } from '@/modules/ui/components/textarea';
import { TextField, TextFieldLabel, TextFieldRoot } from '@/modules/ui/components/textfield';
import {
  fetchPublicDocumentRequest,
  uploadThroughDocumentRequest,
  verifyDocumentRequestPassword,
} from '../document-requests.services';

type UploadStatus = 'pending' | 'uploading' | 'done' | 'error';
type UploadItem = { id: number; file: File; status: UploadStatus; errorMessage?: string };

const StatusMessage: Component<{ icon: string; title: string; description: string }> = (props) => (
  <div class="flex flex-col items-center gap-2 text-center mt-12 px-6">
    <div class={`${props.icon} size-8 text-muted-foreground`} />
    <h1 class="text-lg font-semibold">{props.title}</h1>
    <p class="text-sm text-muted-foreground">{props.description}</p>
  </div>
);

const PasswordGate: Component<{
  token: string;
  onUnlocked: (args: { accessToken: string }) => void;
}> = (props) => {
  const { t } = useI18n();
  const [getPassword, setPassword] = createSignal('');

  const verifyMutation = useMutation(() => ({
    mutationFn: async () =>
      verifyDocumentRequestPassword({ token: props.token, password: getPassword() }),
    onSuccess: ({ accessToken }) => props.onUnlocked({ accessToken }),
    onError: (error) => {
      const message = isRateLimitError({ error })
        ? t('document-requests.public.password.too-many-attempts')
        : t('document-requests.public.password.invalid');

      createToast({ type: 'error', message });
    },
  }));

  return (
    <div class="flex flex-col gap-4 max-w-lg mx-auto my-6 md:my-24 px-6">
      <div class="flex flex-col items-center gap-2 text-center">
        <div class="i-tabler-lock size-8 text-muted-foreground" />
        <h1 class="text-lg font-semibold">{t('document-requests.public.password.title')}</h1>
        <p class="text-sm text-muted-foreground">
          {t('document-requests.public.password.description')}
        </p>
      </div>

      <form
        class="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          verifyMutation.mutate();
        }}
      >
        <TextFieldRoot class="flex flex-col gap-1">
          <TextFieldLabel class="sr-only" for="request-password">
            {t('document-requests.public.password.label')}
          </TextFieldLabel>
          <TextField
            type="password"
            id="request-password"
            autofocus
            autocomplete="current-password"
            placeholder={t('document-requests.public.password.placeholder')}
            value={getPassword()}
            onInput={(e) => setPassword(e.currentTarget.value)}
          />
        </TextFieldRoot>

        <Button type="submit" isLoading={verifyMutation.isPending} disabled={getPassword() === ''}>
          {t('document-requests.public.password.submit')}
        </Button>
      </form>
    </div>
  );
};

const UploadForm: Component<{
  token: string;
  accessToken: string | undefined;
  documentRequest: PublicDocumentRequest;
}> = (props) => {
  const { t } = useI18n();
  const [getUploaderName, setUploaderName] = createSignal('');
  const [getMessage, setMessage] = createSignal('');
  const [getItems, setItems] = createSignal<UploadItem[]>([]);
  const [getIsDragging, setIsDragging] = createSignal(false);
  const [getIsUploading, setIsUploading] = createSignal(false);
  const [getIsClosed, setIsClosed] = createSignal(false);
  // oxlint-disable-next-line no-unassigned-vars -- assigned via Solid ref binding in JSX
  let fileInputRef: HTMLInputElement | undefined;
  let nextItemId = 0;

  const updateItem = (id: number, patch: Partial<UploadItem>) =>
    setItems((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const getUploadErrorMessage = (error: unknown) => {
    if (isHttpErrorWithStatusCode({ error, statusCode: 413 })) {
      return t('document-requests.public.upload.too-large');
    }

    if (isRateLimitError({ error })) {
      return t('document-requests.public.upload.too-many');
    }

    if (isHttpErrorWithCode({ error, code: 'document_request.upload_limit_reached' })) {
      return t('document-requests.public.upload.limit-reached');
    }

    if (isHttpErrorWithStatusCode({ error, statusCode: 410 })) {
      return t('document-requests.public.gone.description');
    }

    return t('document-requests.public.upload.error');
  };

  const uploadPendingItems = async () => {
    setIsUploading(true);

    for (const item of getItems().filter(({ status }) => status === 'pending')) {
      if (getIsClosed()) {
        break;
      }

      updateItem(item.id, { status: 'uploading' });

      try {
        await uploadThroughDocumentRequest({
          token: props.token,
          accessToken: props.accessToken,
          file: item.file,
          uploaderName: getUploaderName(),
          message: getMessage(),
        });
        updateItem(item.id, { status: 'done' });
      } catch (error) {
        updateItem(item.id, { status: 'error', errorMessage: getUploadErrorMessage(error) });

        // The request no longer accepts files: stop sending the remaining ones
        if (isHttpErrorWithStatusCode({ error, statusCode: 410 })) {
          setIsClosed(true);
        }
      }
    }

    setIsUploading(false);
  };

  const addFiles = async (files: File[]) => {
    if (files.length === 0 || getIsClosed()) {
      return;
    }

    setItems((items) => [
      ...items,
      ...files.map((file) => ({ id: nextItemId++, file, status: 'pending' as const })),
    ]);

    if (!getIsUploading()) {
      await uploadPendingItems();
    }
  };

  const getUploadedCount = () => getItems().filter(({ status }) => status === 'done').length;

  return (
    <div class="max-w-2xl mx-auto w-full px-6 py-10 flex flex-col gap-6">
      <div class="flex flex-col gap-2">
        <p class="text-sm text-muted-foreground">
          {t('document-requests.public.requested-by', {
            organizationName: props.documentRequest.organizationName,
          })}
        </p>
        <h1 class="text-2xl font-semibold break-words">{props.documentRequest.title}</h1>
        <Show when={props.documentRequest.description}>
          {(getDescription) => (
            <p class="text-muted-foreground whitespace-pre-line break-words">{getDescription()}</p>
          )}
        </Show>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <TextFieldRoot class="flex flex-col gap-1">
          <TextFieldLabel for="uploader-name">
            {t('document-requests.public.name.label')}
            <span class="text-muted-foreground font-normal ml-1">
              {t('document-requests.form.optional')}
            </span>
          </TextFieldLabel>
          <TextField
            id="uploader-name"
            autocomplete="name"
            maxLength={255}
            placeholder={t('document-requests.public.name.placeholder')}
            value={getUploaderName()}
            onInput={(e) => setUploaderName(e.currentTarget.value)}
            disabled={getIsUploading()}
          />
        </TextFieldRoot>

        <TextFieldRoot class="flex flex-col gap-1 sm:col-span-2">
          <TextFieldLabel for="uploader-message">
            {t('document-requests.public.message.label')}
            <span class="text-muted-foreground font-normal ml-1">
              {t('document-requests.form.optional')}
            </span>
          </TextFieldLabel>
          <TextArea
            id="uploader-message"
            maxLength={2000}
            placeholder={t('document-requests.public.message.placeholder')}
            value={getMessage()}
            onInput={(e) => setMessage(e.currentTarget.value)}
            disabled={getIsUploading()}
          />
        </TextFieldRoot>
      </div>

      <Show
        when={!getIsClosed()}
        fallback={
          <div class="rounded-lg border border-warning/30 bg-warning/10 text-sm p-4">
            {t('document-requests.public.upload.closed')}
          </div>
        }
      >
        <div
          class={cn(
            'border-2 border-dashed text-muted-foreground rounded-lg p-6 sm:py-14 flex flex-col items-center justify-center text-center transition',
            { 'border-primary bg-primary/5': getIsDragging() },
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setIsDragging(false);
            await addFiles([...(e.dataTransfer?.files ?? [])]);
          }}
        >
          <div class="i-tabler-cloud-upload size-12 mb-4" />
          <p>
            {getIsDragging()
              ? t('document-requests.public.upload.drop')
              : t('document-requests.public.upload.drag')}
          </p>
          <Show when={props.documentRequest.maxFileSize}>
            {(getMaxFileSize) => (
              <p class="text-xs mt-1">
                {t('document-requests.public.upload.max-size', {
                  // Limits are configured in binary units, e.g. 25 MiB
                  size: formatBytes({ bytes: getMaxFileSize(), base: 1024 }),
                })}
              </p>
            )}
          </Show>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            class="hidden"
            onChange={async (e) => {
              const files = [...(e.currentTarget.files ?? [])];
              e.currentTarget.value = '';
              await addFiles(files);
            }}
          />
          <Button class="mt-4" variant="outline" onClick={() => fileInputRef?.click()}>
            <div class="i-tabler-upload size-4 mr-2" />
            {t('document-requests.public.upload.select')}
          </Button>
        </div>
      </Show>

      <Show when={getItems().length > 0}>
        <div class="flex flex-col gap-2">
          <For each={getItems()}>
            {(item) => (
              <div class="flex items-center gap-3 border rounded-md px-3 py-2 text-sm">
                <Switch>
                  <Match when={item.status === 'pending'}>
                    <div class="i-tabler-clock size-4 text-muted-foreground flex-shrink-0" />
                  </Match>
                  <Match when={item.status === 'uploading'}>
                    <div class="i-tabler-loader-2 size-4 animate-spin text-muted-foreground flex-shrink-0" />
                  </Match>
                  <Match when={item.status === 'done'}>
                    <div class="i-tabler-circle-check size-4 text-primary flex-shrink-0" />
                  </Match>
                  <Match when={item.status === 'error'}>
                    <div class="i-tabler-alert-circle size-4 text-red flex-shrink-0" />
                  </Match>
                </Switch>
                <span class="truncate min-w-0 flex-1" title={item.file.name}>
                  {item.file.name}
                </span>
                <Show
                  when={item.status === 'error'}
                  fallback={
                    <span class="text-muted-foreground text-xs flex-shrink-0">
                      {formatBytes({ bytes: item.file.size, base: 1000 })}
                    </span>
                  }
                >
                  <span class="text-red text-xs flex-shrink-0">{item.errorMessage}</span>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Show>

      <Show when={!getIsUploading() && getUploadedCount() > 0}>
        <div class="rounded-lg border border-primary/30 bg-primary/5 p-4 flex items-start gap-3">
          <div class="i-tabler-circle-check size-5 text-primary flex-shrink-0 mt-0.5" />
          <div class="text-sm">
            <p class="font-medium">{t('document-requests.public.upload.success.title')}</p>
            <p class="text-muted-foreground">
              {t('document-requests.public.upload.success.description', {
                count: getUploadedCount(),
                organizationName: props.documentRequest.organizationName,
              })}
            </p>
          </div>
        </div>
      </Show>
    </div>
  );
};

export const PublicDocumentRequestPage: Component = () => {
  const { t } = useI18n();
  const params = useParams();
  const [getAccessToken, setAccessToken] = createSignal<string | undefined>(undefined);

  const requestQuery = useQuery(() => ({
    queryKey: ['document-request', params.token, getAccessToken()],
    queryFn: async () =>
      fetchPublicDocumentRequest({ token: params.token, accessToken: getAccessToken() }),
    retry: false,
    refetchOnWindowFocus: false,
  }));

  return (
    <div>
      <PublicPageHeader />

      <Switch>
        <Match when={requestQuery.isPending}>
          <div class="flex justify-center py-8">
            <div class="i-tabler-loader-2 size-6 animate-spin text-muted-foreground" />
          </div>
        </Match>

        <Match when={requestQuery.isSuccess}>
          <UploadForm
            token={params.token}
            accessToken={getAccessToken()}
            documentRequest={requestQuery.data!.documentRequest}
          />
        </Match>

        <Match
          when={
            requestQuery.isError &&
            isHttpErrorWithStatusCode({ error: requestQuery.error, statusCode: 401 })
          }
        >
          <PasswordGate
            token={params.token}
            onUnlocked={({ accessToken }) => setAccessToken(accessToken)}
          />
        </Match>

        <Match
          when={
            requestQuery.isError &&
            isHttpErrorWithStatusCode({ error: requestQuery.error, statusCode: 410 })
          }
        >
          <StatusMessage
            icon="i-tabler-link-off"
            title={t('document-requests.public.gone.title')}
            description={t('document-requests.public.gone.description')}
          />
        </Match>

        <Match when={requestQuery.isError}>
          <StatusMessage
            icon="i-tabler-file-off"
            title={t('document-requests.public.not-found.title')}
            description={t('document-requests.public.not-found.description')}
          />
        </Match>
      </Switch>
    </div>
  );
};
