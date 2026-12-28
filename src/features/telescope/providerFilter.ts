import type { Provider, ProviderStatus } from '../../types';

export type ProviderFilter = 'all' | ProviderStatus;
export function filterProviders(
  providers: Provider[],
  query: string,
  status: ProviderFilter,
) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length && status === 'all') return providers;
  return providers.filter((provider) => {
    if (status !== 'all' && provider.status !== status) return false;
    if (!tokens.length) return true;
    const fields = [
      provider.name,
      provider.kind,
      provider.model,
      provider.embeddingModel,
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => fields.includes(token));
  });
}
