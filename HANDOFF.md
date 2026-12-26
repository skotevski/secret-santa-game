# Handoff: Team Board Game ("secret-santa-game")

> **Current board planning** · Start with [the design handoff](docs/handoff.md) and [roadmap](docs/roadmap.md). Milestone 1 is complete. Milestone 2 Stage 2, the greybox lobby and teams, is built and awaiting final review. Play it with the [greybox guide](docs/greybox-guide.md). The notes below describe the original game and its historical branches.

The game is a Mario Party-style party board game. A laptop runs the server and its browser is the shared TV screen, and phones on the same Wi-Fi are the controllers. Teams of up to two share coins and stars.

The owner is Steve (GitHub `skotevski`). This file is for the next agent. Read it first, then `README.md`, which has the full rules, setup and architecture.

As of 2026-11-26:
- `main` = `a9ef0ba`.
- Unpushed work sits on the local branch **`party-feel` (`80fc63d`)**: 3 features, already merged together and tested.

---

## Steve's vision (from his requests so far)

- **A real Mario Party feel at a holiday party:** one TV showing a living world, everyone playing on their own phone, with no app install, just a QR code on the local Wi-Fi.
- **Teams of up to two** that share coins and stars. Any number of players. A team wheel sets the teams, and a roll-off sets the turn order.
- **A board worth exploring:** bigger boards than today's 12-space loop, the active player steering the TV camera around the map, and items to collect and use.
- **Lots of minigames, including real-time ones** (tapping, timing), not just "submit an answer secretly".
- **Spectacle:** animations, sound and music, clear feedback on the TV and the phone.
- **Robust for a real night:** reconnects, crash recovery, pacing for big groups, and the host able to fix problems from the TV screen.

---

## 1. Where things stand

| Where | What |
|---|---|
| `main` (GitHub) | PRs #1–#5, all merged by Steve: island world, scenery, End turn / coin shower / star shop, team wheel, core systems (crash recovery, pacing, star economy, real-time minigames). |
| `party-feel` (local only, **not pushed**) | `main` + turn-order roll-off + sound and music + phone tabs / TV camera. Typecheck clean, **128 unit / 8 e2e tests passing** at `80fc63d`. |
| `.claude/worktrees/agent-*` | Old sub-agent worktrees (`turn-order`, `audio`, `phone-controls`). Already merged into `party-feel`; safe to remove with `git worktree remove`. Git ignores them through `.git/info/exclude`. |
| `.claude/worktrees/game-artifact-sharing-b0fa70` | **Not from this work.** Another session's uncommitted experiment (`demo.html`, `src/client/demo/`, `vite.demo.config.ts`). Don't touch it without asking Steve. |
| `HANDOFF.md` (this file) | Untracked. Commit it or not, as Steve prefers. |

**Immediate next step:** push `party-feel` and open a PR into `main`, if Steve wants. He hasn't said yet. Also: Steve should **listen** to the audio. It was only verified by logging which sounds fire, not by ear.

---

## 2. How to work in this repo

- **Node 26** (`node --version` → v26.x). Node 20 breaks Vite 8 and Vitest 5. If a shell has the wrong Node, prefix commands with `export PATH=/opt/homebrew/opt/node@26/bin:$PATH`.
- **Run:**
  - `npm run build && npm start`;
  - debug mode (solo testing with test players and "play for them"): `npm run start:debug` or `npm run dev:debug`;
  - useful env vars and flags: `GAME_SEED`, `HOST_KEY`, `DATA_DIR` / `--data-dir`, `--fresh`.
- **Tests:**
  - `npm run typecheck`, `npm test` (Vitest) and `npm run test:e2e` (Playwright builds and serves on :4173);
  - `E2E_PORT=<n>` picks another port, so parallel worktrees don't collide;
  - Playwright runs with `reducedMotion: 'reduce'`, so board animations snap.
- **Previewing UI:**
  - Build, then run `HOST_KEY=preview node dist/server.js --port 4300 --address 127.0.0.1 --debug`.
  - Drive it with a standalone Playwright script (`import { chromium } from '@playwright/test'`): open `/host?key=preview`, read `join-url`, open phone pages at 390×844, add test players, screenshot, then look at the PNGs.
  - The in-app browser pane can't zoom, and is shared across sessions. Scripts are more reliable.
- **Git and GitHub:**
  - `origin` is HTTPS. SSH push fails from the sandbox, so push with `git -c credential.helper= -c credential.helper='!gh auth git-credential' push`. `gh` is logged in as `skotevski`.
  - **Merging PRs:** `gh pr merge` was blocked by the session's permission classifier. Steve merges on GitHub himself (usually squash).
  - Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, and PR bodies with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
  - Never `git add` `.claude/`, `.DS_Store`, `.data*` or `test-results/`. Prefer explicit paths over `git add -A`.

### Playing it in a browser (for hands-on review)

1. Check out `party-feel` (it has the newest features), then run `npm ci` and `npm run build`.
2. Run `HOST_KEY=review DATA_DIR=/tmp/tbg-review node dist/server.js --port 4300 --address 127.0.0.1 --debug`. Debug mode allows a single player and adds test players.
3. **TV:** open `http://127.0.0.1:4300/host?key=review` at about 1600×900. The lobby shows a QR code and a join link (`/join/<ROOM>`).
4. **Phones:** open the join link in separate browser contexts or windows at about 390×844 (tabs in one browser share a seat). Enter a name.
5. **Lobby:** **Add test player** fills seats. **Spin the wheel** or **Skip the wheel (join order)** forms teams. Match settings are on the left. Then **Start match**.
6. **Roll-off:** every phone taps **Roll for turn order**, and the TV has debug "Roll for X" buttons for test players.
7. **Turns:** Roll, then maybe Buy/Pass at the star, then **End turn**. The TV's bottom bar has **Debug, play for them** for test players. Phones have Play / Board / Items tabs, and during your turn the Board tab has **Look around on the TV**.
8. **Minigames:** they alternate Number Guess and Tap Frenzy. Ready on the phones, then **Start minigame** on the TV. Tap Frenzy runs 3 s of countdown plus 10 s of tapping.
9. **Sound:** click **🔊 Enable sound** on the TV. Browsers block audio until a click.
10. **Restart recovery:** kill the server and start it again with the same `DATA_DIR`. The TV and phones should come back to the same game.

---

## 3. Architecture and contracts you must keep

See README "Architecture" for the full picture. The invariants that bite:

1. **The engine is deterministic** (`src/engine/game.ts`).
   - It never calls `Date.now`, `Math.random` or timers.
   - Time arrives as `now` on every entry point: `addPlayer`, `setPlayerConnected`, `setHostConnected`, `hostCommand`, `playerCommand`. The server calls `engine.tick(now)` every 100 ms.
   - Time-based rules live in `onTick()`: turn deadlines, the turn-order reveal and auto-rolls, and `tickMinigame()`. Randomness goes through the injected `rng`.
2. **Crash recovery = journal and replay** (`src/server/journal.ts`, `room.ts`).
   - Every engine input is appended to `.data/journals/*.jsonl`: joins, connection changes, host and player commands (including rejected ones), and `tick`s that changed state. Rooms use a seeded RNG, with the seed in the header.
   - On restart the journal is replayed, then everyone is marked disconnected **as of the engine's last clock** (`engine.clock`). The outage counts as paused, so timers keep their remaining time.
   - ⇒ **Every new player or host action must be a `PlayerCommand` / `HostCommand`.** A brand-new kind of engine input must also be added to the journal.
   - Test rooms with a scripted RNG aren't replayable. Test overrides for `settings` (journaled as a host command) and `rules` (stored in the journal header) do survive a restart.
3. **One pause tracker.** `syncPauseTracking()` shifts *all* live deadlines by the paused time on resume: turn deadlines, the minigame `startsAt` / `endsAt`, and turn-order deadlines. Add new deadlines there.
4. **Display-only animation.** The server jumps straight to the end state, and the client replays it:
   - `useBoardAnimation` detects rolls, hops, coin gains and losses, and star moves by diffing snapshots;
   - the team wheel uses `useSpinReveal`;
   - reconnects and fresh mounts snap rather than replay, and audio follows the same "prime on first snapshot" rule.
5. **The TV camera is presentational.** The active player's phone emits `EV.camera`, and `room.ts` forwards it only from the current active player, only to the host socket, validated and clamped (`src/shared/camera.ts`). It is not in the engine or the journal.
6. **SVG gotcha (it has bitten twice).** A CSS animation that sets `transform` overrides an SVG `transform=` attribute, and the element jumps to (0,0). Position on an outer `<g>` and animate an inner one.
7. **Test IDs are an API.** The e2e tests depend on many `data-testid`s (`roll`, `end-turn`, `buy-star`, `active-player`, `team-<id>`, `coins-<id>` with number-only text, `space-<n>`, `pawn-<name>` with `data-connected`, and so on). Keep them when restyling.

---

## 4. What was built, and why (in order)

| # | Change | Why / notes |
|---|---|---|
| 0 | PoC (Codex plan) + debug mode | The base loop: lobby, 12-space board, Number Guess minigame, reconnects. Debug mode was added so Steve can test solo. |
| 1 | **Island world** (PR #1, #2) | Steve wanted it to look like Mario Party: an SVG tropical island, a winding trail, chunky spaces, hopping pawns, a dice block, a full-screen HUD. He chose tropical, 2D SVG and a full-screen HUD. #2 fixed scenery props landing on the trail. |
| 2 | **End turn** (PR #3) | Bug report: the minigame "popped up" when the last player rolled. The cause was that the server advanced turns in the same step as the roll. Steve chose an explicit **End turn** button (a `turnEnd` phase), over just delaying the minigame card. |
| 3 | Coin shower; clearer star price (PR #3) | Coins rain onto whoever earns them, Mario Party style. Steve couldn't tell what a star cost, so the price was added to the board sign, the TV bar and the phone. |
| 4 | **Team wheel** (PR #4) | No player cap. Max 2 per team; an odd count gives a team of one. Teams = **ceil(N/2)**: Steve said N // 2, which can't seat odd counts, so this was flagged to him. A wheel picks a random waiting player for team 1, 2, … round-robin. Number Guess now scores by team **average**, so a solo team isn't favoured. |
| 5 | **Core systems** (PR #5) | Agreed foundations before adding content: the clock contract; crash recovery; pacing (rounds 1–10, auto End turn 10 s, away skip 30 s, optional roll timer, countdowns, mid-match removal); economy (the star moves after a purchase; red −3 spaces; tuned by `scripts/simulate-economy.ts` to start 6 coins, star 8, minigame win 6); real-time minigames (countdown and live window, clock sync, rate-capped taps, **Tap Frenzy** alternating with Number Guess). Steve explicitly wants real-time games supported. |
| 6 | **party-feel** (local) | Steve's next asks. (a) A **turn-order roll-off**: everyone rolls; team order goes by the team's highest roll, then the higher teammate first; ties break on the team's lower roll, then randomly, and the TV explains it. (b) **Sound and music**: Web Audio synthesis, no assets; an Enable-sound button for autoplay rules; 3 music loops. (c) **Phone tabs** Play / Board (pinch-zoom island) / Items (placeholder, `PublicTeam.items: Item[]`), plus the active player's **"Look around"** steering the TV camera, which matters once the board is bigger. |

---

## 5. Known issues and backlog

**Small, known issues:**
- While the TV is zoomed in by a camera, the bottom bar can cover a figure near the bottom edge.
- The roll-off shows rolls as a list, not dice over the pawns.
- The STAR SHOP sign can overlap a hut near the lighthouse.
- On the TV, "Answers in: x of y" is shown even for Tap Frenzy, where the wording is odd.

**Review fixes (REVIEW.md H1, H2, H4, F2, F3, D3, D4, P2, P3, M3, M4, R3, R4, R5, E4)** are in the README rules. Left open on purpose: the phone's Board tab still shows the new position during the move hold; the TV plays the landing coin sound before its counter moves; payouts for fewer than five teams use the top of the table (2 teams: 6 and 4); the 10-player cap isn't enforced in the lobby; solo teams win less often since the even-round reversal (7 players: 15.9% vs 28.0% per pair team, see `npx tsx scripts/simulate-economy.ts`).

**Not built yet**, from Steve's earlier list and its leftovers:
- the **items system** (the placeholder tab and item type are ready);
- a **bigger board** (the camera is designed to clamp to any board size; the trail layout is in `board/path.ts`);
- **more minigames**: turn-based ones are easy to add (README "Adding a minigame"); reaction-time games need latency compensation (one-way delay estimates) on top of `src/client/clock.ts`;
- **handing a dead phone's seat to a new phone** (it was optional and skipped);
- **fairness for solo teams**, which get half the turns of a pair; there's no compensation, and Steve hasn't decided.

**Validation still owed:**
- a real-device smoke test (Android Chrome; refresh mid-star-decision; TV readability from the couch; a 10+ player run);
- **Steve listening to the audio**;
- a playtest of the simulated economy numbers.

---

## 6. How Steve likes to work

- He gives direction and makes product calls; ask him with options when a choice is really his (theme, rules, UX trade-offs), and recommend one.
- He says "commit" or "create PR" explicitly. Don't push or open PRs unprompted; offering is fine.
- He's happy for work to be split across **parallel Sonnet sub-agents**, each in its own worktree with its own ports, with the main agent merging, fixing integration bugs and re-testing. Sub-agents previously hit usage limits mid-task; resume them with `SendMessage` rather than restarting.
- Always verify visually (screenshots) and with the full test suite before reporting.
