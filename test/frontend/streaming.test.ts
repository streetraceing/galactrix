import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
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
  assert.match(controller, /content: text, streaming: true/);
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
