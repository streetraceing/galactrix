import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProviderInput } from '../../src/types';
import {
  canDiscoverModels,
  createModelDiscoveryRequests,
  modelDiscoveryKey,
} from '../../src/features/telescope/modelDiscovery';

const form: ProviderInput = {
  name: 'Local',
  kind: 'custom',
  baseUrl: 'https://example.com/v1',
  model: '',
  temperature: 0.7,
  topP: 1,
  maxTokens: 1024,
};
const catalog = { supportsAutomaticModels: true, requiresApiKey: true };

test('automatic discovery waits for complete connection fields', () => {
  assert.equal(canDiscoverModels(form, undefined, catalog), false);
  assert.equal(canDiscoverModels(form, 'key', catalog), true);
  assert.equal(
    canDiscoverModels({ ...form, baseUrl: 'https://' }, 'key', catalog),
    false,
  );
  assert.equal(
    canDiscoverModels({ ...form, baseUrl: '' }, 'key', catalog),
    false,
  );
  assert.equal(
    canDiscoverModels({ ...form, id: 'saved' }, undefined, catalog),
    true,
  );
  assert.equal(canDiscoverModels({ ...form, id: 'saved' }, '', catalog), false);
  assert.equal(
    canDiscoverModels(
      { ...form, options: { noAuth: true } },
      undefined,
      catalog,
    ),
    true,
  );
  assert.equal(
    canDiscoverModels(form, 'key', {
      ...catalog,
      supportsAutomaticModels: false,
    }),
    false,
  );
});

test('model and sampling changes do not invalidate discovery', () => {
  assert.equal(
    modelDiscoveryKey(form, 'key'),
    modelDiscoveryKey({ ...form, model: 'chosen', temperature: 0.2 }, 'key'),
  );
  assert.notEqual(
    modelDiscoveryKey(form, 'key'),
    modelDiscoveryKey({ ...form, baseUrl: 'https://other.example.com' }, 'key'),
  );
  assert.notEqual(
    modelDiscoveryKey(form, 'key'),
    modelDiscoveryKey(form, 'new-key'),
  );
});

test('manual and automatic loads share a gate and reject stale responses', () => {
  const requests = createModelDiscoveryRequests();
  requests.begin();
  const first = requests.start(true)!;
  assert.ok(first);
  assert.equal(requests.start(false), null);
  requests.invalidate();
  const second = requests.start(true)!;
  assert.ok(second);
  assert.equal(requests.isCurrent(first), false);
  assert.equal(requests.finish(first), false);
  assert.equal(requests.start(false), null);
  assert.equal(requests.finish(second), true);
  assert.equal(requests.start(true), null);
  const manual = requests.start(false)!;
  assert.ok(manual);
  requests.begin();
  assert.equal(requests.finish(manual), false);
  assert.ok(requests.start(true));
});
