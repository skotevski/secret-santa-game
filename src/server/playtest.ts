import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE_VERSION } from '../../.generated/code-version';
import { SERVER_GAMES } from '../../.generated/server-games';
import { portTaken, startGameServer } from './app';
import { resolveHostKey } from './journal';
import { pickLanAddress } from './lan';

/**
 * The server for trying one minigame or a whole match with computer players. Only `scripts/game-play.ts` and
 * `scripts/board-play.ts` start it, and it is a program of its own so that the
 * ordinary server has no way to force a game or a seat. It gets everything through its environment: the bot key would show
 * in the list of running programs otherwise.
 */
const need = (name: string): string => {
  const value = process.env[name];
  if (!value || !process.send) {
    console.error('Start this with:  npm run game:play -- <id>  or  npm run board:play');
    process.exit(1);
  }
  return value;
};
const setup = JSON.parse(need('PLAYTEST'));
const botKey = need('PLAYTEST_BOT_KEY');
const dataDir = need('PLAYTEST_DIR');
const port = Number(need('PLAYTEST_PORT'));

// It never outlives the program that started it.
process.on('disconnect', () => process.exit(0));

const hostKey = resolveHostKey(dataDir, process.env.HOST_KEY, () => randomBytes(12).toString('base64url'));
const server = await startGameServer({
  port,
  lanAddress: process.env.PLAYTEST_ADDRESS || pickLanAddress(),
  hostKey,
  seed: process.env.GAME_SEED ? Number(process.env.GAME_SEED) : undefined,
  staticDir: path.join(path.dirname(fileURLToPath(import.meta.url)), 'public'),
  dataDir,
  fresh: process.env.FRESH === '1',
  greybox: true,
  playtest: { setup, botKey },
  minigames: SERVER_GAMES,
  codeVersion: CODE_VERSION,
}).catch(portTaken(port));

// Somebody had already joined, so this is an earlier game that goes on.
const resumed = server.rooms.engine.publicState().players.length > 0;
process.send!({ resumed, tv: `http://localhost:${server.port}/tv?key=${hostKey}`, join: server.rooms.hostJoinUrl });
