import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { providerFaviconDomain } from '../../src/lib/providerFaviconDomain';
import {
  orderedStyleIds,
  effectiveStyleItemIds,
} from '../../src/features/chats/chatConfig';
import {
  defaultPromptConfig,
  clonePromptConfig,
} from '../../src/features/chats/promptConfig';
import { usageForProvider } from '../../src/features/profile/usageStats';
import type { GalaxyItem, UsagePoint } from '../../src/types';

test('provider favicon uses the public site instead of API paths and private hosts', () => {
  assert.equal(
    providerFaviconDomain('custom', 'https://api.router.com/v1'),
    'router.com',
  );
  assert.equal(
    providerFaviconDomain('custom', 'https://router.requesty.ai/v1'),
    'requesty.ai',
  );
  assert.equal(
    providerFaviconDomain('custom', 'https://api.foo.co.uk'),
    'foo.co.uk',
  );
  assert.equal(
    providerFaviconDomain('custom', 'https://api.foo.github.io'),
    'foo.github.io',
  );
  assert.equal(
    providerFaviconDomain('custom', 'http://127.0.0.1:8000'),
    undefined,
  );
  assert.equal(
    providerFaviconDomain('custom', 'https://key@router.com'),
    undefined,
  );
  assert.equal(providerFaviconDomain('openrouter'), 'openrouter.ai');
});

test('saved style lists preserve order and chat overrides replace character styles', () => {
  const character: GalaxyItem = {
    id: 'character',
    kind: 'character',
    name: 'Character',
    description: '',
    badge: '',
    accent: '',
    updatedAt: 0,
    data: {
      definitionSections: [],
      stylePreset: 'custom',
      styleItemId: 'a',
      additionalStyleIds: ['b', 'a', 'c'],
      promptSetIds: [],
    },
  };
  assert.deepEqual(orderedStyleIds('a', ['b', 'a', 'c']), ['a', 'b', 'c']);
  const config = {
    characterId: character.id,
    promptConfig: defaultPromptConfig,
  };
  assert.deepEqual(effectiveStyleItemIds(config, [character]), ['a', 'b', 'c']);
  const overridden = {
    ...config,
    styleItemId: 'd',
    promptConfig: { ...defaultPromptConfig, additionalStyleIds: ['e', 'd'] },
  };
  assert.deepEqual(effectiveStyleItemIds(overridden, [character]), ['d', 'e']);
  const cloned = clonePromptConfig(overridden.promptConfig);
  cloned.additionalStyleIds?.push('f');
  assert.deepEqual(overridden.promptConfig.additionalStyleIds, ['e', 'd']);
});

test('provider usage filters the same calendar without changing global totals', () => {
  const usage: UsagePoint[] = [
    {
      day: 1,
      inputTokens: 10,
      outputTokens: 7,
      tokens: 17,
      requests: 3,
      byProvider: [
        { providerId: 'a', inputTokens: 6, outputTokens: 2, requests: 1 },
        { providerId: 'b', inputTokens: 4, outputTokens: 5, requests: 2 },
      ],
    },
    { day: 2, inputTokens: 2, outputTokens: 1, tokens: 3, requests: 1 },
  ];
  assert.deepEqual(usageForProvider(usage, undefined), usage);
  assert.deepEqual(
    usageForProvider(usage, 'a').map((point) => point.tokens),
    [8, 0],
  );
  assert.deepEqual(
    usageForProvider(usage, 'b').map((point) => point.requests),
    [2, 0],
  );
  assert.deepEqual(
    usageForProvider(usage, null).map((point) => point.tokens),
    [0, 3],
  );
});

test('chat previews are transient and provider warnings have a settings action', () => {
  const source = readFileSync(
    new URL('../../src/features/chats/ChatsScreen.tsx', import.meta.url),
    'utf8',
  );
  assert.match(source, /seenFailureIds/);
  assert.match(source, /setTimeout\(\(\) => setPreviewFailureId\(undefined\)/);
  assert.match(source, /!activeProvider && !activeChat.archived/);
  assert.match(source, /missingProvider[\s\S]*?setConfigTarget\(activeChat\)/);
});
