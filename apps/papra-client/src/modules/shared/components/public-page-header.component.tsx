import type { Component } from 'solid-js';
import { A } from '@solidjs/router';
import { useI18n } from '@/modules/i18n/i18n.provider';
import { useAboutDialog } from '@/modules/shared/components/about-dialog';
import { ThemeSwitcher } from '@/modules/theme/theme-switcher.component';
import { Button } from '@/modules/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/modules/ui/components/dropdown-menu';
import { LanguageSwitcher } from '@/modules/ui/layouts/sidenav.layout';

// Header of pages reachable without an account, like shared documents and document requests
export const PublicPageHeader: Component = () => {
  const { t } = useI18n();
  const aboutDialog = useAboutDialog();

  return (
    <div class="border-b">
      <div class="px-6 py-4 flex items-center justify-between gap-2 max-w-5xl mx-auto">
        <A
          href="/"
          class="group text-base text-muted-foreground flex gap-2 font-semibold hover:text-foreground transition"
        >
          <div class="i-tabler-file-text size-6 text-primary transform rotate-12deg group-hover:rotate-25deg transition" />
          Papra
        </A>

        <div class="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              as={Button}
              variant="outline"
              aria-label={t('user-menu.trigger.label')}
              size="icon"
            >
              <div class="i-tabler-dots size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent class="min-w-48">
              <DropdownMenuSub>
                <DropdownMenuSubTrigger class="flex items-center gap-2 cursor-pointer">
                  <div class="i-tabler-language size-4 text-muted-foreground" />
                  {t('user-menu.language')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent class="min-w-48">
                  <LanguageSwitcher />
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger class="flex items-center gap-2 cursor-pointer">
                  <div class="i-tabler-sun-moon size-4 text-muted-foreground" />
                  {t('user-menu.theme')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent class="min-w-48">
                  <ThemeSwitcher />
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuItem
                onClick={() => aboutDialog.open()}
                class="flex items-center gap-2 cursor-pointer"
              >
                <div class="i-tabler-info-circle size-4 text-muted-foreground" />
                {t('user-menu.about')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
};
