import type { Message } from '../../types';
import { messageDateKey } from './messageTime';

export const indexSections = ['days', 'memory', 'variants', 'rated'] as const;
export type IndexSection = (typeof indexSections)[number];

export function indexConversation(messages: readonly Message[]) {
  const sections: Record<IndexSection, number[]> = {
    days: [],
    memory: [],
    variants: [],
    rated: [],
  };
  let lastDay: string | undefined;
  messages.forEach((message, index) => {
    if (message.pending || message.streaming) return;
    const day = messageDateKey(message.createdAt);
    if (day !== lastDay) sections.days.push(index);
    lastDay = day;
    if (message.remembered) sections.memory.push(index);
    if (message.variants.length > 1) sections.variants.push(index);
    if (message.variants.some((variant) => (variant.rating ?? 0) > 0))
      sections.rated.push(index);
  });
  return sections;
}
