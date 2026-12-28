import { useTheme } from 'next-themes';
import { Icon } from '../../../components/Icon';
import { Surface } from '@heroui/react';
import type { AppSettings } from '../../../types';
import { useTranslation } from 'react-i18next';

const modes = [
  { id: 'system', labelKey: 'theme.system' },
  { id: 'dark', labelKey: 'theme.dark' },
  { id: 'light', labelKey: 'theme.light' },
] as const;

const variants = [
  { id: 'default', label: 'Galactrix' },
  { id: 'lavender', label: 'Lavender' },
  { id: 'discord', label: 'Discord' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'mint', label: 'Mint' },
  { id: 'uber', label: 'Uber' },
  { id: 'rabbit', label: 'Rabbit' },
  { id: 'catppuccin', labelKey: 'theme.variant.catppuccin' },
  { id: 'tokyo-night', labelKey: 'theme.variant.tokyoNight' },
  { id: 'nord', labelKey: 'theme.variant.nord' },
  { id: 'dracula', labelKey: 'theme.variant.dracula' },
  { id: 'rose-pine', labelKey: 'theme.variant.rosePine' },
  { id: 'gruvbox', labelKey: 'theme.variant.gruvbox' },
  { id: 'solarized', labelKey: 'theme.variant.solarized' },
  { id: 'monochrome', labelKey: 'theme.variant.monochrome' },
] as const;

export function ThemeSettings({
  mode,
  variant,
  onModeChange,
  onVariantChange,
}: {
  mode: AppSettings['themeMode'];
  variant: AppSettings['themeVariant'];
  onModeChange: (value: AppSettings['themeMode']) => void;
  onVariantChange: (value: AppSettings['themeVariant']) => void;
}) {
  const { t } = useTranslation('profile');
  const { resolvedTheme } = useTheme();
  return (
    <Surface className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-separator p-4 sm:p-5">
      <h2 className="section-title">{t('themeSettings.appearance')}</h2>
      <p className="section-description">
        {t('themeSettings.theLightOrDarkModeIsSelectedSeparatelyFromThe')}
      </p>
      <div
        role="group"
        aria-label={t('themeSettings.themeMode')}
        className="mt-4 flex min-w-0 flex-wrap gap-1 rounded-xl bg-default/60 p-1 sm:w-fit"
      >
        {modes.map((entry) => (
          <button
            type="button"
            className="min-h-11 min-w-0 grow basis-auto wrap-anywhere rounded-lg px-2 text-sm text-muted transition-colors aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:text-foreground sm:flex-auto sm:px-4"
            aria-pressed={mode === entry.id}
            key={entry.id}
            onClick={() => onModeChange(entry.id)}
          >
            {t(entry.labelKey)}
          </button>
        ))}
      </div>
      <h3 className="mt-5 text-sm font-medium">
        {t('themeSettings.colorTheme')}
      </h3>
      <div
        role="group"
        aria-label={t('themeSettings.themeColorVariant')}
        className="palette-grid mt-2 grid min-w-0 gap-2"
      >
        {variants.map((entry) => {
          const selected = variant === entry.id;
          const label = 'labelKey' in entry ? t(entry.labelKey) : entry.label;
          return (
            <button
              type="button"
              key={entry.id}
              aria-pressed={selected}
              onClick={() => onVariantChange(entry.id)}
              className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-separator text-left transition-colors hover:border-accent/60 aria-pressed:border-accent aria-pressed:bg-accent/10"
            >
              <span
                data-theme={resolvedTheme}
                data-theme-variant={entry.id}
                aria-hidden="true"
                className="palette-preview"
              >
                <span />
                <span />
                <span />
              </span>
              <span className="flex w-full min-w-0 items-center justify-between gap-1 p-2 text-xs font-medium">
                <span className="min-w-0 wrap-anywhere">{label}</span>
                {selected ? (
                  <Icon name="check" className="size-4 shrink-0" />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </Surface>
  );
}
