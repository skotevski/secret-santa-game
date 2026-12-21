# Team Board Game (PoC)

A party board game hosted on a laptop. The laptop's browser is the shared screen (board, scores, host controls); any number of phones on the same Wi-Fi are controllers. Teams of up to two share coins and stars. Three rounds of board turns, each followed by a minigame.

## Run it on the laptop

Requires Node.js 22.12 or newer (Vitest 5 and Vite 8 do not support Node 20).

```sh
npm install
npm run build
npm start
```

`npm start` prints two links:

- **Shared screen**: `http://localhost:3000/host?key=…`. Open it on the laptop (ideally full-screen on a TV). The key is the host credential; the page stores it and removes it from the address bar, so refreshing keeps host control.
- **Phones join at**: `http://<laptop LAN IP>:3000/join/<ROOM>`. The shared screen shows this as a QR code.

Options (flags or environment variables):

| Option | Default | Purpose |
| --- | --- | --- |
| `--port` / `PORT` | 3000 | Port for the UI and the real-time connection |
| `--address` / `HOST_ADDRESS` | first private IPv4 found | Address put in the join link and QR code. Use this when the laptop has several network interfaces (VPN, Ethernet + Wi-Fi) and the printed address is wrong. |
| `HOST_KEY` | saved in the data dir | Fixed host credential. Leave unset and it's generated once and kept in the data dir, so the host link still works after a restart |
| `GAME_SEED` | none (random per room) | Fixed dice and targets for playtesting, and for reproducing a bug from its journal |
| `--data-dir` / `DATA_DIR` | `.data` | Where the room's journal and saved host key live |
| `--fresh` / `FRESH` | off | Ignore any saved room in the data dir and start clean |

Example: `npm start -- --address 192.168.1.42 --port 8080`.

Development with hot reload: `npm run dev` (same server, Vite serves the client).

### Debug mode (playtesting)

Start the server with `--debug` (or `DEBUG_MODE=1`) to test with fewer phones:

```sh
npm run build && npm run start:debug   # or: npm run dev:debug
```

The shared screen shows a **DEBUG** badge, and:

- A single player, a single team and disconnected players can start.
- **Add test player** adds a seat with no phone (Test 1, Test 2, …).
- During board turns, **Debug, play for them** lets the shared screen Roll / Buy star / Pass / End turn for the active player. Test players' minigame answers count as missing when you **Close submissions**.

Normal rules apply without the flag.

### Network checklist

- Phones must be on the same Wi-Fi as the laptop. Guest networks with "client isolation" block phone-to-laptop traffic.
- Allow Node.js through the laptop firewall the first time it asks (macOS: System Settings → Network → Firewall; Windows: allow on Private networks).
- If phones can't load the page, check the address: macOS `ipconfig getifaddr en0`, Windows `ipconfig`, Linux `hostname -I`, then restart with `--address`.

## How to play

1. Players scan the QR and enter a name. There's no player limit; a match needs at least 3.
2. Everyone starts without a team. N players make ceil(N / 2) teams of at most two. The host presses **Spin the wheel**: the wheel picks a random waiting player for Team 1, the next spin fills Team 2, and so on round-robin until every team has its second player. With an odd count, the last team has one player. **Skip the wheel (join order)** pairs players in joining order instead, **Reset teams** starts over, and each player's team can also be changed by hand. The host presses **Start match** once everyone has a team and is connected. The roster is then locked.
3. **Turn order roll-off**: every player taps **Roll** once to roll for turn order. A team's position is set by the higher of its players' rolls; the team with the highest roll goes first, and within a team the higher roller goes first, then their teammate. Ties between teams compare their second (lower) roll, then a coin flip; ties between teammates go straight to a coin flip, and the reveal screen explains any tie-break in words (e.g. "Red and Blue tied on 6; Red won the tiebreak"). The final order is shown for a few seconds (the host's **Start** button skips the wait) before round 1 begins. A disconnected player is rolled for automatically after the away-skip setting below; a connected player who doesn't roll is rolled for after the roll timer setting, if one is set.
4. Each round, every player takes one turn in that rolled order (fixed for the whole match): tap **Roll**, the server rolls a die and moves the piece around the 12-space loop.
   - Spaces 3, 6, 9: +3 team coins on landing.
   - Space 8: when passing or landing, the team may buy one star for 10 coins (**Buy**/**Pass**); movement then finishes.
   - Once the piece has moved, the player taps **End turn** to hand over to the next player.
5. After the last player ends their turn, the minigame instructions appear. The host starts it (the screen shows who is ready).
6. After round 3's minigame, teams are ranked by stars, then coins. Exact ties share a place.

All numbers are in `src/shared/config.ts`.

### Host controls

- **Pause/Resume**: blocks gameplay actions; phones can still reconnect.
- **Skip turn**: for a player who is away. Before a roll it forfeits the turn; during a star decision it passes, finishes the move and ends the turn; after moving (**End turn for them**) it ends the turn.
- **Close submissions**: reveals the minigame early. Missing answers count as 10.
- If the shared screen disconnects or refreshes, the match pauses until it's back. Re-open `http://localhost:3000/host` in the same browser.
- **New game (new room)** after the final standings creates a new room code; phones from the old room see "Session ended".

### Reconnection

Each phone keeps a seat token in the browser. Refreshing, locking/unlocking, or losing Wi-Fi briefly brings the player back to the same seat with a fresh state snapshot. While disconnected, buttons are disabled and nothing is queued. Opening the same seat in another tab takes it over; the old tab says so. A disconnected player's turn waits until they return or the host skips it.

### Server restart recovery

A crash or `Ctrl+C` mid-party doesn't lose the room. Every join, connection change and command is
journaled to disk as it happens; on startup the server replays the current room's journal before
accepting connections, then keeps journaling from there. Phones and the shared screen reconnect the
same way they do after a network blip (see above) — they don't need to know a restart happened.

- The journal lives under the data dir (`.data` by default; see the options table). Restart with
  `--fresh` / `FRESH=1` to ignore it and start a clean room.
- `HOST_KEY`, if not set, is generated once and saved in the data dir, so the host screen's saved
  link (`?key=…`) still works after a restart.
- Starting a new room (**New game**) always starts a fresh journal; a handful of old journals are
  kept on disk (for debugging) and the rest pruned.
- A room started with test-scripted dice (`/__test/reset` with a `script`) isn't reproducible from
  its journal and is skipped on restart, since a fixed script isn't itself journaled — this only
  affects the test API, not real play.

Not supported in this PoC: moving a seat to a different phone, public hosting.

## Architecture

```
src/shared/     config.ts (rules), types.ts (state, commands, events shared by client and server)
src/engine/     game.ts: authoritative GameEngine, no networking
                minigames/: registry + number guessing
src/server/     app.ts (Express + Socket.IO), room.ts (seats, tokens, host key, snapshots), lan.ts
                journal.ts: per-room journal (JSON lines) used to replay a room after a restart
src/client/     React UI: HostApp (shared screen + HUD), PhoneApp, minigames/
                board/: the island world (SVG): path.ts (trail + space layout), Scenery, Pawn, DiceBlock,
                useBoardAnimation (display-only hops and dice spin)
tests/          Vitest: engine rules, socket-level server tests
e2e/            Playwright: 10-phone full match, recovery and host controls
```

- **Phases**: `lobby → turnOrder → awaitRoll → (starDecision →) turnEnd → awaitRoll … → minigameInstructions → minigameSubmissions → minigameResults → … → matchEnd`. Pause is a flag on top.
- **Turn order**: `turnOrder` is a roll-off right after Start match (`rollOrder` player command; `startRound` host command skips its reveal). The resulting order is published as `PublicState.turnOrder` (also reflected in `PublicState.players`, already sorted by it) and stays fixed for the match; `removePlayer` drops a player from it mid-match. A disconnected player auto-rolls after `awaySkipSec`, a slow connected one after `rollTimerSec` — the same settings and mechanism as the away-skip and roll timer during board turns.
- **Commands**: clients send `{ commandId, command }`. The server resolves the actor from the socket's seat (never from the payload), validates phase, actor and the `turnId` / `instanceId` the command was made for, and records each `commandId` so a retry or double send applies once. Stale or out-of-phase commands are rejected.
- **Snapshots**: after every accepted change each socket gets its own snapshot: public state for everyone plus private state for that player (e.g. your own guess). Seat tokens, the host key, unrevealed guesses and the hidden target are never in public state.
- **Reconnect**: Socket.IO reconnection alone doesn't replay missed events, so the server sends a full snapshot on every (re)connection, and clients drop anything buffered while offline.
- **Time and randomness**: the engine never reads the clock or `Math.random`. The server passes `now` (ms) with every input and calls `engine.tick(now)` every 100 ms; deadlines and real-time minigames run there. Randomness comes from the injected `rng`. The same inputs in the same order always produce the same state — which is what makes the journal below a faithful replay rather than an approximation.
- **Persistence**: every accepted or rejected engine input (join, connection change, host/player command, and any `tick` that changed state) is appended to that room's journal as it happens, along with the room's RNG seed. Restarting the server replays the journal into a fresh engine, then marks the host and all players disconnected (their sockets are gone), and keeps journaling from there. See "Server restart recovery" above.
- **Board animation**: the server moves a piece in one step. The shared screen replays it: a dice block spins, then the piece hops space by space. This is display only; reconnect snapshots, a new room and `prefers-reduced-motion` (used by the e2e tests) snap straight to the server position. Coin gains rain onto whoever earned them: the mover after landing on a coin space, or both teammates for minigame winnings once the board is back on screen.

## Adding a minigame

1. Engine side: create `src/engine/minigames/<name>.ts` exporting a `MinigameDefinition` (see `types.ts`): `id`, `title`, `instructions`, `init`, `handleInput`, `hasSubmitted`, `isComplete`, `publicView`, `privateView`, and `finish` (returns `{ rewards: { teamId: coins }, details }`). Keep secrets out of `publicView`.
2. Register it in `defaultRegistry()` in `src/engine/minigames/registry.ts`. Rounds cycle through registered games in order (`forRound`).
3. Client side: add components to `CLIENT_MINIGAMES` in `src/client/minigames/index.tsx` under the same `id`: `Phone` (input), `Results`, and optionally `Screen` (shared-screen view during play).

No board logic changes are needed: the engine handles phases, ready/start/close, and applies `rewards` once.

## Tests

```sh
npm test            # Vitest: engine + socket server
npm run test:e2e    # Playwright: builds, starts a test server on :4173, runs browser tests
npm run typecheck
```

Tests inject predictable randomness (`scriptedRng`, `seededRng`). The e2e server enables `POST /__test/reset` (only with `ENABLE_TEST_API=1`) to start a room with a fixed code and scripted dice.

## Real-phone smoke test (manual)

Automated tests use desktop Chromium with phone-sized isolated contexts. Before a party, check on real devices:

- [ ] iPhone Safari: join by QR, play a turn, lock the phone for ~30 s, unlock, confirm it reconnects to the same seat.
- [ ] Android Chrome: same steps.
- [ ] Refresh the phone mid-turn and during a star decision.
- [ ] Refresh the shared screen mid-match; phones show the pause and resume.
