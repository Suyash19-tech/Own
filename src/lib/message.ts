import { shortDate } from './dates.ts';
import type { Kept, Note, Pledge, Report, Todo } from './store.ts';
import type { Bucket } from './sort.ts';

export const SECTIONS: { id: Bucket; title: string; empty: string }[] = [
  { id: 'well', title: 'Went well', empty: 'Your wins land here.' },
  { id: 'wrong', title: 'Went wrong', empty: 'What slipped lands here.' },
  { id: 'improve', title: 'To improve', empty: 'What you’ll change lands here.' },
];

export const KEPT: Record<Kept, string> = { yes: 'Kept it', partly: 'Partly', no: 'Not this time' };

/** Whether a report brought someone closer to their ambition. */
export const CLOSER: Record<Kept, string> = { yes: 'Closer', partly: 'A little closer', no: 'Not closer' };

export function asMessage(r: Report, notes: Note[], done: Todo[], answered?: Pledge, next?: Pledge, solved: { title: string }[] = []): string {
  const block = (title: string, lines: string[]) => (lines.length ? `*${title}*\n${lines.map((t) => `• ${t}`).join('\n')}` : '');
  return [
    `*My report, ${shortDate(r.day)}*`,
    answered?.answer && `*I promised: ${answered.text}*\n${[KEPT[answered.answer.kept], answered.answer.why].filter(Boolean).join('. ')}`,
    ...SECTIONS.map((s) => block(s.title, notes.filter((n) => n.bucket === s.id).map((n) => n.text))),
    block('Said it, did it', done.map((t) => t.text)),
    block(`LeetCode: ${solved.length} solved`, solved.map((x) => x.title)),
    next && `*My promise for next time*\n${next.text}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
