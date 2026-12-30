import type { GameCard } from '../contract';

export default {
  id: 'starter',
  kit: 1,
  rules: 1,
  status: 'draft',
  title: 'Starter Game',
  skill: 'Memory',
  formats: ['individual', 'onePerTeam'],
  controls: ['touch'],
  seconds: 20,
  restart: 'fresh',
  howTo: ['Watch the TV. It shows the prize for a moment.', 'Then pick its door on your phone.'],
} satisfies GameCard;
