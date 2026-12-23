import type { Component, JSX } from 'solid-js';
import type { DocumentRequest, DocumentRequestDraft } from '../document-requests.types';
import Calendar from '@corvu/calendar';
import { useMutation } from '@tanstack/solid-query';
import { createSignal, Show } from 'solid-js';
import { generateShareLinkPassword } from '@/modules/document-share-links/document-share-links.models';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useI18nApiErrors } from '@/modules/shared/http/composables/i18n-api-errors';
import { DocumentTagPicker } from '@/modules/tags/components/tag-picker.component';
import { Button } from '@/modules/ui/components/button';
import { CalendarGrid } from '@/modules/ui/components/calendar';
import { CalendarMonthYearHeader } from '@/modules/ui/components/calendar-month-year-header';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/modules/ui/components/dialog';
import {
  NumberField,
  NumberFieldDecrementTrigger,
  NumberFieldGroup,
  NumberFieldIncrementTrigger,
  NumberFieldInput,
} from '@/modules/ui/components/number-field';
import { Popover, PopoverContent, PopoverTrigger } from '@/modules/ui/components/popover';
import { createToast } from '@/modules/ui/components/sonner';
import {
  Switch,
  SwitchControl,
  SwitchDescription,
  SwitchLabel,
  SwitchThumb,
} from '@/modules/ui/components/switch';
import { TextArea } from '@/modules/ui/components/textarea';
import { TextField, TextFieldLabel, TextFieldRoot } from '@/modules/ui/components/textfield';
import {
  invalidateDocumentRequestsQueries,
  useCopyDocumentRequestLink,
} from '../document-requests.composables';
import { createDocumentRequest, updateDocumentRequest } from '../document-requests.services';

// Expire at the end of the chosen day
function getEndOfDay(date: Date) {
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 0);
  return endOfDay;
}

const OptionSwitch: Component<{
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: JSX.Element;
}> = (props) => (
  <div class="flex flex-col gap-3 py-4 border-t">
    <Switch
      class="flex items-center justify-between gap-4"
      checked={props.checked}
      onChange={props.onChange}
    >
      <div class="flex flex-col gap-0.5">
        <SwitchLabel class="text-sm font-medium">{props.label}</SwitchLabel>
        <SwitchDescription class="text-xs text-muted-foreground">{props.hint}</SwitchDescription>
      </div>
      <SwitchControl>
        <SwitchThumb />
      </SwitchControl>
    </Switch>

    <Show when={props.checked}>{props.children}</Show>
  </div>
);

export const DocumentRequestFormDialog: Component<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  documentRequest?: DocumentRequest;
}> = (props) => {
  const { t, formatDate } = useI18n();
  const { getErrorMessage } = useI18nApiErrors();
  const { copyDocumentRequestLink } = useCopyDocumentRequestLink();

  const isEditing = () => props.documentRequest !== undefined;

  const [getTitle, setTitle] = createSignal(props.documentRequest?.title ?? '');
  const [getDescription, setDescription] = createSignal(props.documentRequest?.description ?? '');
  const [getTagIds, setTagIds] = createSignal<string[]>(props.documentRequest?.tagIds ?? []);
  const [getIsPasswordEnabled, setIsPasswordEnabled] = createSignal(
    props.documentRequest?.isPasswordProtected ?? false,
  );
  const [getPassword, setPassword] = createSignal('');
  const [getExpiresAt, setExpiresAt] = createSignal<Date | null>(
    props.documentRequest?.expiresAt ?? null,
  );
  const [getIsExpirationEnabled, setIsExpirationEnabled] = createSignal(
    props.documentRequest?.expiresAt !== undefined,
  );
  const [getMaxUploads, setMaxUploads] = createSignal<number | undefined>(
    props.documentRequest?.maxUploads ?? undefined,
  );
  const [getIsMaxUploadsEnabled, setIsMaxUploadsEnabled] = createSignal(
    (props.documentRequest?.maxUploads ?? null) !== null,
  );

  // When editing a protected request, an empty password keeps the current one
  const isKeepingCurrentPassword = () =>
    isEditing() && props.documentRequest?.isPasswordProtected === true && getPassword() === '';

  const canSubmit = () => {
    if (getTitle().trim() === '') {
      return false;
    }

    if (getIsPasswordEnabled() && getPassword() === '' && !isKeepingCurrentPassword()) {
      return false;
    }

    if (getIsExpirationEnabled() && getExpiresAt() === null) {
      return false;
    }

    const maxUploads = getMaxUploads();
    if (
      getIsMaxUploadsEnabled() &&
      (maxUploads === undefined || !Number.isInteger(maxUploads) || maxUploads < 1)
    ) {
      return false;
    }

    return true;
  };

  const getPasswordChange = (): string | null | undefined => {
    if (!getIsPasswordEnabled()) {
      return props.documentRequest?.isPasswordProtected ? null : undefined;
    }

    return getPassword() === '' ? undefined : getPassword();
  };

  const buildDraft = (): DocumentRequestDraft => {
    const expiresAt = getExpiresAt();

    return {
      title: getTitle().trim(),
      description: getDescription().trim() === '' ? null : getDescription().trim(),
      tagIds: getTagIds(),
      expiresAt: getIsExpirationEnabled() && expiresAt ? getEndOfDay(expiresAt) : null,
      maxUploads: getIsMaxUploadsEnabled() ? (getMaxUploads() ?? null) : null,
      password: getPasswordChange(),
    };
  };

  const saveMutation = useMutation(() => ({
    mutationFn: async () => {
      const documentRequestDraft = buildDraft();

      if (props.documentRequest) {
        return updateDocumentRequest({
          organizationId: props.organizationId,
          documentRequestId: props.documentRequest.id,
          documentRequest: documentRequestDraft,
        });
      }

      return createDocumentRequest({
        organizationId: props.organizationId,
        documentRequest: documentRequestDraft,
      });
    },
    onSuccess: async ({ documentRequest }) => {
      await invalidateDocumentRequestsQueries({ organizationId: props.organizationId });

      if (isEditing()) {
        createToast({ type: 'success', message: t('document-requests.form.updated') });
      } else {
        await copyDocumentRequestLink({ url: documentRequest.url });
      }

      props.onOpenChange(false);
    },
    onError: (error) => {
      createToast({
        type: 'error',
        message: getErrorMessage({ error, defaultMessage: t('document-requests.form.error') }),
      });
    },
  }));

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing()
              ? t('document-requests.form.edit-title')
              : t('document-requests.form.create-title')}
          </DialogTitle>
          <DialogDescription>{t('document-requests.form.description')}</DialogDescription>
        </DialogHeader>

        <form
          class="flex flex-col"
          onSubmit={(e) => {
            e.preventDefault();

            if (canSubmit()) {
              saveMutation.mutate();
            }
          }}
        >
          <div class="flex flex-col gap-4 pb-4">
            <TextFieldRoot class="flex flex-col gap-1">
              <TextFieldLabel for="document-request-title">
                {t('document-requests.form.title.label')}
              </TextFieldLabel>
              <TextField
                id="document-request-title"
                placeholder={t('document-requests.form.title.placeholder')}
                maxLength={255}
                value={getTitle()}
                onInput={(e) => setTitle(e.currentTarget.value)}
              />
            </TextFieldRoot>

            <TextFieldRoot class="flex flex-col gap-1">
              <TextFieldLabel for="document-request-description">
                {t('document-requests.form.instructions.label')}
                <span class="text-muted-foreground font-normal ml-1">
                  {t('document-requests.form.optional')}
                </span>
              </TextFieldLabel>
              <TextArea
                id="document-request-description"
                placeholder={t('document-requests.form.instructions.placeholder')}
                maxLength={2000}
                value={getDescription()}
                onInput={(e) => setDescription(e.currentTarget.value)}
              />
            </TextFieldRoot>

            <div class="flex flex-col gap-1">
              <span class="text-sm font-medium">
                {t('document-requests.form.tags.label')}
                <span class="text-muted-foreground font-normal ml-1">
                  {t('document-requests.form.optional')}
                </span>
              </span>
              <span class="text-xs text-muted-foreground mb-1">
                {t('document-requests.form.tags.hint')}
              </span>
              <DocumentTagPicker
                organizationId={props.organizationId}
                tagIds={getTagIds()}
                onTagsChange={({ tags }) => setTagIds(tags.map((tag) => tag.id))}
              />
            </div>
          </div>

          <OptionSwitch
            label={t('document-requests.form.password.toggle')}
            hint={t('document-requests.form.password.hint')}
            checked={getIsPasswordEnabled()}
            onChange={setIsPasswordEnabled}
          >
            <div class="flex items-center gap-2">
              <TextFieldRoot class="flex-1">
                <TextField
                  type="text"
                  autocomplete="off"
                  placeholder={
                    props.documentRequest?.isPasswordProtected
                      ? t('document-requests.form.password.keep-placeholder')
                      : t('document-requests.form.password.placeholder')
                  }
                  value={getPassword()}
                  onInput={(e) => setPassword(e.currentTarget.value)}
                />
              </TextFieldRoot>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPassword(generateShareLinkPassword())}
              >
                <div class="i-tabler-refresh size-4 mr-2" />
                {t('document-requests.form.password.generate')}
              </Button>
            </div>
          </OptionSwitch>

          <OptionSwitch
            label={t('document-requests.form.expiration.toggle')}
            hint={t('document-requests.form.expiration.hint')}
            checked={getIsExpirationEnabled()}
            onChange={setIsExpirationEnabled}
          >
            <Popover>
              <PopoverTrigger as={Button} type="button" variant="outline" class="self-start">
                <div class="i-tabler-calendar size-4 mr-2" />
                <Show
                  when={getExpiresAt()}
                  fallback={t('document-requests.form.expiration.pick-date')}
                >
                  {(getDate) => formatDate(getDate(), { dateStyle: 'medium' })}
                </Show>
              </PopoverTrigger>
              <PopoverContent class="w-auto p-3">
                <Calendar
                  mode="single"
                  value={getExpiresAt()}
                  onValueChange={setExpiresAt}
                  fixedWeeks
                >
                  {() => (
                    <div class="flex flex-col gap-2">
                      <CalendarMonthYearHeader />
                      <CalendarGrid />
                    </div>
                  )}
                </Calendar>
              </PopoverContent>
            </Popover>
          </OptionSwitch>

          <OptionSwitch
            label={t('document-requests.form.max-uploads.toggle')}
            hint={t('document-requests.form.max-uploads.hint')}
            checked={getIsMaxUploadsEnabled()}
            onChange={setIsMaxUploadsEnabled}
          >
            <NumberField
              class="w-40"
              rawValue={getMaxUploads()}
              onRawValueChange={setMaxUploads}
              minValue={1}
              maxValue={10000}
              formatOptions={{ maximumFractionDigits: 0 }}
            >
              <NumberFieldGroup>
                <NumberFieldInput aria-label={t('document-requests.form.max-uploads.toggle')} />
                <NumberFieldDecrementTrigger />
                <NumberFieldIncrementTrigger />
              </NumberFieldGroup>
            </NumberField>
          </OptionSwitch>

          <DialogFooter class="pt-4 border-t">
            <div class="flex gap-2 justify-end flex-col-reverse sm:flex-row">
              <Button
                type="button"
                variant="secondary"
                onClick={() => props.onOpenChange(false)}
                disabled={saveMutation.isPending}
              >
                {t('document-requests.form.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={!canSubmit() || saveMutation.isPending}
                isLoading={saveMutation.isPending}
              >
                {isEditing()
                  ? t('document-requests.form.save')
                  : t('document-requests.form.create')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
