import type { Message } from '../../types';

export type ChatStats = {
  total: number;
  userCount: number;
  assistantCount: number;
  systemCount: number;
  reportedInputTokens: number;
  reportedOutputTokens: number;
  estimatedTokens: number;
  avgLatencyMs: number | null;
  activeDays: Array<{ dayKey: string; count: number }>;
  firstMessageAt: number | null;
  lastMessageAt: number | null;
};

function localDayKey(timestampSeconds: number): string {
  const date = new Date(timestampSeconds * 1_000);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Token totals prefer provider-reported usage over per-response estimates.
export function buildChatStats(messages: Message[]): ChatStats {
  let userCount = 0;
  let assistantCount = 0;
  let systemCount = 0;
  let reportedInputTokens = 0;
  let reportedOutputTokens = 0;
  let estimatedTokens = 0;
  let latencySum = 0;
  let latencyCount = 0;
  const dayCounts = new Map<string, { count: number; firstAt: number }>();
  let firstMessageAt: number | null = null;
  let lastMessageAt: number | null = null;

  for (const message of messages) {
    firstMessageAt = Math.min(
      firstMessageAt ?? message.createdAt,
      message.createdAt,
    );
    lastMessageAt = Math.max(
      lastMessageAt ?? message.createdAt,
      message.createdAt,
    );
    if (message.role === 'user') userCount += 1;
    else if (message.role === 'assistant') assistantCount += 1;
    else systemCount += 1;

    const dayKey = localDayKey(message.createdAt);
    const day = dayCounts.get(dayKey);
    if (day) {
      day.count += 1;
      day.firstAt = Math.min(day.firstAt, message.createdAt);
    } else {
      dayCounts.set(dayKey, { count: 1, firstAt: message.createdAt });
    }

    if (message.role !== 'assistant') continue;
    const report = message.variants.find(
      (variant) => variant.index === message.activeVariantIndex,
    )?.report;
    if (!report) continue;
    if (report.reportedUsage) {
      reportedInputTokens += report.reportedUsage.inputTokens;
      reportedOutputTokens += report.reportedUsage.outputTokens;
    } else {
      estimatedTokens += report.estimatedTokens.totalTokens;
    }
    if (report.latencyMs != null) {
      latencySum += report.latencyMs;
      latencyCount += 1;
    }
  }

  const activeDays = [...dayCounts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[1].firstAt - b[1].firstAt)
    .map(([dayKey, { count }]) => ({ dayKey, count }));

  return {
    total: messages.length,
    userCount,
    assistantCount,
    systemCount,
    reportedInputTokens,
    reportedOutputTokens,
    estimatedTokens,
    avgLatencyMs:
      latencyCount > 0 ? Math.round(latencySum / latencyCount) : null,
    activeDays,
    firstMessageAt,
    lastMessageAt,
  };
}
