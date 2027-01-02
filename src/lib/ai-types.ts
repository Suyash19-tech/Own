import type { Bucket } from './sort.ts';

/** What passes between the app, api/ai.ts and the agents (agents/graph.py). */
export interface Sorted {
  text: string;
  bucket: Bucket;
}
/** Notes that can be read as one: their places in the list that was sent, counted from 1, and the words for it. */
export interface Tidier {
  numbers: number[];
  text: string;
}
/** Ways around an obstacle, and the earlier reports the same one shows up in. */
export interface Ideas {
  seen: string[];
  ways: { hands: string; when: string; then: string }[];
}
/** What the analyser finds in someone's reports. */
export interface Analysis {
  headline: string;
  /** things that come back or change, with the reports they show up in */
  patterns: { text: string; days: string[] }[];
  /** how this stretch relates to the ambition; empty without one */
  ambition: string;
  /** what, by their own words, is behind it; empty when they have not said */
  cause: string;
  /** the one thing it would need to know */
  question: string;
}
/** A page the researcher found. */
export interface Link {
  title: string;
  url: string;
  site: string;
}
/** One thing the recommender suggests. */
export interface Step {
  do: string;
  why: string;
  /** a page to start from. Only ever one that a web search really returned */
  link?: Link;
}
/** What the reviewer makes of one step. */
export interface Check {
  keep: boolean;
  problem: string;
}
/** What the three of them hand over together. */
export interface Advice extends Analysis {
  steps: Step[];
  /** what the reviewer threw out, and why */
  dropped: (Step & { problem: string })[];
  reviewed: boolean;
  /** how many things the analyser said that were not in the reports. They are taken out */
  corrected?: number;
  /** what was looked up on the web, and what was found. Missing in advice from before there was a researcher */
  topic?: string;
  sources?: (Link & { what: string })[];
  /** what became of each earlier suggestion the agents remembered. Missing in advice from before they had a memory */
  before?: ('done' | 'on their list' | 'just suggested' | 'not taken up')[];
}
