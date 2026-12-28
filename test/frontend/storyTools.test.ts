import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { insertSnippetText } from '../../src/features/chats/composerTools.ts';
import { indexConversation } from '../../src/features/chats/conversationIndex.ts';
import {
  drawScene,
  rollDice,
  sceneOptions,
  sceneParts,
  diceSizes,
} from '../../src/features/chats/storyTools.ts';
import type { Message } from '../../src/types.ts';

test('every scene option has a local string, and each unpinned part changes without retries', () => {
  for (const language of ['ru', 'en']) {
    const labels = JSON.parse(
      readFileSync(
        new URL(
          `../../src/i18n/locales/${language}/chats.json`,
          import.meta.url,
        ),
        'utf8',
      ),
    );
    for (const part of sceneParts) {
      const choices = sceneOptions.map((i) => labels[`scene.${part}.${i}`]);
      assert.ok(choices.every(Boolean));
      assert.equal(new Set(choices).size, sceneOptions.length);
    }
  }
  assert.deepEqual(
    drawScene(undefined, [], () => 0),
    { place: 0, event: 0, turn: 0 },
  );
  assert.deepEqual(
    drawScene(undefined, [], () => 0.99999),
    { place: 7, event: 7, turn: 7 },
  );
  for (const i of sceneOptions) {
    const previous = { place: i, event: i, turn: i };
    const outcomes = new Set<number>();
    for (let n = 0; n < 7; n++) {
      const next = drawScene(previous, ['place', 'turn'], () => (n + 0.5) / 7);
      assert.equal(next.place, i);
      assert.equal(next.turn, i);
      assert.notEqual(next.event, i);
      outcomes.add(next.event);
    }
    assert.equal(outcomes.size, 7);
    assert.deepEqual(
      drawScene(previous, sceneParts, () => assert.fail('all held')),
      previous,
    );
  }
});

test('dice preserve individual throws and signed bonuses and replace only selected draft text', () => {
  let i = 0;
  const roll = rollDice(20, 2, -3, () => [0, 0.9999][i++]);
  assert.deepEqual(roll.throws, [1, 20]);
  assert.equal(roll.total, 18);
  assert.equal(roll.text, '2d20 - 3 = 18 [1, 20]');
  const draft = insertSnippetText('до ** после', 3, 5, roll.text);
  assert.equal(draft.value, 'до \n\n' + roll.text + '\n\n после');
  assert.equal(draft.selectionEnd, draft.value.indexOf('\n\n после'));
  for (const die of diceSizes) {
    assert.equal(rollDice(die, 10, 20, () => 0.9999).total, 10 * die + 20);
    assert.equal(rollDice(die, 1, 0, () => 0).expression, '1d' + die);
  }
  for (const count of [NaN, -1, 0, 11, 1.5])
    assert.throws(() => rollDice(4, count, 0), RangeError);
  for (const bonus of [21, -21, 0.5])
    assert.throws(() => rollDice(4, 1, bonus), RangeError);
});

test('the conversation index retains original positions, excludes transient rows and includes a liked alternative', () => {
  const base: Message = {
    id: 'a',
    chatId: 'chat',
    content: 'a',
    createdAt: new Date(2026, 1, 11, 12).getTime() / 1000,
    role: 'assistant',
    remembered: false,
    activeVariantIndex: 0,
    variants: [],
  };
  const variants = [-1, 1].map((rating, index) => ({
    id: String(index),
    content: String(index),
    createdAt: base.createdAt,
    index,
    rating,
  }));
  const nextDay = base.createdAt + 86400;
  assert.deepEqual(
    indexConversation([
      { ...base, pending: true, remembered: true },
      base,
      { ...base, id: 'b', remembered: true, variants },
      { ...base, id: 'c', createdAt: nextDay, variants, streaming: true },
      { ...base, id: 'd', createdAt: nextDay, variants: variants.slice(0, 1) },
    ]),
    { days: [1, 4], memory: [2], variants: [2], rated: [2] },
  );
  assert.deepEqual(indexConversation([]), {
    days: [],
    memory: [],
    variants: [],
    rated: [],
  });
});
