import type { GameCard } from '../../minigame-kit/contract';

export default {
  id: 'parcel-recall',
  kit: 1,
  rules: 1,
  status: 'draft',
  title: 'Parcel Recall',
  skill: 'Memory',
  formats: ['individual'],
  controls: ['touch'],
  // Five seconds to watch and fifteen to answer. See shared.ts.
  seconds: 20,
  restart: 'fresh',
  howTo: ['Five parcels appear on the TV, one after another. Remember their order.', 'Then enter the order on your phone and send it. You can send once.', 'Each parcel in the right place is a point. The most points win.'],
} satisfies GameCard;
