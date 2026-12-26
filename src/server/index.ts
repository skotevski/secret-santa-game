import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startGameServer } from './app';
import { localCertificate } from './cert';
import { resolveHostKey } from './journal';
import { listLanAddresses, pickLanAddress } from './lan';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const port = Number(arg('port') ?? process.env.PORT ?? 3000);
const lanAddress = arg('address') ?? process.env.HOST_ADDRESS ?? pickLanAddress();
const greybox = process.argv.includes('--greybox');
// Separate saves, so starting one game never replaces the room saved by the other.
const dataDir = path.resolve(arg('data-dir') ?? process.env.DATA_DIR ?? (greybox ? '.data-greybox' : '.data'));
const fresh = process.argv.includes('--fresh') || process.env.FRESH === '1';
// A fixed key survives a restart; otherwise keep one on disk so the saved host link keeps working.
const hostKey = resolveHostKey(dataDir, process.env.HOST_KEY, () => randomBytes(12).toString('base64url'));
const seed = process.env.GAME_SEED ? Number(process.env.GAME_SEED) : undefined;
const dev = process.argv.includes('--dev');
const tls = process.argv.includes('--https') ? localCertificate(dataDir, lanAddress) : undefined;
const debug = process.argv.includes('--debug') || process.env.DEBUG_MODE === '1';
const here = path.dirname(fileURLToPath(import.meta.url));

const server = await startGameServer({
  port,
  lanAddress,
  hostKey,
  seed,
  roomCode: process.env.ROOM_CODE,
  dev,
  staticDir: path.resolve(here, 'public'),
  enableTestApi: process.env.ENABLE_TEST_API === '1',
  debug,
  dataDir,
  fresh,
  greybox,
  tls,
});

const others = listLanAddresses();
console.log(`
  ${greybox ? 'Party Board greybox' : 'Team Board Game'} is running.${debug ? '  [DEBUG MODE: relaxed lobby rules, host test tools]' : ''}

  Shared screen (open on this laptop):  ${tls ? 'https' : 'http'}://localhost:${server.port}/${greybox ? 'tv' : 'host'}?key=${hostKey}
  Phones join at:                       ${server.rooms.hostJoinUrl}

  Phones must be on the same Wi-Fi. Detected addresses: ${others.join(', ') || 'none'}
  Wrong address? Restart with:  npm ${greybox ? 'run greybox' : 'start'} -- --address <ip>
${tls ? '\n  Test mode with a self-signed certificate: every browser will warn before it opens the page.\n' : ''}`);
