import type { AppSnapshot, Message } from '../../types';

export function sortChats(chats: AppSnapshot['chats']) {
  return [...chats].sort(
    (left, right) =>
      Number(right.pinned) - Number(left.pinned) ||
      right.updatedAt - left.updatedAt,
  );
}

function sameMessageVariants(
  left: Message['variants'],
  right: Message['variants'],
) {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return left.every((variant, index) => {
    const candidate = right[index];
    if (variant === candidate) return true;
    return (
      candidate != null &&
      variant.id === candidate.id &&
      variant.index === candidate.index &&
      variant.content === candidate.content &&
      variant.createdAt === candidate.createdAt &&
      Boolean(variant.edited) === Boolean(candidate.edited) &&
      variant.rating === candidate.rating &&
      variant.note === candidate.note &&
      (variant.report === candidate.report ||
        JSON.stringify(variant.report) === JSON.stringify(candidate.report))
    );
  });
}

export function reconcileChatMessages(
  currentMessages: Message[],
  chatId: string,
  incomingMessages: Message[],
) {
  const currentById = new Map<string, Message>();
  const otherMessages: Message[] = [];
  for (const message of currentMessages) {
    if (message.chatId === chatId) currentById.set(message.id, message);
    else otherMessages.push(message);
  }
  const reconciled = incomingMessages.map((message) => {
    const current = currentById.get(message.id);
    if (!current) return message;

    const unchanged =
      !current.pending &&
      !current.streaming &&
      current.role === message.role &&
      current.content === message.content &&
      current.updatedAt === message.updatedAt &&
      Boolean(current.edited) === Boolean(message.edited) &&
      current.remembered === message.remembered &&
      current.activeVariantIndex === message.activeVariantIndex &&
      sameMessageVariants(current.variants, message.variants);
    if (unchanged) return current;

    return {
      ...message,
      // Optimistic messages use the same ids as the database rows. Keeping the
      // displayed timestamp prevents the message header from jumping at commit.
      createdAt: current.pending ? current.createdAt : message.createdAt,
      pending: undefined,
      streaming: undefined,
    };
  });

  return [...otherMessages, ...reconciled];
}

export function findMessageChatId(messages: Message[], messageId: string) {
  return messages.find((message) => message.id === messageId)?.chatId;
}

export function selectMessageVariantInSnapshot(
  snapshot: AppSnapshot,
  messageId: string,
  variantIndex: number,
  updatedAt: number,
) {
  const message = snapshot.messages.find((item) => item.id === messageId);
  const selected = message?.variants.find(
    (variant) => variant.index === variantIndex,
  );
  if (!message || !selected) return snapshot;

  let latestMessageId = '';
  for (let index = snapshot.messages.length - 1; index >= 0; index -= 1) {
    const candidate = snapshot.messages[index];
    if (candidate?.chatId === message.chatId) {
      latestMessageId = candidate.id;
      break;
    }
  }

  return {
    ...snapshot,
    messages: snapshot.messages.map((item) =>
      item.id === messageId
        ? {
            ...item,
            content: selected.content,
            updatedAt,
            edited: Boolean(selected.edited),
            activeVariantIndex: selected.index,
          }
        : item,
    ),
    chats:
      latestMessageId === messageId
        ? snapshot.chats.map((chat) =>
            chat.id === message.chatId
              ? { ...chat, preview: selected.content }
              : chat,
          )
        : snapshot.chats,
  };
}

/** Do not replace an in-flight chat with a snapshot taken before its commit. */
export function preserveGeneratingChats(
  current: AppSnapshot,
  incoming: AppSnapshot,
  generatingChatIds: ReadonlySet<string>,
): AppSnapshot {
  if (generatingChatIds.size === 0) return incoming;
  const liveChats = new Map(current.chats.map((chat) => [chat.id, chat]));
  const retainedIds = new Set(
    incoming.chats
      .filter(
        (chat) => generatingChatIds.has(chat.id) && liveChats.has(chat.id),
      )
      .map((chat) => chat.id),
  );
  return {
    ...incoming,
    chats: incoming.chats.map((chat) => {
      const live = retainedIds.has(chat.id)
        ? liveChats.get(chat.id)
        : undefined;
      return live
        ? {
            ...chat,
            preview: live.preview,
            updatedAt: live.updatedAt,
            messageCount: live.messageCount,
          }
        : chat;
    }),
    messages: [
      ...incoming.messages.filter(
        (message) => !retainedIds.has(message.chatId),
      ),
      ...current.messages.filter((message) => retainedIds.has(message.chatId)),
    ],
  };
}

export function applyStreamedTextToSnapshot(
  snapshot: AppSnapshot,
  chatId: string,
  messageId: string,
  text: string,
  streamedAt: number,
): AppSnapshot {
  const chatIndex = snapshot.chats.findIndex((chat) => chat.id === chatId);
  if (chatIndex < 0) return snapshot;

  let messageIndex = -1;
  let latestMessageId: string | undefined;
  for (let index = snapshot.messages.length - 1; index >= 0; index -= 1) {
    const message = snapshot.messages[index];
    if (message.chatId === chatId) latestMessageId ??= message.id;
    if (message.id !== messageId) continue;
    if (message.chatId !== chatId || message.role !== 'assistant') {
      return snapshot;
    }
    messageIndex = index;
    break;
  }

  const messages = snapshot.messages.slice();
  if (messageIndex >= 0) {
    const message = messages[messageIndex];
    if (message.content === text && message.streaming) return snapshot;
    messages[messageIndex] = { ...message, content: text, streaming: true };
  } else {
    messages.push({
      id: messageId,
      chatId,
      role: 'assistant',
      content: text,
      createdAt: streamedAt,
      remembered: false,
      activeVariantIndex: 0,
      variants: [],
      pending: true,
      streaming: true,
    });
  }

  if (messageIndex >= 0 && latestMessageId !== messageId) {
    return { ...snapshot, messages };
  }
  const chat = snapshot.chats[chatIndex];
  if (chat.preview === text && chat.updatedAt === streamedAt) {
    return { ...snapshot, messages };
  }
  const chats = snapshot.chats.slice();
  chats[chatIndex] = { ...chat, preview: text, updatedAt: streamedAt };
  return { ...snapshot, chats, messages };
}
