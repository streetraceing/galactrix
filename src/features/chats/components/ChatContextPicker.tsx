import { Button, Chip, Label, ListBox, Select, Surface } from '@heroui/react';
import { useEffect, useState, type Key } from 'react';
import { Icon } from '../../../components/Icon';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import type { ChatConfigInput, GalaxyItem } from '../../../types';
import { GalaxySelectField } from './GalaxySelectField';
import { GalaxyStylesField } from './GalaxyStylesField';
import { orderedStyleIds } from '../chatConfig';
import { useTranslation } from 'react-i18next';

function ofKind(items: GalaxyItem[], kind: GalaxyItem['kind']) {
  return items.filter((item) => item.kind === kind);
}

export function ChatContextPicker({
  galaxyItems,
  value,
  onChange,
  isOpen = true,
}: {
  galaxyItems: GalaxyItem[];
  value: ChatConfigInput;
  onChange: (value: ChatConfigInput) => void;
  isOpen?: boolean;
}) {
  const { t } = useTranslation('chats');
  const isCompactLayout = useMediaQuery('(max-width: 820px)');
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (isOpen && isCompactLayout) setExpanded(true);
  }, [isCompactLayout, isOpen]);
  const personas = ofKind(galaxyItems, 'persona');
  const characters = ofKind(galaxyItems, 'character');
  const styles = ofKind(galaxyItems, 'style');
  const universes = ofKind(galaxyItems, 'universe');
  const worldbooks = ofKind(galaxyItems, 'worldbook');
  const selectedWorldbooks = worldbooks.filter((item) =>
    value.worldbookIds.includes(item.id),
  );
  const selectedCount =
    Number(Boolean(value.personaId)) +
    Number(Boolean(value.characterId)) +
    orderedStyleIds(value.styleItemId, value.promptConfig.additionalStyleIds)
      .length +
    Number(Boolean(value.universeId)) +
    value.worldbookIds.length;
  const worldbookLabel =
    selectedWorldbooks.length === 0
      ? t('chatContextPicker.noWorldbooks')
      : selectedWorldbooks.length === 1
        ? selectedWorldbooks[0].name
        : `${selectedWorldbooks[0].name} +${selectedWorldbooks.length - 1}`;

  return (
    <Surface className="min-w-0 rounded-2xl border border-separator p-3 sm:p-5 bg-surface-secondary/50">
      <div
        className={`flex min-w-0 items-start justify-between gap-3 ${
          !isCompactLayout || expanded ? 'mb-3' : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
              <Icon name="galaxies" className="size-4" />
            </span>
            <h3 className="truncate text-sm font-semibold">
              {t('chatContextPicker.roleplayContext')}
            </h3>
          </div>
          {!isCompactLayout || expanded ? (
            <p className="mt-2 text-xs leading-5 text-muted">
              {t(
                'chatContextPicker.oneUserPersonaOneCharacterOneUniverseAndMultipleWorldbooks',
              )}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Chip size="sm" variant="soft" className="bg-transparent">
            {selectedCount}
          </Chip>
          {isCompactLayout ? (
            <Button
              size="sm"
              variant="ghost"
              onPress={() => setExpanded((current) => !current)}
            >
              {expanded
                ? t('chatContextPicker.collapse')
                : t('chatContextPicker.expand')}
            </Button>
          ) : null}
        </div>
      </div>

      {!isCompactLayout || expanded ? (
        <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
          <GalaxySelectField
            label={t('chatContextPicker.userPersona')}
            placeholder={t('chatContextPicker.noPersona')}
            items={personas}
            value={value.personaId}
            onChange={(personaId) => onChange({ ...value, personaId })}
          />
          <GalaxySelectField
            label={t('chatContextPicker.assistantCharacter')}
            placeholder={t('chatContextPicker.noCharacter')}
            items={characters}
            value={value.characterId}
            onChange={(characterId) => onChange({ ...value, characterId })}
          />
          <GalaxyStylesField
            label={t('chatContextPicker.responseStyle')}
            placeholder={t('chatContextPicker.useCharacterStyle')}
            items={styles}
            value={orderedStyleIds(
              value.styleItemId,
              value.promptConfig.additionalStyleIds,
            )}
            onChange={(ids) =>
              onChange({
                ...value,
                styleItemId: ids[0],
                promptConfig: {
                  ...value.promptConfig,
                  additionalStyleIds: ids.slice(1),
                },
              })
            }
          />
          <GalaxySelectField
            label={t('chatContextPicker.universe')}
            placeholder={t('chatContextPicker.noUniverse')}
            items={universes}
            value={value.universeId}
            onChange={(universeId) => onChange({ ...value, universeId })}
          />
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label>{t('chatContextPicker.worldbooks')}</Label>
            <Select
              fullWidth
              variant="secondary"
              selectionMode="multiple"
              value={value.worldbookIds}
              placeholder={t('chatContextPicker.selectWorldbooks')}
              onChange={(keys: Key | Key[] | null) =>
                onChange({
                  ...value,
                  worldbookIds: Array.isArray(keys)
                    ? keys.map(String)
                    : keys == null
                      ? []
                      : [String(keys)],
                })
              }
            >
              <Select.Trigger className="min-w-0">
                <Select.Value className="min-w-0 flex-1 min-h-6 items-center flex">
                  <span className="block min-w-0 truncate">
                    {worldbookLabel}
                  </span>
                </Select.Value>
                <Select.Indicator className="shrink-0" />
              </Select.Trigger>
              <Select.Popover>
                <ListBox selectionMode="multiple">
                  {worldbooks.map((item) => (
                    <ListBox.Item
                      key={item.id}
                      id={item.id}
                      textValue={item.name}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {item.name}
                      </span>
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>
        </div>
      ) : null}

      {galaxyItems.length === 0 && (!isCompactLayout || expanded) ? (
        <div className="mt-3 flex items-start gap-2 border-t border-separator pt-3 sm:mt-4 sm:pt-4 text-xs leading-5 text-muted">
          <Icon name="info" className="mt-0.5 size-4 shrink-0 text-accent" />
          {t(
            'chatContextPicker.createPersonasCharactersAndLoreInGalaxiesToConnectThem',
          )}
        </div>
      ) : null}
    </Surface>
  );
}
