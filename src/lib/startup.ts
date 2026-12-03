export class StartupTimeoutError extends Error {
  constructor() {
    super('Application startup timed out');
    this.name = 'StartupTimeoutError';
  }
}

/** Read-only startup work has a deadline; late replies cannot mutate UI state. */
export async function loadStartupData<Jobs, Snapshot>(
  loadJobs: () => Promise<Jobs>,
  loadSnapshot: () => Promise<Snapshot>,
  timeoutMs = 15_000,
): Promise<{ jobs: Jobs; snapshot: Snapshot }> {
  const expiresAt = Date.now() + timeoutMs;
  let expired = false;
  const checkDeadline = () => {
    if (expired || Date.now() >= expiresAt) throw new StartupTimeoutError();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new StartupTimeoutError());
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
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

/** A suspended WebView may retain an unusable IPC bridge. Reload at most once. */
export function claimStartupReload(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
) {
  const key = 'galactrix-startup-reload';
  try {
    if (storage.getItem(key)) return false;
    storage.setItem(key, '1');
    return true;
  } catch {
    return false;
  }
}
