/** A generation owns one frame. Each update contains the complete text so far. */
export function createStreamFrame(
  publish: (messageId: string, text: string) => void,
  clock: Pick<
    Window,
    'requestAnimationFrame' | 'cancelAnimationFrame'
  > = window,
) {
  const pending = new Map<string, string>();
  let frame: number | undefined;
  let closed = false;

  function flush() {
    frame = undefined;
    if (closed) return;
    for (const [id, text] of pending) publish(id, text);
    pending.clear();
  }

  return {
    enqueue(id: string, text: string) {
      if (closed) return;
      pending.set(id, text);
      frame ??= clock.requestAnimationFrame(flush);
    },
    finish() {
      if (frame !== undefined) clock.cancelAnimationFrame(frame);
      // A suspended WebView may never paint the last frame. Commit it before
      // reconciling with the database and ignore late callbacks afterwards.
      flush();
      closed = true;
    },
  };
}
