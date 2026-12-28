export const sceneParts = ['place', 'event', 'turn'] as const;
export type ScenePart = (typeof sceneParts)[number];
export type Scene = Record<ScenePart, number>;
export const sceneOptions = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export function drawScene(
  previous?: Scene,
  held: readonly ScenePart[] = [],
  random = Math.random,
): Scene {
  function draw(part: ScenePart) {
    if (!previous) return Math.floor(random() * sceneOptions.length);
    if (held.includes(part)) return previous[part];
    // Skip the current choice without rerolling or biasing its neighbours.
    const index = Math.floor(random() * (sceneOptions.length - 1));
    return index >= previous[part] ? index + 1 : index;
  }
  return { place: draw('place'), event: draw('event'), turn: draw('turn') };
}

export const diceSizes = [4, 6, 8, 10, 12, 20, 100] as const;
export type Die = (typeof diceSizes)[number];

export function rollDice(
  sides: Die,
  count: number,
  modifier: number,
  random = Math.random,
) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 10 ||
    !Number.isInteger(modifier) ||
    Math.abs(modifier) > 20
  ) {
    throw new RangeError('Invalid dice parameters');
  }
  const throws = Array.from(
    { length: count },
    () => 1 + Math.floor(random() * sides),
  );
  const total = throws.reduce((sum, value) => sum + value, modifier);
  const bonus = modifier
    ? (modifier > 0 ? ' + ' : ' - ') + Math.abs(modifier)
    : '';
  const expression = count + 'd' + sides + bonus;
  return {
    throws,
    total,
    expression,
    text: expression + ' = ' + total + ' [' + throws.join(', ') + ']',
  };
}
