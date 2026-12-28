import { useSyncExternalStore } from 'react';
import { formatRelativeTime } from './index';

const UPDATE_INTERVAL_MS = 15_000;
const listeners = new Set<() => void>();
let intervalId: number | null = null;

function emitClockChange() {
  for (const listener of listeners) listener();
}

function syncVisibility() {
  if (document.hidden) {
    if (intervalId !== null) window.clearInterval(intervalId);
    intervalId = null;
    return;
  }
  intervalId ??= window.setInterval(emitClockChange, UPDATE_INTERVAL_MS);
  emitClockChange();
}

function startClock() {
  if (listeners.size !== 1 || typeof window === 'undefined') return;
  document.addEventListener('visibilitychange', syncVisibility);
  syncVisibility();
}

function stopClock() {
  if (typeof window === 'undefined') return;
  if (intervalId !== null) window.clearInterval(intervalId);
  intervalId = null;
  document.removeEventListener('visibilitychange', syncVisibility);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  startClock();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopClock();
  };
}

function getClockSnapshot() {
  return Math.floor(Date.now() / UPDATE_INTERVAL_MS);
}

export function useRelativeTime(timestampSeconds: number) {
  const readLabel = () =>
    formatRelativeTime(
      timestampSeconds,
      Math.floor((getClockSnapshot() * UPDATE_INTERVAL_MS) / 1_000),
    );
  return useSyncExternalStore(subscribe, readLabel, readLabel);
}
