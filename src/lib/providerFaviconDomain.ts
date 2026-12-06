import type { ProviderKind } from '../types';

const websites: Partial<Record<ProviderKind, string>> = {
  mistral: 'https://mistral.ai',
  cerebras: 'https://cerebras.ai',
  'nvidia-nim': 'https://nvidia.com',
  'google-gemini': 'https://google.com',
  groq: 'https://groq.com',
  openrouter: 'https://openrouter.ai',
  huggingface: 'https://huggingface.co',
  'ollama-cloud': 'https://ollama.com',
  'cloudflare-workers-ai': 'https://cloudflare.com',
};

// Common multi-label country suffixes. Local hosts and IPs retain bundled icons.
const countrySecondLevels = new Set([
  'ac',
  'co',
  'com',
  'edu',
  'gov',
  'net',
  'org',
  'mil',
  'ne',
  'or',
  'go',
]);
const hostedSuffixes = new Set([
  'github.io',
  'pages.dev',
  'vercel.app',
  'netlify.app',
  'workers.dev',
  'azurewebsites.net',
  'onrender.com',
  'herokuapp.com',
]);

export function providerFaviconDomain(
  kind: ProviderKind,
  baseUrl?: string,
): string | undefined {
  const source = baseUrl?.trim() || websites[kind];
  if (!source) return undefined;
  try {
    const url = new URL(source.includes('://') ? source : `https://${source}`);
    if (!['https:', 'http:'].includes(url.protocol)) return undefined;
    if (url.username || url.password) return undefined;
    const labels = url.hostname.toLowerCase().replace(/\.$/, '').split('.');
    if (
      labels.length < 2 ||
      labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
    )
      return undefined;
    const tld = labels[labels.length - 1];
    if (
      !/^[a-z]{2,}$/.test(tld) ||
      [
        'local',
        'localhost',
        'internal',
        'lan',
        'test',
        'invalid',
        'example',
        'onion',
      ].includes(tld)
    )
      return undefined;
    const suffix = labels.slice(-2).join('.');
    const length =
      hostedSuffixes.has(suffix) ||
      (tld.length === 2 && countrySecondLevels.has(labels[labels.length - 2]))
        ? 3
        : 2;
    if (labels.length < length) return undefined;
    // The Gemini API domain belongs to a different Google web property.
    if (kind === 'google-gemini' && suffix === 'googleapis.com')
      return 'google.com';
    return labels.slice(-length).join('.');
  } catch {
    return undefined;
  }
}
