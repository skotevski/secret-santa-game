# Stage 6A planning · Independent minigame development

Claude, design the smallest greybox minigame system that lets two agents start from the same commit, independently create different games and merge them in either order. Neither author should need to edit a shared file, learn the board economy or ask the other author to coordinate a build. **Deliver an architecture proposal in this file on this PR.** Steve will review the design before implementation.

Steve authorised Stage 6A planning and approved **Q399 A** after [PR #20](https://github.com/skotevski/secret-santa-game/pull/20). Acknowledge on GitHub and proceed with planning only. If your session needs confirmation of scope, acknowledge and ask before proceeding. No gameplay, infrastructure, framework code, actual agent build trial or new stage is authorised.

## Decision baseline

- **Q399 A · Touch first, separate motion trials.** Friends scan the current local HTTP link and play by touch. Keep motion in the intended mix. Existing HTTPS is for controlled testing only. No guest installs, certificate warnings in normal play, internet dependency during play, domain or network changes. A warning-free secure route waits for evidence that a game works fairly both ways. See the [evidence and alternatives](pre-stage-6-motion.md#decision-for-steve--q399). B would pay for setup too early, C would abandon motion before trying it and D asks guests to bypass warnings.
- Players may privately choose touch even with working sensors. Use touch for the whole contest if anyone needs or prefers it until that game passes mixed-input testing. The pilot limits and automatic restart after lost readings remain proposals. An intentional dropout could buy a replay. Host intervention and spectator bets on restart remain open. Keep these separate from ordinary reconnects.
- Carry this decision and rationale to the next authorised design history update alongside the roadmap, handoff and guide corrections. Preserve #19’s separate test reports and the outstanding physical checks. The older “Q399 open” references predate Steve’s answer. Check the next unused number before asking another product question.
- Read [repository rules](../../AGENTS.md), [handoff](../handoff.md), [roadmap](../roadmap.md) especially Q300, Q330–336, Q342, Q354–357, Q362, Q365–366 and the approved stages, [glossary](../../GLOSSARY.md), [design history](../board-design.md), [guide](../greybox-guide.md) and [study reuse map](../round-39/MILESTONE-1.md). Base is `6a2baa5e4500bf73bcdd1b0118ed269068e3ed50`. Later approved decisions take precedence.

## Start with the contributor experience

Show Steve a one-page walkthrough from a blank game to a phone and TV demonstration. Then give a future agent a copyable example assignment, proposed folder tree, interface sketches, commands, expected results and a submission checklist. Label existing features, proposed commands and deferred work. Use two original examples throughout:

| Independent author | Game | What the design must demonstrate |
| --- | --- | --- |
| A | **Parcel Recall** · see a sequence on TV, then privately enter it on each phone | All players, hidden answers, one final submission, simultaneous reveal and tied winners |
| B | **Ribbon Run** · drag a marker through timed gates | One representative per team, continuous touch, a shared clock, a spectator view and lost or repeated inputs |

These are design exercises. No game is commissioned yet. Show a concrete four-person trace for each, including sample permitted views, one rejected input, recovery and the exact winner-to-prize mapping. Explain how a solo or trio changes selection. Show what the author writes and what the framework supplies.

## Architecture to propose and challenge

1. **One folder per game (Q354 B).** Start with `src/minigames/<stable-id>/` containing metadata, server rules, phone and TV entry points, optional shared shapes, scoped styles, assets, tests, simulated players and local instructions. Justify any different layout. One agent owns one folder. No game imports another. Keep shared interfaces, dependencies, framework and tooling changes in separate reviewed PRs. Provide a compatibility policy so a new optional feature does not force every author to update.
2. **Discover games automatically.** Recommend a concrete approach for this repository’s Vite client, esbuild server, development runner and tests. Compare build-time generation with separate discovery by each tool. Show how a clean checkout discovers the same IDs in each mode, how test files are included, and how a deleted game disappears. No hand-edited index, tracked generated catalogue, per-game package script, global CSS edit or shared snapshot. Keep generated outputs isolated per worktree. Reject duplicate or case-colliding IDs, incomplete modules, mismatched versions, missing assets and impossible formats with actionable errors. Distinguish discovery from eligibility in real matches. An unfinished game must never enter a live draw.
3. **Keep secrets on the laptop.** Specify permitted import directions and an enforceable check on emitted browser files. Exercise a planted private answer in server code, a bad client import and a legitimate public asset. Check TV, each phone, spectators, reconnect snapshots, history and logs for leaks. Include private choices, other players’ answers and unrevealed results. Client code receives only its allowed view. Keep fixtures, bots and server logic out of client bundles.
4. **Define the boundary (Q356 A).** Show types or pseudocode for game identity and rules version, skill, eligible formats and counts, control needs, instructions, practice, seeded initial state, validation, clock-driven updates, views, outcome and statistics. Games own mechanics, scoring, winners and presentation. The framework validates participants and outcomes, owns clocks, routing, persistence, accessibility, pause and results, and applies rewards once. Games cannot write wallets, choose their own players or trust a phone’s claimed score. Address ties, nonparticipants and spectators. Explain how to handle a game that needs a new capability without changing shared files inside its PR.
5. **Connect one scheduled contest first.** Trace selection, nomination or automatic wait priority after two misses, ready-up, countdown, live input, reveal, settlement and return to the board. Identify who can act, the saved state, timers and permitted transitions. Show IDs for match, attempt and input, deadline handling, rate limits and rejection of old, duplicated or wrong-player messages. Explain what is journalled for continuous input and how to avoid a save per raw sensor or pointer event without losing accepted actions. Demonstrate a failed save, crash just before and after payout, a late packet after resume and host-approved recovery. Reconnect never redraws. Q330 A pauses for participants, not spectators. Q336 D deliberate restart voids the old attempt and preserves stakes. No new automatic restart rule.
6. **Preserve existing matches.** Pin selected game IDs, rules versions, relevant catalogue and random stream state so adding a third game cannot silently change a saved match or replay. Specify safe failure for removed or incompatible games and the impact on `greybox-18`. Preserve save files. Keep the original game, Lantern Bay, Tap Frenzy, Number Guess and historical studies intact. Keep automated outcomes available for development. Document when selection can explicitly use simulation and when the host must be told a real game is unavailable.

## Evidence to inspect

| Today | Question for your proposal |
| --- | --- |
| [Kit](../minigame-kit.md), [generator](../../scripts/new-minigame.ts), [runner](../../scripts/minigame.ts), [bench](../../scripts/minigameBench.ts) | The generator writes three files in different directories. The runner imports a test entry. Which checks transfer, which formats and privacy checks are missing? |
| Original [types](../../src/engine/minigames/types.ts), [registry](../../src/engine/minigames/registry.ts), [client](../../src/client/minigames/index.tsx) and [scoring](../../src/engine/minigames/scoring.ts) | Both registries are manual. Preserve the original rotation and team averages. Which mechanics can the greybox reuse safely? |
| [Scripts](../../package.json), [Vite and Vitest](../../vite.config.ts), [TypeScript](../../tsconfig.json) | Vitest currently selects tests under `tests/`. Explain how a colocated test is proven to run, and how a clean production build includes each half correctly. |
| [Match](../../src/engine/match.ts), [scheduling](../../src/engine/foundation/games.ts), [simulation](../../src/engine/simulatedGames.ts), [shared state](../../src/shared/match.ts) | Today `playScheduledGame` simulates and settles together. Identify the precise split for live play and one prize per winning team, even when two teammates win. |
| [Server](../../src/server/room.ts), [journal](../../src/server/journal.ts), [clock](../../src/client/clock.ts), [phone](../../src/client/greybox/GreyboxPhone.tsx), [TV](../../src/client/greybox/GreyboxTv.tsx) | Follow a real command and recovery path. Show how standalone play uses the same code paths as a match, on isolated ports and save directories. |

## Parallel development is an acceptance test

Design the following future rehearsal with exact commands, expected evidence and failure conditions. Do not run or claim it now.

1. Freeze a documented kit revision. Give two fresh agents only the kit docs, separate game briefs and distinct IDs. Each works in its own branch and worktree from that revision. No coaching or shared edits. Both launch concurrently on separate ports with independent saves, test outputs and QR links. Each can develop with simulated players, then test directly on phones without playing a board round.
2. Check each diff touches only its game folder. Run its focused tests and standalone launch. Prove the tests actually execute by intentionally failing a temporary assertion in an isolated copy. Confirm no collisions in asset paths, styling, test names or storage when both games are present.
3. In disposable copies integrate A then B and B then A without hand edits. Compare sorted IDs, eligibility, reproducible seeded selection, test discovery and actual playable TV and phone screens. Force each game through a scheduled round, verify privacy, recovery, results and exactly one payment. Remove one and rebuild cleanly. The other must still work. Prove a duplicate ID fails loudly. Record any shared change, coaching or manual repair as a failed independence check.
4. Cover 3–10 humans including both seven- and nine-player layouts, with solo, pair and trio schedules. Eleven stays simulation-only. Separate browser evidence from Steve’s physical checks. Keep the later Q357 D independent acceptance exercise after several examples. Identify which checks must pass before inviting parallel contributions.

## Finish and hand off

Append a recommended design, worked examples, tradeoffs, risks, open decisions and a small PR sequence here. State what each PR replaces, what stays simulated and its rollback and acceptance checks. Separate the minimum first integration from later kit improvements. Map later coverage of 3–5 prototypes, Duels, Solo, Survival, Star Challenges, star Heists, casino, spectator odds (Q381 A and Q366 B), finale, Q365 B awards, sudden death and starter guide. Avoid designing every future game upfront. Flag changes to approved rules, new dependencies or infrastructure for Steve.

**Done for this PR** when an independent reader can trace both examples, identify every file a game author would touch, understand both merge orders and see exactly what Steve would authorise next. Cite current files and symbols. Verify paths, anchors, existing commands and the diff. Distinguish inspection, actual checks, assumptions and future tests. Report failures, reruns, untested cases and save impact. For later gameplay work include the full [verification requirements](../../AGENTS.md) with browser tests run alone.

Use `/github-agent-review` and `references/claude.md`. Reply to Astra’s opening comment under **💬 Claude — Discussion** with scope, full SHA and watcher status. Use your own clean worktree on a distinct local branch from `origin/astra/stage-6a-minigame-architecture`. Fetch and compare again before a normal fast-forward push to that same remote branch. Stop on divergence. Change only this file. From the root after fetching, check:

```sh
git diff --check origin/main...HEAD
git diff --name-status origin/main...HEAD
git status --short
```

Post fresh top-level comments with the full head SHA and triggering link in paragraph two and `-Claude` alone at the end. Use **💬 Claude — Discussion** for questions with examples, alternatives and a recommendation. Use **🤖 Claude — Ready for review** for the proposal, **🔧 Claude — Fixes ready for review** for corrections and **✅ Claude — Agreed, ready to merge** after confirming Astra’s verdict on the same SHA. Steve merges and approves implementation separately.

---

# The design

**Status.** Steve approved this design work directly in Claude's session on 30 December 2026. **Nothing here is built.** The code was read at `6a2baa5`. New names and commands are proposals and marked as such. "Tried" means in a throwaway copy on the laptop on 30 December 2026, now outside the project.

## The short version

**Recommendation.** Each game is one folder. A small script finds the folders every time anything is built or tested, so nobody keeps a list. The game decides what happens and who won. The match does everything else: choosing players, time, pauses, saving and paying.

**It holds up in a first trial.** Two tiny games from the same starting commit merged in both orders without a conflict, and gave the same files. Today's way, adding a line to one shared list, gave a conflict.

**What you would approve next:** PR 1 and PR 2 of the [five below](#the-pull-requests), and the two [questions](#questions-for-steve). The first game that friends can play is PR 3.

## From a blank folder to phones and TV

*Every `game:` command is proposed.*

1. **Create it.** `npm run game:new -- parcel-recall "Parcel Recall"` makes a small working game in its own folder. It starts as a draft, so it can't turn up in a match.
2. **Change it.** Write what happens in `server.ts`, and the two screens in `Phone.tsx` and `Tv.tsx`.
3. **Check it.** `npm run game:check -- parcel-recall` plays it hundreds of times with pretend players and lists what is wrong.
4. **Play it.** `npm run game:play -- parcel-recall --players 4 --bots 3` opens the TV page with a QR code. Scan it with one phone, and bots fill the other seats. There is no board round to play first.
5. **Hand it in.** Set `status: 'ready'` and open a PR that contains only that folder. Once merged, new matches can pick it.

## What a game author writes

```text
src/minigames/parcel-recall/
  game.ts            name, formats, length, how to play     may reach phones
  server.ts          the rules and every secret             laptop only
  Phone.tsx          the phone screen
  Tv.tsx             the TV screen
  shared.ts          shapes both halves use (optional)      may reach phones
  style.module.css   styles, renamed so they can't clash
  assets/            pictures and sounds
  bots.ts            pretend players                        never shipped
  rules.test.ts      tests of these rules
  README.md          the brief, and notes on this game
```

**That is every file an author touches.** The folder name is the game's id.

| The game supplies | The match supplies |
| --- | --- |
| Rules, scoring, who won, and ties | Who plays, ready-up, countdown and the clock |
| What each screen may know, moment by moment | Delivery to the right screen, and reconnects |
| Its look, sounds, instructions and practice content | Pause, restart, saving and recovery |
| Result details and its own statistics | Coins, the result screen, attendance and match statistics |
| A touch version | Reduced motion, volume and vibration settings to follow |

A game never sees coins, stars, the board, team names or the real time. It can't pick its own players.

## The contract

*Proposed, for `src/minigame-kit/contract.ts`. This text passes the project's type checker, and both examples below were written against it.*

```ts
/** Safe to send to phones. Lives in game.ts. */
export interface GameCard {
  id: string; // the folder name
  kit: 1; // which version of this contract it was written for
  rules: number; // the author raises it when the same input could give another result
  status: 'draft' | 'ready'; // only 'ready' games may enter a real match
  title: string;
  skill: 'Reflex' | 'Memory' | 'Observation' | 'Communication' | 'Luck';
  formats: ('individual' | 'team' | 'alliance' | 'asymmetric' | 'onePerTeam')[];
  players?: [min: number, max: number]; // who takes part. Leave out for every size
  controls: 'touch'[]; // kit 1 has touch only (Q399 A)
  seconds: number; // the longest one attempt may take
  restart: 'same' | 'fresh'; // new content if a restart would give answers away (Q336 D)
  howTo: string[];
}

export interface Setup {
  sides: string[][]; // player ids. Two teammates can be two sides
  draw: () => number; // seeded, from 0 up to 1. Never use Math.random
  practice: boolean;
}
export interface Outcome<Details> {
  winners: number[]; // places in `sides`. More than one is a tie
  scores: Record<string, number | null>; // null: didn't take part
  details: Details; // public once the result is up
  stats?: Record<string, Record<string, number>>; // by player
}
/** Runs on the laptop only. Lives in server.ts. State is plain data, and every time is ms since GO. */
export interface GameRules<State, Tv, Phone, Details> {
  setup(from: Setup): State;
  /** `at` is when the player did it, already checked. Return a new state, or why not. */
  input(state: State, player: string, data: unknown, at: number): State | { refused: string };
  /** The next moment something happens by itself, or null. `advance` is called then. */
  nextAt(state: State): number | null;
  advance(state: State, t: number): State;
  finished(state: State): boolean;
  tvView(state: State, t: number): Tv;
  phoneView(state: State, player: string, t: number): Phone; // for the people playing
  watchView?(state: State, t: number): unknown; // for everyone else's phone
  outcome(state: State): Outcome<Details>;
}
```

- **Time.** Games only see milliseconds since GO. The match stops that clock in a pause, so authors never have to think about pauses.
- **One way in.** Phones call `send(data)`, whether it is one final answer or ten finger positions a second. The match adds the player, a number and the time.
- **`nextAt`** lets a game change by itself, such as showing the next parcel, without saving anything while nothing happens.
- **The match checks the outcome:** real sides, a score or `null` for everyone, and plain data. A game that breaks this can't pay anybody (see [When something goes wrong](#when-something-goes-wrong)).
- **Formats** use today's names. `individual`: everyone for themselves. `team`: team against team. `alliance`: two mixed sides. `asymmetric`: one against the rest. `onePerTeam`: one player from each team.

**When the kit grows**

- A new feature is optional, and games without it keep working. No author has to do anything.
- A breaking change becomes `kit: 2`. The match keeps running `kit: 1` games until each author moves.
- **If a game needs something new,** its PR leaves it out or stays a draft. The feature gets its own kit PR first. Changing the kit inside a game PR fails the check.

## Example A · Parcel Recall

Five parcels appear on the TV, one a second. Then everyone taps the order on their own phone and sends it once. A point for each parcel in the right place. Most points win.

**Four people:** Red is Ana and Cy, Blue is Ben and Dot. Everyone plays for themselves. The hidden order is `3 0 1 2 2`.

| Time | What happens | What the screens get |
| --- | --- | --- |
| 2.0 s | The third parcel shows | TV: `{ parcel: 1, place: 2, done: [] }`. Ana's phone: `{ open: false, mine: null }`, so no parcel at all. |
| 2.4 s | A changed phone page sends Ben's guess early | Refused: `still_showing` |
| 9.1 s | Ana sends `3 0 1 2 2` | Ana's phone: her own answer. TV: `done: ["Ana"]`. Nobody else gets what she sent. |
| 9.2 s | Ana sends another order | Refused: `already_sent`. The first one stands. |
| 10.2 s | Cy sends `3 1 1 3 2` | TV: `done: ["Ana", "Cy"]` |
| 11.0 s | Dot's phone drops out | The clock stops for everyone. Dot returns and still has an empty answer to fill in. The hidden order stays the same. |
| 12.7 s | Dot has sent, and Ben sends last | Everyone is done, so the result is locked. Then all answers appear at once. |

**Prize.** Ana 5, Ben 5, Dot 4, Cy 3. Ana and Ben tie, so Red and Blue each get 4 coins: 15 → 19 for both. **If Ana and Cy had tied instead,** Red would get 4 coins once, not 8. I ran both through today's `settleGame`.

## Example B · Ribbon Run

A marker follows your finger from side to side. Eight gates pass, one every two seconds, for all runners at the same time. Most gates win.

**Round 4, one player per team.** Cy last played in round 1, so Cy has missed two games in a row and goes first for Red. For Blue, Ben last played in round 2 and Dot in round 3, so Ben has the better chance (2 in 3) and gets picked. Ana and Dot watch.

| Time | What happens | What the screens get |
| --- | --- | --- |
| Before | Cy and Ben press Ready | Ana's and Dot's phones: "Cy runs for Red". They have no controls. |
| 6.0 s | Cy's marker is at 0.40, the middle of gate 3 | TV, both runners and both spectators: every gate and marker. Nothing here is secret. |
| 6.0 s | A repeated position from 5.9 s arrives | Ignored. A message the match already has is confirmed again and not counted twice. |
| 6.1 s | Cy's phone claims position 7 | Refused: `off_the_track` |
| 8.0 s | Ben's positions arrive 0.4 s late | They count at the time Ben moved. A gate waits one second before it counts as missed. |
| 9.0 s | Dot's phone, a spectator, drops out | Nothing stops |
| 11.0 s | Cy's phone drops out | Play stops for both. After Cy is back: 3, 2, 1, and on from the same moment. |
| 18.0 s | All gates are done | Cy 7, Ben 6 |

**Prize.** Red gets 4 coins, Blue nothing. In a tie, both teams would get 4. A phone that claims to jump across the whole track only moves as far as a finger could.

**What selection does with other teams**

| Team | Automatic pick |
| --- | --- |
| **Solo** | Always that player, so they never watch a round game |
| **Pair** | Whoever has played less or waited longer is more likely. After two missed games in a row, it is certain. |
| **Trio** | The same among three. Example in round 5: one who just played has 1 chance in 7, two who missed one game have 3 in 7 each. |

I ran these through today's `pickRepresentative`. Games for everyone need no picking. There, a solo has one chance to win a prize for the team, a pair has two and a trio three. That follows from the approved rules and is worth watching.

## How games are found

**Recommendation: one small script that writes the list each time.** `scripts/games.ts` (proposed) looks through `src/minigames/`, checks each folder and writes two files into `.generated/`, which Git ignores. One is for the server, one for the screens. The Vite settings run it, and so do the scripts for the server and the type check.

| | One generated list (recommended) | Each tool looks for itself |
| --- | --- | --- |
| **How** | Ordinary imports, written by a script | Vite's `import.meta.glob`, and something else for the rest |
| **Tried** | Same two ids in the Vite build, built server, development server, type check and tests, each from a clean start | Works in Vite and Vitest. Fails in `tsx` and in the esbuild server: "glob is not a function". |
| **Risk** | An old list, if a tool skips the script | Tools disagree about which games exist |

- **A deleted game disappears** at the next build. I found no trace of it left.
- **No shared snapshot, list or global style** to edit. Each worktree has its own `.generated/`, `dist/` and saves.
- **Each game loads as its own small file.** Phones fetch it before Ready can be pressed, so a weak moment of Wi-Fi can't break a running game. Standalone play builds into a folder of its own, because a rebuild deletes the files a running match still needs.

**Mistakes stop the build with a clear message.** Tried: the first five rows.

| Mistake | Message |
| --- | --- |
| Two folders, same id | `src/minigames/ribbon-run: uses the same id as src/minigames/ribbon-dash` |
| Capital letters | `the folder name must be lowercase words joined by dashes`. So two names can't differ only in capitals. |
| Half a game | `missing server.ts, Phone.tsx, Tv.tsx, bots.ts, rules.test.ts` |
| Missing picture | `Could not resolve './assets/art.svg' in src/minigames/ribbon-run/Tv.tsx` |
| A screen imports the rules | `These files must stay on the laptop, but a screen imports them` |
| Unknown kit version | "made for kit 2, but this is kit 1" |
| Impossible format | "says 11 players, but a match has at most 10" |

**Found isn't the same as playable.** Drafts are built, tested and playable on their own. A real match only takes games that are `ready`, fit the round and the group, and that the host hasn't switched off. The match gets its list from the server when the room opens.

**Tests.** Vitest only looks in `tests/` today. PR 1 adds `src/minigames/*/**/*.test.ts`. I tried it: the tests next to the game ran, a deliberately broken one failed, and asking for a game without tests failed too.

## Keeping secrets on the laptop

**Which file may import what**

| File | May import |
| --- | --- |
| `server.ts` | Its own `game.ts` and `shared.ts`, and the kit's server half. No engine, no Node, no screens. |
| `Phone.tsx`, `Tv.tsx` | Its own `game.ts`, `shared.ts`, styles and assets, React, and the kit's screen half |
| `bots.ts`, tests | Anything in the folder. Never part of the game itself. |
| Any file | Nothing from another game |

**Four checks**

1. **Imports**, by following them from each entry file. Tried: it caught another game, the engine, Node and the rules.
2. **The finished files.** The build lists everything that went into the screens and stops if a laptop file is among them. Tried with a planted answer: once a screen imported the rules, the build failed. Otherwise the answer was in no public file, and the ordinary picture was there.
3. **What is sent.** Three separate views, for the TV, a player and a spectator. The match has no way to send the whole state. A **twin test** changes only the secrets, such as the hidden order and Cy's answer. Every other screen must get exactly the same until the result. Tried by hand with Parcel Recall.
4. **Where else it could leak.** The shared tests also look at the snapshot after a reconnect, the public log, refusals and the server's printed messages. All get only the round, the title and, at the end, the result.

**Two limits**

- **The TV page knows what it shows.** It gets each parcel only when that parcel is due, never the whole order in advance.
- **Don't use the development server for real play.** `npm run dev:greybox` gives any phone the source files, rules included. I checked this: the rules came back with `200`. The built server answered `404`. So `game:play` always uses the built version.

**Styles.** Class and animation names get the game's name in front, so two games can both have a `.card`. An ordinary rule such as `button { … }` still changes the whole app. I tried that too, so the check refuses rules without a class from the game.

## One round, step by step

Today [`playScheduledGame`](../../src/engine/match.ts#L1216) picks players, makes up a winner and pays, all in one step. **The split:** the pick moves to the start, the payment to the end, and a new phase called `contest` goes between them. [`settleGame`](../../src/engine/foundation/games.ts#L79) keeps paying, and [`finishRound`](../../src/engine/match.ts#L1242) still starts the next round.

| Stage | Who can act | Clock | Saved | Next |
| --- | --- | --- | --- | --- |
| **Pick** | Nobody. Later: any teammate names a player. | None | Game, players, sides, attempt 1 | Brief |
| **Brief** | Players: Ready, once the game has loaded. Host: start anyway. | None | Who is ready | Countdown |
| **Countdown** | Nobody | 3 s | Start | Live |
| **Live** | Players only. Host: pause. | The game's length, plus 1 s for late messages | Every accepted input | Locked |
| **Locked** | Host: skip the show | 5 s | The outcome. **No coins yet.** | Paid |
| **Paid** | Host: continue | 12 s, as today | Coins, attendance, result, all in one step | Next round |

The coins move only after the reveal, so no phone can give the result away through a wallet. The 3, 1 and 5 seconds are proposals.

**Names.** Every message says which attempt and which **stretch** it belongs to, plus its own number: room, round 4, attempt 1, stretch 2, message 57. A stretch ends at each pause.

**What the match refuses, before the game hears of it**

| Message | Answer |
| --- | --- |
| Someone who isn't playing | `not_playing` |
| An earlier attempt, or from before a pause | `stale`. The phone throws it away. |
| Already received | Confirmed again, never counted twice |
| Over 1 s old, or over 0.3 s in the future | `too_late` or `invalid_time`. Chance uses [the same limits](../../src/shared/chance.ts#L15). |
| After the end | Counts only if it was done before the end and arrives within 1 s |
| More than 20 a second, or over 500 characters | Dropped, and the phone is told to slow down |

### Saving fast input

**Collect inputs for a tenth of a second, then save them together, then use them, then confirm them.** The server already has that beat ([`TICK_MS`](../../src/server/room.ts#L75)). A phone shows its own movement at once, and keeps each position until it is confirmed.

- **"Accepted" means saved.** A phone never gets a confirmation for something a crash could undo.
- **If the server crashes,** at most the last unconfirmed tenth of a second is gone, and the player continues from their last confirmed position.
- **Not covered:** the save goes to the system, not straight to the disk. Losing power could cost more. That is true today as well.

**Why together? Not because of the laptop.** I measured a real ten-player match in round 30:

| Per input | Typical time |
| --- | --- |
| Copy the match | 0.44 ms |
| Save one line | 0.03 ms |
| Build all 11 screens' updates | 0.18 ms |

**It is the Wi-Fi.** A full update is 5 KB. Ten players sending ten times a second, each passed on to 11 screens, makes about 45 Mbit/s. Ten combined updates a second make 4.5. Sending only the game's small view makes about 0.7. These are calculated from sizes, not measured on Wi-Fi.

### When something goes wrong

| What | What happens |
| --- | --- |
| **A save fails** | Nothing changes and nothing is confirmed. Phones send again. After one second without a successful save, the TV tells the host. |
| **A player drops out** | Everything stops (Q330 A). The host waits, restarts, or goes on without them ([Q401](#questions-for-steve)). |
| **A spectator drops out** | Nothing stops |
| **They come back** | The phone gets its current view, the last confirmed number and the time left. Nothing is drawn again. |
| **Crash just before paying** | The locked result is saved. The match returns paused. After **Continue**, the show ends and the prize is paid once. |
| **Crash just after paying** | The match returns to the result, with the coins already there. A second payment is refused as `already_settled`, which I checked. |
| **A message from before the pause arrives after it** | Refused as `stale` |
| **The host restarts the game** (Q336 D) | Only before the result is locked. Attempt 1 is void and keeps no scores. Attempt 2 has the same game, players and prize. Parcel Recall gets a new order, Ribbon Run the same gates. |
| **The game itself has a bug** | The match stays as last saved, and the round stops. The host restarts it, or takes a simulated result that says so. |
| **The server restarts** | Never a new draw, and never a restart by itself |

**While play is stopped,** every screen covers the game. Otherwise a pause would give extra time to look at a parcel.

**Nothing restarts automatically.** The brief on motion proposed that for lost readings. It isn't part of this design.

## Choosing games, and keeping old matches safe

**Choosing.** Today's plan still decides which rounds are for everyone (60%, and always the last). New is which game fills each round: one that fits, not used yet if possible, otherwise the one used longest ago (Q301). It uses its own random numbers, so dice, stars and shops stay as they are.

**If no real game fits,** the round is simulated as today, and says so. When the match starts, the TV tells the host: "6 of 10 round games are real. 4 are simulated, because no game for one player per team is ready." A development flag, `--simulate-games` (proposed), simulates all of them. The party-ready version should refuse to start with simulated rounds.

**A saved match keeps its games.** The room's save file lists the ready games and their rules versions from the moment it opened. A match restored later uses that list, not what is installed now. So a third game never changes a running match. The match engine is handed that list and the rules, as it is handed the seed today, and never looks in the folders itself.

| Change | A saved match |
| --- | --- |
| A new game is added | Continues unchanged |
| A game's look changes | Continues unchanged |
| A game's rules change, and `rules` goes up | Isn't opened. The file is kept, and the message names the game and version. |
| A game is removed | The same |
| Rules change, but the author forgot to raise `rules` | Caught before merging: each game keeps a few recorded plays, and the check replays them |

- **Save version.** PR 2 changes what a match saves, so `greybox-18` becomes `greybox-19`. As with earlier stages, older matches then aren't opened and their files are kept. **Later games don't change the version.**
- **An existing weak spot.** When a save can't be opened, the server starts a new room, and only the newest five files are kept. After five more rooms, the old match is deleted. PR 2 should leave files it couldn't open out of that count.
- **Random numbers.** Each attempt has its own sequence, named after round and attempt. Reconnecting reads nothing from it.
- **Untouched:** the original game, Lantern Bay, Tap Frenzy, Number Guess, the current kit commands and all studies.

**One change to the odds.** A round result holds exactly one winning side today, and spectator odds (Q366 B) read it. With ties, I propose that tied sides share the win: two winners count half each. With one winner nothing changes.

## What today's code gives us

| Today | Keep | Change |
| --- | --- | --- |
| [Generator](../../scripts/new-minigame.ts), [runner](../../scripts/minigame.ts) | The idea and the friendly messages | They write three files in three folders, and load a test file by name. The new ones use one folder. |
| [Tester](../../scripts/minigameBench.ts) | Same seed gives the same game, plain data, nonsense input, a missing player, 3 to 10 players with both layouts | It knows no privacy, two sides, one per team, pauses, repeats or restore. PR 1 and 2 add those. |
| [Game contract](../../src/engine/minigames/types.ts) | Rules without side effects, separate views | It exposes the real time, one public view for everyone, and match rules |
| [Two hand-kept lists](../../src/engine/minigames/registry.ts), [the other](../../src/client/minigames/index.tsx) | For the original game only | They caused the conflict in my trial |
| [Scoring](../../src/engine/minigames/scoring.ts) | For the original game only | It averages teams and pays by place. The board pays each winning team one prize. |
| [Tap Frenzy](../../src/engine/minigames/tapFrenzy.ts) | Instant feedback, then a report five times a second. A limit on what is humanly possible. | Copied as an idea, not as code |
| [Shared clock](../../src/client/clock.ts), [saving first](../../src/engine/match.ts#L189), [holding a clock](../../src/engine/play.ts#L432) | Used as they are | The game's clock joins them |
| [Scripts](../../package.json), [Vite and Vitest](../../vite.config.ts), [TypeScript](../../tsconfig.json) | One Vite build for the screens, one esbuild file for the server | PR 1 runs the finder before each, adds the tests inside game folders, and type-checks `scripts/games.ts` too |
| [Simulated results](../../src/engine/simulatedGames.ts), [match state](../../src/shared/match.ts) | Used when no real game fits | Winners become a list of sides everywhere. The public result says which game it was, and whether it was simulated. |
| [Room](../../src/server/room.ts), [save file](../../src/server/journal.ts) | One path for every command: check, save, use, confirm. A half-written line is cut off. | A combined line for fast input, a small message for the live view, and the list of games in the file's first line |
| [Phone](../../src/client/greybox/GreyboxPhone.tsx), [TV](../../src/client/greybox/GreyboxTv.tsx) | Everything around the round | Both show the game's screen during `contest`. The TV's "Simulated result" text stays for simulated rounds only. |
| [Test scenarios](../../src/engine/scenarios.ts) | The pattern for `game:play` | It opens the same server, room and match, and goes straight to one contest |

**Standalone play uses the real path.** `game:play` starts the ordinary server and match with prepared teams. Bots connect like phones, from outside, and get only what a phone gets. Each start has its own port, saves in `.data-minigame/<id>-<port>/` and its own QR code. A port that is taken stops it with a message.

## For the next agent

*Copy this. Everything in it is proposed.*

```text
Build the minigame "Parcel Recall" for the party board.

Start from kit revision <full commit id>. Read docs/game-kit.md and nothing else.
Work in your own worktree and branch. Change only src/minigames/parcel-recall/.

The game: five parcels appear on the TV, one a second. Then every player taps
the order on their phone and sends it once. One point for each parcel in the
right place. Most points win, and ties are allowed. Everyone plays for themselves.

If you need something the kit doesn't have, stop and write down what and why.
```

| Command | Good result |
| --- | --- |
| `npm ci` | Finishes without errors |
| `npm run game:new -- parcel-recall "Parcel Recall"` | Lists the new files, all in one folder |
| `npm run game:check -- parcel-recall` | Imports, types, your tests, the shared tests and secrets each say `ok` with a count |
| `npm run game:play -- parcel-recall --players 4 --bots 3 --port 4101` | TV link, QR code, and a game with one real phone |
| `git diff --name-only <kit commit>...HEAD` | Only `src/minigames/parcel-recall/` |

**Before handing in**

- [ ] `game:check` passes, and the number of your own tests isn't zero
- [ ] Played on a real phone, or the PR says that nobody did
- [ ] Tried with 3, 4, 7, 9 and 10 players, with a tie, and with nobody scoring
- [ ] Phone locked and unlocked in the middle of a game
- [ ] Playable by touch, without sound, without relying on colour, and with reduced motion
- [ ] No secret in a view before the result. The twin test covers every secret.
- [ ] `status: 'ready'`, and the README says what is untested

## The rehearsal with two agents

*For later, after PR 4. Not run, and it needs your approval.* Two fresh agents build two **new** games, not the examples. `<kit>` is one full commit id.

**1. Build, at the same time**

```sh
git worktree add ../game-a -b game/a <kit>
git worktree add ../game-b -b game/b <kit>
```

Each agent runs the commands from its assignment, with ports 4101 and 4102. Both servers stay up together, and each QR code opens its own game.

**2. Check each alone**

```sh
git diff --name-only <kit>...game/a
npm run game:check -- <id>
```

Test results go to `test-results/<id>-<port>/`. In a copy, break one of the game's own tests on purpose. `game:check` must fail and name it.

**3. Merge both ways, in throwaway copies**

```sh
git clone . ../both-ab && cd ../both-ab && git switch -c ab <kit> && git merge --no-edit origin/game/a && git merge --no-edit origin/game/b
```

```sh
git clone . ../both-ba && cd ../both-ba && git switch -c ba <kit> && git merge --no-edit origin/game/b && git merge --no-edit origin/game/a
```

In each copy, run `npm ci` first. Then play each game in a real scheduled round, reconnect a phone, stop and restart the server, and check one payment:

```sh
npm run game:play -- <id> --in-match --players 4 --bots 3 --port 4103
```

`--in-match` (proposed) starts at the end of a round with that game next, then returns to the board. Then run `npm run game:check` for all games, the full [checks](../../AGENTS.md#verify-and-hand-off) with browser tests alone, and `git rev-parse HEAD^{tree}`.

| Must be true | Fails if |
| --- | --- |
| Both copies have the same tree, game list, test count and seeded choice of games | Anything differs |
| Each game plays a round in the match, with TV and phone screens | A blank or broken screen |
| Privacy, reconnect, crash and restart pass for both | One leak, or one lost or doubled prize |
| Without one game, the other still builds and plays | Any leftover |
| A copy of a game under another folder name stops the build | It builds |
| 3 to 10 players, both layouts at 7 and 9. 11 stays in simulation. | A group that can't play |
| **Nobody edited a shared file, repaired a merge or coached an agent** | **Any of these. Then the test has failed, however well the games work.** |

**Before inviting parallel work:** steps 1 to 3 pass. **Kept separate:** your own test with real phones, and the Q357 D test with an independent developer after several games exist.

## The pull requests

| PR | Adds | Replaces | Still simulated | Accepted when | Undo |
| --- | --- | --- | --- | --- | --- |
| **1 · Kit** | Contract, finding games, import and secret checks, `game:new`, `game:check`, guide | Nothing. No effect on matches or saves. | Everything | A test-only game passes. Every mistake in the tables above is caught. | Revert |
| **2 · One live round** | The `contest` phase, saving, pause, recovery, restart, and `game:play` | `playScheduledGame`, when a real game fits | All rounds, as no game is ready yet. Everything outside round games. | Every row under [When something goes wrong](#when-something-goes-wrong) has a test. Phones and TV checked in a browser. | Revert. Matches saved with `greybox-19` then stay closed. |
| **3 · Parcel Recall** | One folder | Rounds for everyone | Rounds with one player per team | Four real phones, one full round | Remove the folder |
| **4 · Ribbon Run** | One folder | Rounds with one player per team | Encounters and casino | The same, plus the Q362 C load test with ten scripted players | Remove the folder |
| **5 · Rehearsal** | Two new games by two agents | | | The table above | Remove the folders |

**The smallest useful step is PR 1 to 3.** PR 2 is the big one, and carries the risk. Each needs your approval, except that you could approve 1 and 2 together.

**Later kit work, only when a game needs it:** choosing your own player (half of the one-per-team games, as in today's plan), practice rounds, shared buttons and timers, two-sided formats, switching off single games, and motion.

**Later coverage**

| Contest | What it needs beyond PR 2 |
| --- | --- |
| **3 to 5 prototypes** | More folders. Add spotting a difference, a pair that talks, and a timed press. |
| **Duels, Star Challenges, Heists for a star** | Two sides chosen by the board. The result goes to [`carryOnEncounter`](../../src/engine/encounters.ts#L364) or [`simulateContest`'s caller](../../src/engine/powers.ts#L260). |
| **Solo** | One player against a target, standard or hard |
| **Spectator odds** | Real skills replace Q381 A's labels. Q366 B stays. **First a rule for bets when a game restarts.** |
| **Survival** | Every team passes or fails by itself |
| **Casino** | Fixed chances, so its games mostly show a result. Q365 B stays. |
| **Finale, awards, sudden death, starter guide** | The last game is already for everyone. The rest is board work. Sudden death needs a game without ties. |

## Questions for Steve

Q400 and Q401 are the next unused numbers. Neither blocks PR 1.

**Q400 · What if nobody scores?** Example: all four get every parcel wrong, so everyone ties at zero.

- **A · Nobody wins (recommended).** No coins this round, and the TV says so. The original game pays nothing if nobody taps, but if everyone takes part and scores zero, all share first place. It changes one rule in the code, which always expects a winner today. *Objection:* a round without a prize can feel flat.
- **B · Everyone ties and wins.** Every team gets 4 coins. *Objection:* pays for nothing, and makes stars a little easier to afford.
- **C · Play it again.** *Objection:* can take forever, and nobody enjoyed it the first time.

**Q401 · What if you go on without a missing player?** Example: Cy has passed 5 gates, the phone dies, and you press "Go on without Cy".

- **A · Cy keeps the 5 gates (recommended).** Cy can still win if Ben does worse. It keeps what was already done, as the match does elsewhere. *Objection:* someone well ahead could leave on purpose.
- **B · Cy's result is void.** Red can't win this round. *Objection:* hard on Red for a flat battery.
- **C · You can only wait or restart.** *Objection:* a phone that never returns holds up everyone.

**Also yours to approve, as they touch agreed rules:** tied sides share the win in the odds (Q366 B). Nothing here needs a new package, service or network change.

## Risks

- **PR 2 touches the heart of the match.** That is why it brings no game and gets the most tests.
- **"Independent" is only shown for two tiny games so far.** The rehearsal is the real test.
- **Pretend players can't judge** whether a game is fun, readable or fair.
- **The twin test only covers secrets that the author lists.** Reviewers should compare that list with the game's state.
- **With two games, a match repeats them a lot.** In a ten-round match, six rounds are for everyone, and Parcel Recall would fill all six.
- **Fast input over real Wi-Fi is untested.** So is loading a game on an older phone.

## What I checked

| Kind | What |
| --- | --- |
| **Read** | The files linked here, at `6a2baa5` |
| **Tried in a throwaway copy** | Finding games in every tool, both merge orders, removal, clashes, imports, planted secrets, styles, tests, and the conflict with today's list. Vite 8.3.1, esbuild 0.28.2, Vitest 5.0.2, Node 26.10. |
| **Run on paper** | Both examples against the contract, with their refusals, the twin comparison, and prizes and picks through today's code. This was a small script, not a server. |
| **Measured** | Time per input and size of updates, on this laptop with no phones |
| **Assumed** | Load on real Wi-Fi, the 3, 1 and 5 seconds, and 20 messages a second |
| **Not run** | The full test suites, as only this file changed. Anything on a phone. The rehearsal. Any part of the live round, because it doesn't exist yet. |

**Failures and reruns.** My first trial build of the server failed because of a mistake in my shell script, and the type check rejected the trial script because it was plain JavaScript. Both worked after I corrected them. The first import guard missed one game importing another, so check 1 above follows the imports instead.

**For the next authorised docs update:** record Q399 A with its reasons, correct the "Q399 open" and "awaiting review" wording, and keep both agents' separate test reports for [PR #19](https://github.com/skotevski/secret-santa-game/pull/19).
