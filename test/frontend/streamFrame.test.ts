import assert from 'node:assert/strict';
import test from 'node:test';
import { createStreamFrame } from '../../src/features/chats/streamFrame.ts';

test('a stream paints the latest complete text per message once a frame and flushes while hidden', () => {
  const calls: string[] = [];
  const frames: FrameRequestCallback[] = [];
  const cancelled: number[] = [];
  const stream = createStreamFrame((id, text) => calls.push(id + text), {
    requestAnimationFrame: (fn) => frames.push(fn) - 1,
    cancelAnimationFrame: (id) => cancelled.push(id),
  });
  for (let i = 1; i <= 1000; i++) stream.enqueue('a', String(i));
  stream.enqueue('b', '7');
  assert.equal(frames.length, 1);
  assert.equal(calls.length, 0);
  frames[0](16);
  assert.deepEqual(calls, ['a1000', 'b7']);
  stream.enqueue('a', '1001');
  stream.finish();
  assert.deepEqual(calls, ['a1000', 'b7', 'a1001']);
  frames[1](32);
  stream.enqueue('b', 'late');
  stream.finish();
  assert.equal(frames.length, 2);
  assert.deepEqual(cancelled, [1]);
  assert.equal(calls.length, 3);
});
