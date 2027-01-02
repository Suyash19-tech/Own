import type { Advice } from './ai-types.ts';

/** What the agents would say about the example reports in seed.ts, for someone who only looks around. */
export const SAMPLE_ADVICE: Advice = {
  headline: 'Practice held for a whole week when it came first in the morning, and fell off after Tuesday once it did not.',
  patterns: [
    { text: 'Evenings lost to the phone', days: ['Week 2', 'This week'] },
    { text: 'Workouts came back and stayed', days: ['Week 3', 'Week 4', 'Week 5'] },
  ],
  ambition: 'The first screens of your project are drawn. That is design work, not preparation for it.',
  cause: 'Reaching for the phone right after waking up',
  question: 'What was different about the mornings when you did practise?',
  steps: [
    { do: 'Redraw one screen of your project before breakfast tomorrow', why: 'You promised to practise before opening the phone.' },
    {
      do: 'Make one button in the Figma tutorial, start to finish',
      why: 'The first screens are drawn, and they need real parts.',
      link: { title: 'Figma for beginners', url: 'https://help.figma.com/hc/en-us/sections/30880632542743-Figma-Design-for-beginners', site: 'help.figma.com' },
    },
  ],
  dropped: [
    { do: 'Make a practice schedule for January', why: 'Practice fell off after Tuesday.', problem: 'This only plans the practice. It does not get any of it done.' },
  ],
  reviewed: true,
  corrected: 1,
  topic: 'Figma',
  sources: [
    { title: 'Figma for beginners', url: 'https://help.figma.com/hc/en-us/sections/30880632542743-Figma-Design-for-beginners', site: 'help.figma.com', what: 'Build a small design from an empty file, one part at a time' },
  ],
  before: ['done', 'done', 'not taken up'],
};
