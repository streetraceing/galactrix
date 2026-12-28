import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultSettings } from '../../src/app/appState.ts';
import { createSettingsWriter } from '../../src/app/settingsWriter.ts';

test('a slower theme-mode write cannot overwrite a later palette choice', async () => {
  const initial = createDefaultSettings();
  const light = { ...initial, themeMode: 'light' as const };
  const nord = { ...light, themeVariant: 'nord' as const };
  const gate = Promise.withResolvers<void>();
  const writes: string[] = [];
  const save = createSettingsWriter(async (settings) => {
    writes.push(settings.themeVariant);
    if (settings === light) await gate.promise;
    return settings;
  });
  const first = save(light, initial);
  const next = save(nord, light);
  assert.deepEqual(writes, ['default']);
  gate.resolve();
  await first;
  assert.deepEqual(await next, { ok: true, settings: nord });
  assert.deepEqual(writes, ['default', 'nord']);
});

test('queued failures roll back to the last commit and leave the writer usable after a restore', async () => {
  const initial = createDefaultSettings();
  const light = { ...initial, themeMode: 'light' as const };
  const confirmed = { ...light, profileName: 'normalized' };
  const rejected = { ...light, themeVariant: 'nord' as const };
  const error = new Error('storage error');
  const save = createSettingsWriter(async (settings) => {
    if (settings === rejected) throw error;
    return confirmed;
  });
  const results = await Promise.all([
    save(light, initial),
    save(rejected, light),
    save(rejected, rejected),
  ]);
  assert.deepEqual(
    results.slice(1),
    [1, 2].map(() => ({ ok: false, settings: confirmed, error })),
  );
  assert.deepEqual(await save(rejected, initial), {
    ok: false,
    settings: initial,
    error,
  });
  assert.equal((await save(light, initial)).ok, true);
});
