import type { AppSettings } from '../types';

type Outcome =
  | { ok: true; settings: AppSettings }
  | { ok: false; settings: AppSettings; error: unknown };

// The backend writes a full settings snapshot. Queue writes in gesture order
// while allowing the UI to preview the next choice immediately.
export function createSettingsWriter(
  persist: (settings: AppSettings) => Promise<AppSettings>,
) {
  let tail: Promise<Outcome> | undefined;
  return async (settings: AppSettings, previous: AppSettings) => {
    const last = tail;
    async function write(): Promise<Outcome> {
      const committed = last ? (await last).settings : previous;
      try {
        return { ok: true, settings: await persist(settings) };
      } catch (error) {
        return { ok: false, settings: committed, error };
      }
    }
    const task = write();
    tail = task;
    const outcome = await task;
    if (tail === task) tail = undefined;
    return outcome;
  };
}
