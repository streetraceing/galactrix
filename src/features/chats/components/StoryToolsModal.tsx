import { Button } from '@heroui/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../../components/Icon';
import { OrbitArt } from '../../../components/ui/OrbitArt';
import { TooltipIconButton } from '../../../components/ui/TooltipIconButton';
import { UiModal } from '../../../components/ui/UiModal';
import {
  diceSizes,
  drawScene,
  rollDice,
  sceneOptions,
  sceneParts,
  type Die,
  type ScenePart,
} from '../storyTools';

type Props = { onInsert: (text: string) => void; onClose: () => void };

export function SceneModal({ onInsert, onClose }: Props) {
  const { t } = useTranslation('chats');
  const [scene, setScene] = useState(() => drawScene());
  const [held, setHeld] = useState<ScenePart[]>([]);
  function line(part: ScenePart) {
    return t(`scene.${part}.${sceneOptions[scene[part]]}` as const);
  }
  return (
    <UiModal
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t('tools.scene')}
      description={t('scene.hint')}
      footer={
        <>
          <Button
            variant="secondary"
            isDisabled={held.length === sceneParts.length}
            onPress={() => setScene(drawScene(scene, held))}
          >
            <Icon name="refresh" className="size-4" />
            {t('scene.shuffle')}
          </Button>
          <Button onPress={() => onInsert(sceneParts.map(line).join(' '))}>
            <Icon name="insert" className="size-4" />
            {t('tools.insert')}
          </Button>
        </>
      }
    >
      <OrbitArt className="mx-auto w-52 max-w-full text-accent" />
      <div aria-live="polite" className="divide-y divide-separator">
        {sceneParts.map((part) => {
          const pinned = held.includes(part);
          const label = t(`scene.${part}` as const);
          return (
            <section key={part} className="flex items-start gap-2 py-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-xs font-medium text-muted">{label}</h3>
                <p className="selectable mt-1 wrap-anywhere text-base leading-6">
                  {line(part)}
                </p>
              </div>
              <TooltipIconButton
                label={t('scene.hold', { part: label })}
                aria-pressed={pinned}
                variant={pinned ? 'secondary' : 'ghost'}
                className="size-11 min-w-11"
                onPress={() =>
                  setHeld(
                    pinned ? held.filter((id) => id !== part) : [...held, part],
                  )
                }
              >
                <Icon name="pin" className="size-4" />
              </TooltipIconButton>
            </section>
          );
        })}
      </div>
    </UiModal>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation('chats');
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-1">
        <Button
          isIconOnly
          className="size-11 min-w-11"
          variant="tertiary"
          aria-label={t('tools.less', { label })}
          isDisabled={value <= min}
          onPress={() => onChange(value - 1)}
        >
          -
        </Button>
        <output className="min-w-10 text-center tabular-nums">{value}</output>
        <Button
          isIconOnly
          className="size-11 min-w-11"
          variant="tertiary"
          aria-label={t('tools.more', { label })}
          isDisabled={value >= max}
          onPress={() => onChange(value + 1)}
        >
          <Icon name="plus" className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export function DiceModal({ onInsert, onClose }: Props) {
  const { t } = useTranslation('chats');
  const [sides, setSides] = useState<Die>(20);
  const [count, setCount] = useState(1);
  const [bonus, setBonus] = useState(0);
  const [history, setHistory] = useState<ReturnType<typeof rollDice>[]>([]);
  const latest = history[0];
  return (
    <UiModal
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t('tools.dice')}
      description={t('dice.hint')}
      footer={
        <Button
          isDisabled={!latest}
          onPress={() => latest && onInsert(latest.text)}
        >
          <Icon name="insert" className="size-4" />
          {t('tools.insert')}
        </Button>
      }
    >
      <div className="space-y-4">
        <div
          role="group"
          aria-label={t('dice.sides')}
          className="dice-sizes grid grid-cols-4 gap-1"
        >
          {diceSizes.map((n) => (
            <Button
              key={n}
              variant={sides === n ? 'primary' : 'tertiary'}
              aria-pressed={sides === n}
              className="min-h-11 w-full min-w-0 rounded-xl px-1"
              onPress={() => setSides(n)}
            >
              d{n}
            </Button>
          ))}
        </div>
        <Stepper
          label={t('dice.count')}
          min={1}
          max={10}
          value={count}
          onChange={setCount}
        />
        <Stepper
          label={t('dice.modifier')}
          min={-20}
          max={20}
          value={bonus}
          onChange={setBonus}
        />
        <Button
          className="min-h-11 w-full"
          onPress={() =>
            setHistory([rollDice(sides, count, bonus), ...history.slice(0, 4)])
          }
        >
          <Icon name="regenerate" className="size-4" />
          {t('dice.roll')}
        </Button>
        <div
          role="log"
          aria-label={t('dice.history')}
          className="space-y-2 tabular-nums"
        >
          {history.map((roll, i) => (
            <div
              key={history.length - i}
              className={
                i
                  ? 'wrap-anywhere text-sm text-muted'
                  : 'flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent/10 p-4'
              }
            >
              {i ? (
                roll.text
              ) : (
                <>
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {roll.expression}
                    <span className="mt-1 block text-sm text-muted">
                      {roll.throws.join(' + ')}
                    </span>
                  </span>
                  <strong className="text-3xl">{roll.total}</strong>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </UiModal>
  );
}
