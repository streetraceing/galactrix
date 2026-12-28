const clocks = {
  ru: new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }),
  en: new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h12',
  }),
};
const dateOptions = { day: 'numeric', month: 'long', year: 'numeric' } as const;
const calendars = {
  ru: new Intl.DateTimeFormat('ru-RU', dateOptions),
  en: new Intl.DateTimeFormat('en-US', dateOptions),
};

export function formatMessageTime(
  timestampSeconds: number,
  interfaceLanguage: string,
) {
  if (!Number.isFinite(timestampSeconds)) return '';
  const locale = interfaceLanguage.toLowerCase().startsWith('ru') ? 'ru' : 'en';
  return clocks[locale].format(timestampSeconds * 1_000);
}

export function messageDateKey(timestampSeconds: number) {
  const date = new Date(timestampSeconds * 1_000);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function formatMessageDate(
  timestampSeconds: number,
  interfaceLanguage: string,
) {
  if (!Number.isFinite(timestampSeconds)) return '';
  const locale = interfaceLanguage.toLowerCase().startsWith('ru') ? 'ru' : 'en';
  return calendars[locale].format(timestampSeconds * 1_000);
}
