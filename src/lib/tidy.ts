import { useSyncExternalStore } from 'react';
import type { Bucket } from './sort.ts';
import { useAccount } from './session.ts';
import { doneShown, notesOf, useStore, type Merge, type Report, type State } from './store.ts';

/** One line of a report, as it is offered for tidying. */
export interface Line {
  id: string;
  text: string;
  bucket: Bucket;
  /** a ticked to-do, not a note */
  done?: boolean;
}
export const linesOf = (s: State, reportId: string): Line[] => [
  ...notesOf(s, reportId).map(({ id, text, bucket }) => ({ id, text, bucket })),
  ...doneShown(s, reportId).map(({ id, text }) => ({ id, text, bucket: 'well' as const, done: true })),
];

/** A suggestion: these lines, read as one. */
export interface Offer {
  from: Line[];
  text: string;
}
export const merge = ({ from, text }: Offer): Merge => ({
  notes: from.filter((l) => !l.done).map((l) => l.id),
  todos: from.filter((l) => l.done).map((l) => l.id),
  bucket: from[0].bucket,
  text,
});

/*
 * Lines that were looked at already are not offered again until something changes, which also spares the free limit.
 * Only their ids are kept, in this browser.
 */
const SEEN = 'own_tidied';
const sign = (ids: string[]) => [...ids].sort().join();
const listeners = new Set<() => void>();
let seen = globalThis.localStorage?.getItem(SEEN) ?? '';
export function markTidied(ids: string[]) {
  seen = sign(ids);
  localStorage.setItem(SEEN, seen);
  listeners.forEach((l) => l());
}

/** Worth asking only when some part holds two lines or more, and they are not the ones looked at last. */
export function useCanTidy(report: Report): boolean {
  const s = useStore();
  const last = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => seen,
  );
  const signedIn = !!useAccount();
  if (!signedIn || s.sample || s.noTidy) return false;
  const lines = linesOf(s, report.id);
  const many = (['well', 'wrong', 'improve'] as const).some((b) => lines.filter((l) => l.bucket === b).length > 1);
  return many && sign(lines.map((l) => l.id)) !== last;
}
