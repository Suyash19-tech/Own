/** Local calendar day as YYYY-MM-DD (never via UTC, so late-night notes land on the right day). */
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number): string {
  const d = fromKey(key);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((fromKey(to).getTime() - fromKey(from).getTime()) / 86_400_000);
}

export const shortDate = (key: string) => fromKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const longDate = (key: string) => fromKey(key).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

export function countdown(today: string, end: string): string {
  const n = daysBetween(today, end);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
}
