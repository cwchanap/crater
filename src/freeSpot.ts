/** Finding a place on the screen for something that must not lie over the rest. */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** px by which a place worked out to be just clear of something may miss it. */
const ROUNDING = 0.01;

const overlap = (a: Box, b: Box, gap: number): boolean =>
  a.left < b.left + b.width + gap && b.left < a.left + a.width + gap && a.top < b.top + b.height + gap && b.top < a.top + a.height + gap;

/**
 * The place nearest to where `box` is that lies within `area` and is `gap` clear of all that is `taken`. The nearest is
 * always up against something, so only those places are tried. With no room at all it stays put, but within `area`.
 */
export function freeSpot(box: Box, taken: readonly Box[], area: Box, gap: number): Box {
  const { width, height } = box;
  const within = (at: number, from: number, room: number): number => Math.max(from, Math.min(from + room, at));
  const wanted = {
    left: within(box.left, area.left, area.width - width),
    top: within(box.top, area.top, area.height - height),
    width,
    height,
  };
  const lefts = [wanted.left, ...taken.flatMap((other) => [other.left - width - gap, other.left + other.width + gap])];
  const tops = [wanted.top, ...taken.flatMap((other) => [other.top - height - gap, other.top + other.height + gap])];
  const free = lefts
    .filter((left) => left >= area.left && left + width <= area.left + area.width)
    .flatMap((left) =>
      tops
        .filter((top) => top >= area.top && top + height <= area.top + area.height)
        .map((top) => ({ left, top, width, height, off: Math.hypot(left - wanted.left, top - wanted.top) })),
    )
    .sort((a, b) => a.off - b.off)
    .find((spot) => !taken.some((other) => overlap(spot, other, gap - ROUNDING)));
  return free ? { left: free.left, top: free.top, width, height } : wanted;
}
