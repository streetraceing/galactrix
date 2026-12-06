import { Label, ListBox, Select, TextArea } from '@heroui/react';
import type { Key } from 'react';
import type { CharacterData, GalaxyItem } from '../../../../types';
import { stylePresets } from '../../model';
import { DefinitionSectionsEditor } from './DefinitionSectionsEditor';
import { EditorSection } from './EditorSection';
import { useTranslation } from 'react-i18next';

import { GalaxyStylesField } from '../../../chats/components/GalaxyStylesField';
import { orderedStyleIds } from '../../../chats/chatConfig';

export function CharacterEditor({
  data,
  styles,
  promptSets,
  onChange,
}: {
  data: CharacterData;
  styles: GalaxyItem[];
  promptSets: GalaxyItem[];
  onChange: (data: CharacterData) => void;
}) {
  const { t } = useTranslation('galaxies');
  const patch = <K extends keyof CharacterData>(
    key: K,
    value: CharacterData[K],
  ) => onChange({ ...data, [key]: value });

  return (
    <div className="min-w-0 space-y-4">
      <EditorSection
        title={t('characterEditor.messagingStyle')}
        description={t('characterEditor.aBuiltInStyleOrACustomPresetFromThe')}
      >
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label>{t('characterEditor.preset')}</Label>
            <Select
              fullWidth
              variant="secondary"
              value={data.stylePreset}
              onChange={(key: Key | Key[] | null) => {
                if (key == null || Array.isArray(key)) return;
                const stylePreset = String(key) as CharacterData['stylePreset'];
                onChange({
                  ...data,
                  stylePreset,
                });
              }}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {stylePresets
                    .filter((preset) => preset.id !== 'custom')
                    .map((preset) => (
                      <ListBox.Item
                        key={preset.id}
                        id={preset.id}
                        textValue={t(preset.labelKey)}
                      >
                        <span className="min-w-0 flex-1">
                          <strong className="block text-sm font-medium">
                            {t(preset.labelKey)}
                          </strong>
                          <span className="mt-0.5 block text-xs leading-4 text-muted">
                            {t(preset.descriptionKey)}
                          </span>
                        </span>
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>

          <div className="flex min-w-0 max-w-full flex-col gap-2 rounded-xl border border-separator bg-surface-secondary/40 p-3">
            <p className="wrap-anywhere text-xs leading-5 text-muted">
              {t('characterEditor.savedStyleDescription')}
            </p>
            <GalaxyStylesField
              label={t('characterEditor.savedStyle')}
              placeholder={t('characterEditor.noStyleSelected')}
              items={styles}
              value={orderedStyleIds(data.styleItemId, data.additionalStyleIds)}
              onChange={(ids) =>
                onChange({
                  ...data,
                  styleItemId: ids[0],
                  additionalStyleIds: ids.slice(1),
                  stylePreset:
                    ids.length === 0 && data.stylePreset === 'custom'
                      ? 'neutral'
                      : data.stylePreset,
                })
              }
            />
            {styles.length === 0 ? (
              <p className="text-xs leading-5 text-muted">
                {t('characterEditor.firstCreateAStyleObjectInTheLibrary')}
              </p>
            ) : null}
          </div>
        </div>
      </EditorSection>

      <EditorSection
        title={t('characterEditor.greetingMessage')}
        description={t('characterEditor.greetingMessageDescription')}
      >
        <TextArea
          fullWidth
          variant="secondary"
          rows={3}
          maxLength={12_000}
          value={data.greetingMessage ?? ''}
          placeholder={t('characterEditor.greetingMessagePlaceholder')}
          onChange={(event) => patch('greetingMessage', event.target.value)}
        />
      </EditorSection>

      <EditorSection
        title={t('characterEditor.promptSets')}
        description={t(
          'characterEditor.reusableRulesAreConnectedToEveryChatWithThisCharacter',
        )}
      >
        <Select
          fullWidth
          variant="secondary"
          selectionMode="multiple"
          value={data.promptSetIds}
          placeholder={t('characterEditor.noPromptSetsSelected')}
          onChange={(keys: Key | Key[] | null) =>
            patch(
              'promptSetIds',
              Array.isArray(keys)
                ? keys.map(String)
                : keys == null
                  ? []
                  : [String(keys)],
            )
          }
        >
          <Label>{t('characterEditor.connectedSets')}</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox selectionMode="multiple">
              {promptSets.map((set) => (
                <ListBox.Item key={set.id} id={set.id} textValue={set.name}>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">
                      {set.name}
                    </strong>
                    {set.description ? (
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {set.description}
                      </span>
                    ) : null}
                  </span>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        {promptSets.length === 0 ? (
          <p className="mt-2 text-xs leading-5 text-muted">
            {t('characterEditor.createASetInPromptSetsToConnectItHere')}
          </p>
        ) : null}
      </EditorSection>

      <DefinitionSectionsEditor
        title={t('characterEditor.characterDefinition')}
        description={t(
          'characterEditor.sectionsAreCombinedInOrderIntoASingleDefinitionOf',
        )}
        sections={data.definitionSections}
        onChange={(definitionSections) =>
          patch('definitionSections', definitionSections)
        }
      />
    </div>
  );
}
