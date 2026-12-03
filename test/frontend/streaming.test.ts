import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  applyStreamedTextToSnapshot,
  preserveGeneratingChats,
  reconcileChatMessages,
} from '../../src/features/chats/chatState.ts';
import type { AppSnapshot, Chat, Message } from '../../src/types.ts';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFile(new URL(path, root), 'utf8');

test('provider client streams SSE and Ollama payloads with cancellation support', async () => {
  const [client, retry, lib, request] = await Promise.all([
    read('src-tauri/src/provider_client.rs'),
    read('src-tauri/src/provider_client/retry.rs'),
    read('src-tauri/src/lib.rs'),
    read('src-tauri/src/provider_client/request.rs'),
  ]);

  assert.match(client, /pub async fn complete_streaming/);
  assert.match(client, /pub\(crate\) struct StreamChunkParser/);
  assert.match(client, /completion_body\(provider, &messages, true\)/);
  assert.match(request, /"stream_options"/);
  assert.match(request, /"include_usage": true/);
  // A provider that answers with plain JSON falls back to buffered parsing.
  assert.match(client, /fall back to the buffered completion path/);
  // A cancelled stream keeps the partial text instead of dropping it.
  assert.match(client, /cancelled = true;/);
  assert.match(retry, /pub\(super\) async fn send_with_retry_raw/);
  assert.match(lib, /fn stream_with_fallback/);
  assert.match(lib, /fn resolve_completion_chain/);
  assert.match(
    lib,
    /result\.cancelled && result\.completion\.content\.trim\(\)\.is_empty\(\)/,
  );
  // All three generation paths stream through an IPC channel.
  for (const command of [
    'regenerate_message',
    'continue_message',
    'send_chat_message',
  ]) {
    assert.match(
      lib,
      new RegExp(`fn ${command}[\\s\\S]{0,220}Channel<StreamDelta>`),
    );
    assert.match(lib, /channel\.send\(StreamDelta \{/);
  }
});

test('the webview renders deltas incrementally over a scoped IPC channel', async () => {
  const [backend, controller] = await Promise.all([
    read('src/lib/backend.ts'),
    read('src/app/useAppController.ts'),
  ]);

  assert.match(backend, /import \{ Channel, invoke \}/);
  assert.match(backend, /function streamChannel/);
  for (const command of [
    'send_chat_message',
    'regenerate_message',
    'continue_message',
  ]) {
    assert.match(
      backend,
      new RegExp(
        `invokeBackend<void>\\('${command}'[\\s\\S]{0,80}channel: streamChannel`,
      ),
    );
  }
  // Send appends into the existing optimistic placeholder; regenerations and
  // continuations arrive by message id and are replaced or created in place.
  assert.match(controller, /const applyStreamedText = useCallback/);
  assert.match(controller, /streamed \+= delta\.delta;/);
  assert.match(controller, /streamedByMessage\.set\(delta\.messageId, text\)/);
  assert.match(
    controller,
    /onDelta\?: \(delta: GenerationStreamDelta\) => void,/,
  );
});

test('streamed text replaces the typing indicator without replaying variant animations', async () => {
  const [list, controller, state] = await Promise.all([
    read('src/features/chats/components/MessageList.tsx'),
    read('src/app/useAppController.ts'),
    read('src/features/chats/chatState.ts'),
  ]);
  assert.match(list, /const isStreaming = message\.streaming === true/);
  assert.match(
    list,
    /!\(isStreaming && message\.content\.trim\(\)\.length > 0\)/,
  );
  assert.match(list, /enabled=\{!isMobile && !hasLiveGeneration\}/);
  assert.match(
    controller,
    /applyStreamedTextToSnapshot\(\s*current,\s*chatId,\s*messageId,\s*text,\s*streamedAt,?\s*\)/,
  );
  assert.match(state, /content: text, streaming: true/);
  assert.match(controller, /acceptingDeltas = false;\s*await refreshChat/);
  assert.match(state, /!current\.pending &&\s*!current\.streaming/);
  assert.match(state, /streaming: undefined/);
});

const assistantMessage = (content: string): Message => ({
  id: 'assistant',
  chatId: 'chat',
  role: 'assistant',
  content,
  createdAt: 10,
  remembered: false,
  activeVariantIndex: 0,
  variants: [],
});

test('identical final content clears transient streaming and pending flags', () => {
  const live = {
    ...assistantMessage('answer'),
    pending: true,
    streaming: true,
  };
  const [final] = reconcileChatMessages([live], 'chat', [
    assistantMessage('answer'),
  ]);
  assert.equal(final.pending, undefined);
  assert.equal(final.streaming, undefined);
  assert.equal(final.content, 'answer');
});

test('unrelated snapshot refresh preserves streaming chats and updates other data', () => {
  const live = {
    ...assistantMessage('partial'),
    pending: true,
    streaming: true,
  };
  const oldChat = {
    id: 'chat',
    preview: '',
    updatedAt: 10,
    messageCount: 1,
  } as Chat;
  const current = {
    chats: [{ ...oldChat, preview: 'partial' }],
    messages: [live],
  } as AppSnapshot;
  const incoming = {
    chats: [oldChat, { ...oldChat, id: 'other' }],
    messages: [{ ...assistantMessage('saved'), id: 'other', chatId: 'other' }],
  } as AppSnapshot;
  const result = preserveGeneratingChats(current, incoming, new Set(['chat']));
  assert.equal(
    result.messages.find((item) => item.id === live.id),
    live,
  );
  assert.equal(
    result.chats.find((item) => item.id === 'chat')?.preview,
    'partial',
  );
  assert.equal(
    result.messages.find((item) => item.id === 'other')?.content,
    'saved',
  );
});

test('stream deltas update only their assistant and preserve unrelated references', () => {
  const old = assistantMessage('old');
  const latest = { ...assistantMessage('latest'), id: 'latest' };
  const other = {
    ...assistantMessage('unrelated'),
    id: 'other-message',
    chatId: 'other',
  };
  const chat = { id: 'chat', preview: 'latest', updatedAt: 10 } as Chat;
  const otherChat = { ...chat, id: 'other' };
  const snapshot = {
    chats: [chat, otherChat],
    messages: [old, latest, other],
  } as AppSnapshot;

  const older = applyStreamedTextToSnapshot(
    snapshot,
    'chat',
    old.id,
    'regenerated',
    20,
  );
  assert.equal(older.chats, snapshot.chats);
  assert.equal(older.messages[0].content, 'regenerated');
  assert.equal(older.messages[1], latest);
  assert.equal(older.messages[2], other);
  const current = applyStreamedTextToSnapshot(
    older,
    'chat',
    latest.id,
    'stream',
    21,
  );
  assert.equal(current.chats[0].preview, 'stream');
  assert.equal(current.chats[1], otherChat);
  assert.equal(
    applyStreamedTextToSnapshot(current, 'chat', latest.id, 'stream', 21),
    current,
  );
  assert.equal(
    applyStreamedTextToSnapshot(current, 'chat', other.id, 'wrong', 22),
    current,
  );
  assert.equal(
    applyStreamedTextToSnapshot(current, 'deleted', 'new', 'wrong', 22),
    current,
  );
  const userMessage = { ...latest, role: 'user' as const };
  const withUser = { ...snapshot, messages: [userMessage] };
  assert.equal(
    applyStreamedTextToSnapshot(withUser, 'chat', userMessage.id, 'wrong', 22),
    withUser,
  );
});

test('stream deltas create a missing placeholder without mutating the old snapshot', () => {
  const chat = { id: 'chat', preview: '', updatedAt: 10 } as Chat;
  const snapshot = { chats: [chat], messages: [] } as AppSnapshot;
  const next = applyStreamedTextToSnapshot(
    snapshot,
    'chat',
    'new',
    'partial',
    30,
  );
  assert.equal(snapshot.messages.length, 0);
  assert.equal(next.messages.length, 1);
  assert.equal(next.messages[0].pending, true);
  assert.equal(next.messages[0].streaming, true);
  assert.equal(next.messages[0].createdAt, 30);
  assert.equal(next.chats[0].preview, 'partial');
});

test('reconciliation does not discard variant feedback changes', () => {
  const variant = { id: 'v', index: 0, content: 'answer', createdAt: 10 };
  const current = { ...assistantMessage('answer'), variants: [variant] };
  const incoming = {
    ...current,
    variants: [{ ...variant, rating: 1, note: 'Useful' }],
  };
  const [next] = reconcileChatMessages([current], 'chat', [incoming]);
  assert.equal(next.variants[0].rating, 1);
  assert.equal(next.variants[0].note, 'Useful');
  assert.equal(reconcileChatMessages([next], 'chat', [incoming])[0], next);
});
