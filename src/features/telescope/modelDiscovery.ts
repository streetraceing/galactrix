import type { ProviderInput } from '../../types';
import { createEditorEpoch } from './editorEpoch';

export const MODEL_DISCOVERY_DELAY_MS = 650;

/** Only connection fields affect a model-list request, not the selected model or sampling. */
export function modelDiscoveryKey(form: ProviderInput, apiKey?: string) {
  const options = form.options;
  return JSON.stringify([
    form.id,
    form.kind,
    Boolean(form.name.trim()),
    form.baseUrl?.trim() || '',
    form.accountId?.trim() || '',
    apiKey,
    options?.modelsPath,
    options?.noAuth,
    options?.authHeader,
    options?.authPrefix,
    Object.entries(options?.headers ?? {}).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
  ]);
}

export function canDiscoverModels(
  form: ProviderInput,
  apiKey: string | undefined,
  catalog: {
    supportsAutomaticModels: boolean;
    requiresApiKey: boolean;
    requiresAccountId?: boolean;
  },
) {
  if (!catalog.supportsAutomaticModels || !form.name.trim()) return false;
  const baseUrl = form.baseUrl?.trim();
  if (baseUrl) {
    try {
      const url = new URL(baseUrl);
      if (!['http:', 'https:'].includes(url.protocol)) return false;
    } catch {
      return false;
    }
  } else if (form.kind === 'custom') return false;
  if (catalog.requiresAccountId && !baseUrl && !form.accountId?.trim())
    return false;
  if (catalog.requiresApiKey && !form.options?.noAuth) {
    // Undefined retains a saved secret; an explicit empty value clears it.
    if (apiKey === undefined ? !form.id : !apiKey.trim()) return false;
  }
  return true;
}

/** Coordinate manual and automatic loads without accepting stale IPC responses. */
export function createModelDiscoveryRequests() {
  const epoch = createEditorEpoch();
  type Ticket = ReturnType<typeof epoch.snapshot>;
  let inFlight: Ticket | null = null;
  let attempted: Ticket | null = null;
  return {
    begin: epoch.begin,
    invalidate: epoch.edit,
    start(automatic: boolean) {
      if (inFlight && epoch.isCurrent(inFlight)) return null;
      if (automatic && attempted && epoch.isCurrent(attempted)) return null;
      const ticket = epoch.snapshot();
      inFlight = attempted = ticket;
      return ticket;
    },
    isCurrent: epoch.isCurrent,
    finish(ticket: Ticket) {
      if (inFlight === ticket) inFlight = null;
      return epoch.isCurrent(ticket);
    },
  };
}
