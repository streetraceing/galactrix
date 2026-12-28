import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppPanel } from '../../../components/ui/AppPanel';
import { getLocale } from '../../../i18n';
import type { UsagePoint } from '../../../types';
import { recentActivity } from '../usageStats';

const dayMs = 86_400_000;

export function ActivityCalendar({ usage }: { usage: readonly UsagePoint[] }) {
  const { t } = useTranslation('profile');
  const locale = getLocale();
  const [picked, setPicked] = useState<number>();
  const { days, active, longest, peak } = useMemo(
    () => recentActivity(usage),
    [usage],
  );
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const selected =
    days.find((point) => point.day === picked) ?? days[days.length - 1];
  if (!selected || !peak) return null;
  function describe(point: UsagePoint) {
    return t('activity.detail', {
      date: date.format(point.day * dayMs),
      requests: number.format(point.requests),
      tokens: number.format(point.tokens),
    });
  }
  return (
    <AppPanel className="p-3 sm:p-5">
      <div className="grid items-center gap-4 md:grid-cols-2">
        <div>
          <h2 className="section-title">{t('activity.title')}</h2>
          <p className="section-description">
            {t('activity.summary', { active, total: days.length, longest })}
          </p>
          <p className="mt-3 text-sm text-muted">{t('activity.hint')}</p>
        </div>
        <div className="min-w-0">
          <div
            className="grid grid-cols-7 gap-0.5 sm:gap-1"
            role="group"
            aria-label={t('activity.title')}
          >
            {days.map((point) => {
              const strength = Math.round(
                12 + 30 * Math.sqrt(point.requests / peak),
              );
              return (
                <button
                  key={point.day}
                  type="button"
                  className="min-h-10 rounded-lg text-sm font-medium tabular-nums outline-offset-1 transition-colors hover:outline hover:outline-accent focus-visible:outline-2 focus-visible:outline-focus aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-foreground"
                  aria-pressed={point.day === selected.day}
                  aria-label={describe(point)}
                  style={{
                    backgroundColor: point.requests
                      ? `color-mix(in oklab, var(--accent) ${strength}%, var(--surface))`
                      : 'var(--surface-secondary)',
                  }}
                  onClick={() => setPicked(point.day)}
                >
                  {new Date(point.day * dayMs).getUTCDate()}
                </button>
              );
            })}
          </div>
          <p
            role="status"
            className="mt-3 wrap-anywhere text-center text-sm tabular-nums"
          >
            {describe(selected)}
          </p>
        </div>
      </div>
    </AppPanel>
  );
}
