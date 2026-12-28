import { Button } from '@heroui/react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../components/Icon';
import { UiModal } from '../../../components/ui/UiModal';
import type { Message } from '../../../types';
import {
  indexConversation,
  indexSections,
  type IndexSection,
} from '../conversationIndex';
import { formatMessageDate, formatMessageTime } from '../messageTime';
import { markdownToPreview } from '../utils';

const pageSize = 24;
export function ConversationIndex({
  messages,
  onJump,
  onClose,
}: {
  messages: Message[];
  onJump: (index: number) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation('chats');
  const [section, setSection] = useState<IndexSection>('days');
  const [page, setPage] = useState(0);
  const index = useMemo(() => indexConversation(messages), [messages]);
  const entries = index[section];
  const pages = Math.ceil(entries.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  const end = entries.length - current * pageSize;
  const language = i18n.resolvedLanguage ?? i18n.language;
  return (
    <UiModal
      title={t('index.title')}
      isOpen
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      headerActions={
        <div
          role="group"
          aria-label={t('index.title')}
          className="flex flex-wrap gap-1"
        >
          {indexSections.map((key) => (
            <Button
              key={key}
              size="sm"
              className="min-h-10 h-auto max-w-full whitespace-normal wrap-anywhere rounded-xl"
              variant={section === key ? 'secondary' : 'ghost'}
              aria-pressed={section === key}
              onPress={() => {
                setSection(key);
                setPage(0);
              }}
            >
              {t(`index.${key}` as const)}{' '}
              <span className="text-muted">{index[key].length}</span>
            </Button>
          ))}
        </div>
      }
      footer={
        pages > 1 ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              variant="tertiary"
              className="min-h-10"
              isDisabled={current === 0}
              onPress={() => setPage(current - 1)}
            >
              {t('index.newer')}
            </Button>
            <span className="text-xs tabular-nums text-muted">
              {current + 1} / {pages}
            </span>
            <Button
              variant="tertiary"
              className="min-h-10"
              isDisabled={current + 1 >= pages}
              onPress={() => setPage(current + 1)}
            >
              {t('index.older')}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div
        key={section + current}
        className="max-h-[min(54dvh,32rem)] divide-y divide-separator overflow-y-auto overscroll-contain"
      >
        {entries
          .slice(Math.max(0, end - pageSize), end)
          .reverse()
          .map((position) => {
            const message = messages[position];
            return (
              <button
                key={message.id}
                type="button"
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-default focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                onClick={() => onJump(position)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted">
                    {formatMessageDate(message.createdAt, language)} ·{' '}
                    {formatMessageTime(message.createdAt, language)} · #
                    {position + 1}
                  </span>
                  <span className="mt-1 line-clamp-2 wrap-anywhere text-sm">
                    {markdownToPreview(message.content.slice(0, 300)) ||
                      t('index.jump')}
                  </span>
                </span>
                <Icon name="chevron" className="size-4 shrink-0 text-muted" />
              </button>
            );
          })}
        {!entries.length ? (
          <p className="p-5 text-center text-sm text-muted" role="status">
            {t('index.empty')}
          </p>
        ) : null}
      </div>
    </UiModal>
  );
}
