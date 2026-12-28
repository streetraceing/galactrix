import type { GalaxyItem, GalaxyKind } from '../../types';

export type LibraryOrder = 'recent' | 'name' | 'oldest';

export function groupLibrary(items: readonly GalaxyItem[]) {
  const groups: Record<GalaxyKind, GalaxyItem[]> = {
    persona: [],
    character: [],
    universe: [],
    worldbook: [],
    style: [],
    'prompt-set': [],
  };
  for (const item of items) {
    if (Object.prototype.hasOwnProperty.call(groups, item.kind))
      groups[item.kind].push(item);
  }
  return groups;
}

export function filterLibrary(
  items: readonly GalaxyItem[],
  query: string,
  order: LibraryOrder,
  language: string,
) {
  const normalized = query.trim().toLowerCase().replace(/ё/g, 'е');
  const matched = normalized
    ? items.filter((item) =>
        (item.name + ' ' + item.description)
          .toLowerCase()
          .replace(/ё/g, 'е')
          .includes(normalized),
      )
    : items;
  const groups = groupLibrary(matched);
  const collator =
    order === 'name'
      ? new Intl.Collator(language, { numeric: true, sensitivity: 'base' })
      : null;
  for (const group of Object.values(groups)) {
    group.sort((a, b) =>
      collator
        ? collator.compare(a.name, b.name)
        : order === 'recent'
          ? b.updatedAt - a.updatedAt
          : a.updatedAt - b.updatedAt,
    );
  }
  return groups;
}
