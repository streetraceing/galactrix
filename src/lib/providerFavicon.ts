import type { ProviderKind } from '../types';
import { fetchProviderFavicon } from './backend';
import { providerFaviconDomain } from './providerFaviconDomain';
import { readStorageItem, writeStorageItem } from './storage';

const STORAGE_KEY = 'galactrix:provider-favicons:v1';
const MAX_ENTRIES = 24;
const MAX_IMAGE_LENGTH = 90_000;
type Entry = { domain: string; image: string };
const listeners = new Set<() => void>();
const pending = new Map<string, Promise<void>>();
let cache: Entry[] | undefined;

function entries(): Entry[] {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(readStorageItem(STORAGE_KEY) ?? '[]');
    cache = Array.isArray(parsed)
      ? parsed
          .filter(
            (entry): entry is Entry =>
              typeof entry?.domain === 'string' &&
              typeof entry?.image === 'string' &&
              entry.image.length <= MAX_IMAGE_LENGTH &&
              /^data:image\/(?:png|jpeg|gif|webp|x-icon);base64,[A-Za-z0-9+/=]+$/.test(
                entry.image,
              ),
          )
          .slice(0, MAX_ENTRIES)
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function cachedProviderFavicon(domain?: string) {
  return domain
    ? entries().find((entry) => entry.domain === domain)?.image
    : undefined;
}

export function subscribeProviderFavicons(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Best effort only: saving provider credentials/configuration never waits for a website.
export function refreshProviderFavicon(kind: ProviderKind, baseUrl?: string) {
  const domain = providerFaviconDomain(kind, baseUrl);
  if (!domain) return Promise.resolve();
  const existing = pending.get(domain);
  if (existing) return existing;
  const request = fetchProviderFavicon(domain)
    .then((result) => {
      if (!result || !result.bytes.length || result.bytes.length > 64 * 1024)
        return;
      const image = `data:${result.mime};base64,${btoa(result.bytes.map((byte) => String.fromCharCode(byte)).join(''))}`;
      cache = [
        { domain, image },
        ...entries().filter((entry) => entry.domain !== domain),
      ].slice(0, MAX_ENTRIES);
      writeStorageItem(STORAGE_KEY, JSON.stringify(cache));
      listeners.forEach((listener) => listener());
    })
    .catch(() => {
      // A missing favicon is not a connection failure. Keep the last working icon.
    })
    .finally(() => {
      pending.delete(domain);
    });
  pending.set(domain, request);
  return request;
}
