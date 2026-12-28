import type { UsagePoint } from '../../types';

export type UsageMetric = 'tokens' | 'requests';
export type UsageRange = 'week' | 'month' | 'all';

export function usageValue(point: UsagePoint, metric: UsageMetric) {
  return metric === 'tokens' ? point.tokens : point.requests;
}

export function usageForProvider(
  usage: readonly UsagePoint[],
  providerId: string | null | undefined,
): UsagePoint[] {
  if (providerId === undefined) return [...usage];
  return usage.map((point) => {
    if (!point.byProvider?.length && providerId === null) return { ...point };
    const matching =
      point.byProvider?.filter(
        (entry) => (entry.providerId ?? null) === providerId,
      ) ?? [];
    const totals = matching.reduce(
      (sum, entry) => ({
        inputTokens: sum.inputTokens + entry.inputTokens,
        outputTokens: sum.outputTokens + entry.outputTokens,
        requests: sum.requests + entry.requests,
      }),
      { inputTokens: 0, outputTokens: 0, requests: 0 },
    );
    return {
      day: point.day,
      ...totals,
      tokens: totals.inputTokens + totals.outputTokens,
    };
  });
}

export function usageForRange(
  usage: readonly UsagePoint[],
  range: UsageRange,
): UsagePoint[] {
  const count = range === 'week' ? 7 : range === 'month' ? 30 : usage.length;
  return usage.slice(Math.max(0, usage.length - count));
}

export function usageSummary(
  usage: readonly UsagePoint[],
  metric: UsageMetric,
) {
  let total = 0;
  let activeDays = 0;
  let peak: UsagePoint | undefined;

  for (const point of usage) {
    const value = usageValue(point, metric);
    total += value;
    if (value > 0) activeDays += 1;
    if (!peak || value > usageValue(peak, metric)) peak = point;
  }

  return {
    total,
    activeDays,
    average: usage.length > 0 ? total / usage.length : 0,
    peak,
  };
}

// usage_history returns contiguous UTC day buckets in chronological order.
export function recentActivity(usage: readonly UsagePoint[]) {
  const days = usage.slice(-28);
  let longest = 0;
  let run = 0;
  let peak = 0;
  let active = 0;
  for (const point of days) {
    if (point.requests === 0) {
      run = 0;
      continue;
    }
    active++;
    longest = Math.max(longest, ++run);
    peak = Math.max(peak, point.requests);
  }
  return { days, longest, peak, active };
}
