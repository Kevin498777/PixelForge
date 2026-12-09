import type { Project, TagDirection } from './model';

export interface PlayRange {
  from: number;
  to: number;
  direction: TagDirection;
}

/** The whole animation as a range. */
export function fullRange(project: Project, direction: TagDirection = 'forward'): PlayRange {
  return { from: 0, to: Math.max(0, project.frames.length - 1), direction };
}

/**
 * Frame indices of one pass through the range. Ping-pong goes there and back
 * without repeating the ends, so looping it gives 0 1 2 3 2 1 0 1 2…
 */
export function playSequence(range: PlayRange): number[] {
  const forward: number[] = [];
  for (let i = range.from; i <= range.to; i++) forward.push(i);
  if (range.direction === 'forward' || forward.length < 3) return forward;
  return [...forward, ...forward.slice(1, -1).reverse()];
}

/**
 * Next step of playback. Returns the position in `sequence`, or null when a
 * non-looping animation has finished.
 */
export function nextPosition(position: number, sequenceLength: number, loop: boolean): number | null {
  const next = position + 1;
  if (next < sequenceLength) return next;
  return loop ? 0 : null;
}
