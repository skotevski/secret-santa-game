import { writeGameLists } from './games';

// npm run game:list
const args = process.argv.slice(2);
if (args.length) {
  console.error(`npm run game:list takes no options yet${args.includes('--seed') ? '. Choosing games with --seed comes with the round engine (PR 2A)' : ''}.`);
  process.exit(1);
}
try {
  const games = writeGameLists();
  if (!games.length) console.log('No minigames yet. Start one with:  npm run game:new -- parcel-recall "Parcel Recall"');
  for (const { card, fingerprint } of games) console.log([card.id, card.status, `rules ${card.rules}`, fingerprint, card.formats.join('+'), card.players ? `${card.players.join('-')} players` : 'any size', card.title].join('  '));
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
