import type { GameCard } from '../contract';

export default {
  id: 'starter',
  kit: 1,
  rules: 1,
  status: 'draft',
  title: 'Starter Game',
  skill: 'Luck',
  formats: ['individual', 'onePerTeam'],
  controls: ['touch'],
  seconds: 20,
  restart: 'fresh',
  howTo: ['Pick one of three doors.', 'Find the prize to win.'],
} satisfies GameCard;
