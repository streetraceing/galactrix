import { Label, ListBox, Select } from '@heroui/react';
import type { Key } from 'react';
import type { GalaxyItem } from '../../../types';

export function GalaxyStylesField({
  label,
  placeholder,
  items,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  items: GalaxyItem[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const selected = value.map(
    (id) => items.find((item) => item.id === id)?.name ?? id,
  );
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1.5">
      <Select
        fullWidth
        variant="secondary"
        selectionMode="multiple"
        value={value}
        placeholder={placeholder}
        onChange={(keys: Key | Key[] | null) => {
          const next = new Set(
            Array.isArray(keys)
              ? keys.map(String)
              : keys == null
                ? []
                : [String(keys)],
          );
          onChange([...value.filter((id) => next.delete(id)), ...next]);
        }}
      >
        <Label>{label}</Label>
        <Select.Trigger className="min-w-0 max-w-full overflow-hidden">
          <Select.Value className="flex min-w-0 flex-1 items-center overflow-hidden">
            <span className="block min-w-0 truncate">
              {selected.length ? selected.join(', ') : placeholder}
            </span>
          </Select.Value>
          <Select.Indicator className="shrink-0" />
        </Select.Trigger>
        <Select.Popover>
          <ListBox selectionMode="multiple">
            {items.map((item) => (
              <ListBox.Item key={item.id} id={item.id} textValue={item.name}>
                <span className="min-w-0 flex-1">
                  <strong className="block wrap-anywhere text-sm font-medium">
                    {item.name}
                  </strong>
                  {item.description ? (
                    <span className="block wrap-anywhere text-xs text-muted">
                      {item.description}
                    </span>
                  ) : null}
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}
