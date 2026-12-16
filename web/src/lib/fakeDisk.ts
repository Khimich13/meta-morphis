// For tests only: a stand-in for the IndexedDB database of savedDisk.ts,
// which Node, where the tests run, doesn't have.

import type { Disk } from './savedDisk';

/**
 * A disk holding `start` to begin with, and the values it holds as they
 * change. `failAt` makes that save (1 the first) fail, as when the
 * device is full; 'all' makes every one fail.
 */
export function fakeDisk(
  start: Record<string, string> = {},
  failAt?: number | 'all',
): { disk: Disk; values: Map<string, string> } {
  const values = new Map(Object.entries(start));
  let saves = 0;
  const disk: Disk = {
    readAll: () => Promise.resolve(new Map(values)),
    write: (changes, replace) => {
      saves++;
      if (failAt === 'all' || saves === failAt) return Promise.resolve(false);
      if (replace) values.clear();
      for (const [key, value] of changes) {
        if (value === null) values.delete(key);
        else values.set(key, value);
      }
      return Promise.resolve(true);
    },
  };
  return { disk, values };
}
