import assert from 'node:assert/strict';
import test from 'node:test';
import { groupMessagesByChat } from '../../src/features/chats/chatMessages.ts';
import { searchChats } from '../../src/features/chats/chatSearch.ts';
import { defaultPromptConfig } from '../../src/features/chats/promptConfig.ts';
import {
  filterLibrary,
  groupLibrary,
} from '../../src/features/galaxies/libraryIndex.ts';
import { filterProviders } from '../../src/features/telescope/providerFilter.ts';
import {
  recentActivity,
  usageForProvider,
} from '../../src/features/profile/usageStats.ts';
import {
  requestProviderQuickCreate,
  subscribeProviderQuickCreate,
} from '../../src/lib/providerQuickCreate.ts';
import type { Chat, Message, Provider, GalaxyItem } from '../../src/types.ts';

test('a shared message index preserves preview selection and never adds results from another collection', () => {
  const chat: Chat = {
    id: 'a',
    title: 'Прогулка',
    preview: '',
    updatedAt: 10,
    messageCount: 2,
    pinned: false,
    archived: false,
    autoTitle: true,
    worldbookIds: [],
    tags: [],
    lastReadAt: 0,
    promptConfig: defaultPromptConfig,
    generationSettings: {},
  };
  const messages: Message[] = [
    'первый лёд',
    'второй лед',
    'лёд за пределами коллекции',
  ].map((content, index) => ({
    id: String(index),
    chatId: index === 2 ? 'b' : 'a',
    role: 'assistant',
    content,
    createdAt: index,
    remembered: false,
    activeVariantIndex: 0,
    variants: [],
  }));
  const index = groupMessagesByChat(messages);
  const hits = searchChats([chat], index, ' ЛЁД ');
  assert.deepEqual(hits, searchChats([chat], messages, 'лед'));
  assert.equal(hits[0].matchPreview, 'второй лед');
  assert.equal(searchChats([chat], index, 'пределами').length, 0);
  assert.equal(searchChats([chat], index, '')[0].chat, chat);
});

test('sorting by name uses numeric order within each kind and never mutates the source', () => {
  const base: GalaxyItem = {
    id: 'a',
    kind: 'character',
    name: 'Кот 10',
    description: 'Ёжик',
    updatedAt: 50,
    accent: '',
    badge: '',
    data: {},
  };
  const items = Object.freeze([
    base,
    { ...base, id: 'b', name: 'Кот 2', updatedAt: 20 },
    { ...base, id: 'c', kind: 'style' as const, name: 'Кот 1' },
  ]);
  assert.equal(groupLibrary(items).style[0].id, 'c');
  assert.equal(filterLibrary(items, 'ЕЖИК', 'name', 'ru').character[0].id, 'b');
  assert.equal(filterLibrary(items, '', 'recent', 'ru').character[0], base);
  assert.equal(filterLibrary(items, '', 'oldest', 'ru').character[0].id, 'b');
  assert.equal(filterLibrary(items, 'нет', 'oldest', 'ru').character.length, 0);
  assert.equal(items[0], base);
});

test('provider search combines words across connection and model names with the status scope', () => {
  const base: Provider = {
    id: 'a',
    name: 'Local studio',
    model: 'Llama',
    embeddingModel: 'bge-large',
    kind: 'ollama',
    temperature: 0.5,
    maxTokens: 100,
    topP: 1,
    status: 'connected',
    hasSecret: false,
    baseUrl: 'https://internal.example',
  };
  const items = [
    base,
    { ...base, id: 'b', name: 'Remote', status: 'error' as const },
  ];
  assert.equal(filterProviders(items, ' ', 'all'), items);
  assert.deepEqual(filterProviders(items, ' LARGE   local ', 'all'), [base]);
  assert.deepEqual(filterProviders(items, 'ollama', 'error'), [items[1]]);
  assert.deepEqual(filterProviders(items, 'LLAMA', 'disabled'), []);
  assert.deepEqual(filterProviders(items, 'internal', 'all'), []);
});

test('provider quick create survives lazy screen loading and is consumed just once', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: new EventTarget(),
  });
  try {
    let count = 0;
    requestProviderQuickCreate();
    const detach = subscribeProviderQuickCreate(() => count++);
    assert.equal(count, 1);
    detach();
    const detachNext = subscribeProviderQuickCreate(() => count++);
    assert.equal(count, 1);
    requestProviderQuickCreate();
    assert.equal(count, 2);
    detachNext();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('activity shows the last 28 days, counts only consecutive days and follows provider selection', () => {
  const usage = Array.from({ length: 42 }, (_, day) => ({
    day,
    requests: day < 14 ? 99 : 5,
    inputTokens: 10,
    outputTokens: 20,
    tokens: 30,
    byProvider: [
      {
        providerId: 'x',
        requests: day % 5 === 0 ? 0 : 3,
        inputTokens: 2,
        outputTokens: 7,
      },
    ],
  }));
  const all = recentActivity(usage);
  assert.equal(all.days.length, 28);
  assert.equal(all.days[0].day, 14);
  assert.equal(all.peak, 5);
  assert.equal(all.longest, 28);
  const provider = recentActivity(usageForProvider(usage, 'x'));
  assert.equal(provider.longest, 4);
  assert.equal(provider.peak, 3);
  assert.equal(provider.active, 22);
  assert.equal(provider.days[0].tokens, 9);
  assert.deepEqual(recentActivity([]), {
    days: [],
    active: 0,
    longest: 0,
    peak: 0,
  });
});
