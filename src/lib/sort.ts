export type Bucket = 'well' | 'wrong' | 'improve';

/**
 * Sorts free-form notes (English or Hinglish) into the three parts of a report.
 * Plain word rules. This is the one place a Groq call or an MCP client replaces later.
 */
const IMPROVE =
  /\b(need(s)? to|have to|must|should(?! have|n['’]?t have)|next week|next time|from now|going to|gonna|will|want to|improve|try to|plan to|instead of|better to|karna (h|hai|hoga|chahiye)|chahiye|chaiye|chiaye|karunga|karungi|karenge|sudhar\w*|agle hafte|agli baar|dhyan (dena|rakhna))\b/i;
const WRONG =
  /\b(not|never|no time|didn['’]?t|couldn['’]?t|wasn['’]?t|haven['’]?t|can['’]?t|cannot|should(n['’]?t)? have|miss(ed)?|skip(ped)?|fail(ed)?|late|stuck|wast(ed|ing)|procrastinat\w*|distract\w*|lost|broke|forgot|gave up|quit|tired|lazy|worse|bad(ly)?|wrong|problem|struggl\w*|only|nahi+|nhi+|nai|galat|bhool|chhoo?t gaya|reh gaya|atak\w*|bekaar|kharab)\b/i;
const WIN_ANYWAY = /\b(not bad|no problem|without (any )?(help|hints|looking)|didn['’]?t (miss|skip|quit|give up)|did not (miss|skip) (a|any|one)|never (missed|skipped)|not (a single|one) (miss|skip))\b/i;

export function bucketOf(text: string): Bucket {
  if (WIN_ANYWAY.test(text)) return 'well';
  if (IMPROVE.test(text)) return 'improve';
  if (WRONG.test(text)) return 'wrong';
  return 'well';
}

/** One thought per line: breaks on new lines, sentence ends and "but". */
export function splitNotes(raw: string): string[] {
  return raw
    .split(/\n+|(?<=[.!?।])\s+|,?\s+(?:but|lekin|magar)\s+/i)
    .map((s) => s.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').replace(/[\s,;.।]+$/, '').trim())
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1));
}

export const arrange = (raw: string) => splitNotes(raw).map((text) => ({ text, bucket: bucketOf(text) }));
