export class StartupTimeoutError extends Error {
  constructor() {
    super('Application startup timed out');
    this.name = 'StartupTimeoutError';
  }
}

export const STARTUP_ATTEMPT_MS = 15_000;

/** A wall-clock deadline also expires when Android suspends WebView timers. */
export async function loadStartupData<Jobs, Snapshot>(
  loadJobs: () => Promise<Jobs>,
  loadSnapshot: () => Promise<Snapshot>,
  timeoutMs = STARTUP_ATTEMPT_MS,
  {
    signal,
    now = Date.now,
    wakeTarget = typeof window === 'undefined' ? undefined : window,
  }: {
    signal?: AbortSignal;
    now?: () => number;
    wakeTarget?: EventTarget;
  } = {},
): Promise<{ jobs: Jobs; snapshot: Snapshot }> {
  const expiresAt = now() + timeoutMs;
  let expired = false;
  const checkDeadline = () => {
    if (signal?.aborted)
      throw new DOMException('Startup cancelled', 'AbortError');
    if (expired || now() >= expiresAt) throw new StartupTimeoutError();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  let onWake: (() => void) | undefined;
  const wakeEvents = [
    'visibilitychange',
    'pageshow',
    'focus',
    'galactrix:resume',
  ];
  const deadline = new Promise<never>((_, reject) => {
    const expire = () => {
      expired = true;
      reject(new StartupTimeoutError());
    };
    onAbort = () => reject(new DOMException('Startup cancelled', 'AbortError'));
    onWake = () => {
      if (now() >= expiresAt) expire();
    };
    timer = setTimeout(expire, timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    for (const event of wakeEvents)
      wakeTarget?.addEventListener(event, onWake, true);
  });
  try {
    return await Promise.race([
      (async () => {
        checkDeadline();
        // Keep jobs-before-snapshot ordering so completed responses are not lost.
        const jobs = await loadJobs();
        checkDeadline();
        const snapshot = await loadSnapshot();
        checkDeadline();
        return { jobs, snapshot };
      })(),
      deadline,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    if (onWake) {
      for (const event of wakeEvents)
        wakeTarget?.removeEventListener(event, onWake, true);
    }
  }
}

/** Retry read-only startup once, without restarting an obsolete boot attempt. */
export async function retryStartupData<T>(
  load: () => Promise<T>,
  isCurrent: () => boolean,
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!isCurrent()) throw error;
    return load();
  }
}
