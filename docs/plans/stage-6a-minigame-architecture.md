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

**Status.** Steve approved this design work directly in Claude's session on 30 December 2026. **When this was written, nothing here was built.** The code was read at `6a2baa5`. New names and commands are proposals and marked as such. "Tried" means in a throwaway copy on the laptop on 30 December 2026, now outside the project.

> **Update, 30 December 2026: PR 1, the kit, is built in this same pull request.** Steve asked for that directly in Claude's session. The rest is still a proposal, and each part needs its own go-ahead. The text below is the agreed design, unchanged. To make a game, read the [guide](../game-kit.md).
>
> Built differently from the plan:
>
> - **`game:check -- <id> --since <commit>`** checks that a game's pull request changes only its own folder. The plan left open how.
> - **The first check of imports** reads the paths in every file instead of following them from the entry files. So it also finds an import that only names a type, or that nothing uses. The second check still looks at the finished files.
> - **What the two screens are given** is a first version until PR 2B connects them.
> - **Computer players try to win.** Astra passed this on as Steve's wish [on the pull request](https://github.com/skotevski/secret-santa-game/pull/21#issuecomment-8228331463). They see only their own phone, the TV, the time and their own memory. So `bots.ts` may no longer import the rules, which the table below still allows.
> - **Checks of the reconnect snapshot, the public log and printed messages** wait for PR 2A and 2B, because no live round exists yet.
>
> **Added to PR 2B, from the same comment:** with `game:play`, one person chooses a seat, scans once, plays against computer players, sees the result and can play again without touching the computer players. In a game with one player per team, the chosen seat is the one that plays. Several people must be able to play too. Three limits:
>
> - A computer player forgets what it saw if the laptop restarts in the middle of a game. That is fine for trying a game alone, where the game starts again.
> - Dragging, as in Ribbon Run, needs PR 4. Until then `game:play` can only run games with single answers.
> - Computer players can't talk. Games that need it still need a second person.

> **Update: PR 2A, the round engine, is built** in [its own pull request](https://github.com/skotevski/secret-santa-game/pull/22), to [this assignment](stage-6a-round-engine.md). Steve approved Q402 A with it. The [handoff](../handoff.md#stage-6a--round-engine--merged) has the outcome. Built differently from the plan:
>
> - **A move that is sent again** also waits for the end of its millisecond. Otherwise its answer could depend on when the first one was saved.
> - **Left-out players stay in `sides`,** and the game hears of them through `away` at GO. The match removes their score.
> - **Saves that can't be opened** move to a folder of their own, so older versions of the game leave them alone too.

> **Update: PR 2B, the screens and `game:play`, is built** in [its own pull request](https://github.com/skotevski/secret-santa-game/pull/23), to [this assignment](stage-6a-minigame-screens.md). The [handoff](../handoff.md#stage-6a--minigame-screens-and-gameplay--built-awaiting-review) has the outcome. Built differently from the plan:
>
> - **`game:play` starts a small server program of its own,** so the ordinary one has no way to force a game or a seat.
> - **Two people in one team take turns** in a game with one player per team. The plan only covered one person.
> - **Phones also hear whether a move is still on its way** (`sending`), and `view` is null once there is a result.

## The short version

**Recommendation.** Each game is one folder. A small script finds the folders every time anything is built or tested, so nobody keeps a list. The game decides what happens and who won. The match does everything else: choosing players, time, pauses, saving and paying.

**It holds up in a first trial.** Two tiny games from the same starting commit merged in both orders without a conflict, and gave the same files. Today's way, adding a line to one shared list, gave a conflict.

**What you would approve next:** only **PR 1**, the kit. It changes nothing in a match. The other [pull requests](#the-pull-requests) and the [questions](#questions-for-steve) can follow later. The first game that friends can play is PR 3.

## From a blank folder to phones and TV

*Every `game:` command is proposed. Which PR brings which command is in [the table](#the-pull-requests).*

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
  server/            more rules or question lists (optional) laptop only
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
  winners: number[] | 'none'; // places in `sides`. More than one is a tie. 'none' must be said outright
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
  /** The host went on without this player, or they came back. Never undo what they did, and never wait for them. */
  away(state: State, player: string, gone: boolean, t: number): State;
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
- **`away`** says that the host went on without someone, or that they are back. The game keeps what they did, gives them nothing new, and stops waiting for them.
- **No winner must be said outright,** with `'none'`. An empty list is a mistake. The match never guesses from a zero, because zero can be the best score in another game.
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
| 9.1 s | Ana sends `3 0 1 2 2` | Ana's phone: Ana's own answer. TV: `done: ["Ana"]`. Nobody else gets what Ana sent. |
| 9.2 s | Ana sends another order | Refused: `already_sent`. The first one stands. |
| 10.2 s | Cy sends `3 1 1 3 2` | TV: `done: ["Ana", "Cy"]` |
| 11.0 s | Dot's phone drops out | The clock stops for everyone. Dot returns and still has an empty answer to fill in. The hidden order stays the same. |
| | *If Dot doesn't return:* the host goes on without Dot | Dot has no answer and no score. The round no longer waits for Dot. |
| 12.7 s | Dot has sent, and Ben sends last | Everyone is done, so the result is locked. Then all answers appear at once. |

**Prize.** Ana 5, Ben 5, Dot 4, Cy 3. Ana and Ben tie, so Red and Blue each get 4 coins: 15 → 19 for both. **If Ana and Cy had tied instead,** Red would get 4 coins once, not 8. I ran both through today's `settleGame`.

## Example B · Ribbon Run

A marker follows your finger from side to side. Eight gates pass, one every two seconds, for all runners at the same time. Most gates win.

**Round 4, one player per team.** Everyone played round 1. Rounds 2 and 3 had one player per team: Ana twice for Red, then Ben and Dot once each for Blue. So Cy has missed two games in a row and goes first for Red. Ben and Dot have both played twice, but Ben has waited longer. That gives Ben 2 chances in 3, and Ben gets picked. Ana and Dot watch.

| Time | What happens | What the screens get |
| --- | --- | --- |
| Before | Cy and Ben press Ready | Ana's and Dot's phones: "Cy runs for Red". They have no controls. |
| 6.0 s | Cy's marker is at 0.40, the middle of gate 3 | TV, both runners and both spectators: every gate and marker. Nothing here is secret. |
| 6.0 s | A repeated position from 5.9 s arrives | Ignored. A message the match already has is confirmed again and not counted twice. |
| 6.1 s | Cy's phone claims position 7 | Refused: `off_the_track` |
| 8.0 s | Ben's positions arrive 0.4 s late | They count at the time Ben moved. A gate waits one second for late positions before it is settled. |
| 9.0 s | Dot's phone, a spectator, drops out | Nothing stops |
| 11.0 s | Cy's phone drops out | Play stops for both. After Cy is back: 3, 2, 1, and on from the same moment. |
| | *If Cy doesn't return:* the host goes on without Cy | Cy keeps the gates so far and misses the rest. With 5 gates, Cy still beats Ben's 4. |
| 17.0 s | All gates are settled | Cy 7, Ben 6 |

**Prize.** Red gets 4 coins, Blue nothing. In a tie, both teams would get 4. If nobody passes a gate, nobody wins. A phone that claims to jump across the whole track only moves as far as a finger could. A gate only counts with a position from the last quarter second before it, so a silent phone earns nothing for long.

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
| `game.ts` | The kit's types only. It holds plain values and no code, because phones may get all of it. |
| `shared.ts` | The kit's types only. Shapes and fixed numbers, never an answer. |
| `server.ts` | Its own `shared.ts` and `server/` files, and the kit's server half. Not `game.ts`, no engine, no Node, no screens. |
| `Phone.tsx`, `Tv.tsx` | Its own `game.ts`, `shared.ts`, styles and assets, React, and the kit's screen half |
| `bots.ts`, tests | Anything in the folder. Never part of the game itself. |
| Any file | Nothing from another game |

**Four checks**

1. **Imports**, by following them from each entry file. Tried: it caught another game, the engine, Node and the rules.
2. **The finished files.** The build lists everything that went into the screens and stops if a laptop file is among them. Tried with a planted answer: once a screen imported the rules, the build failed. Otherwise the answer was in no public file, and the ordinary picture was there.
3. **What is sent.** Three separate views, for the TV, a player and a spectator. The match has no way to send the whole state. The **twin test** compares two games that differ only in something **not shown yet at that moment**. Every screen must be identical.
   - **At 2.0 s,** changing the fourth or fifth parcel must change nothing on any screen.
   - **Control:** changing the third parcel, which is showing, must change the TV and no phone. Without this, a blank TV would pass.
   - **After Cy has sent,** changing Cy's answer must change only Cy's phone, until the result.
   - Tried on paper with Parcel Recall. The author lists each secret and when it is revealed.
4. **Where else it could leak.** The shared tests also look at the snapshot after a reconnect, the public log, refusals and the server's printed messages. All get only the round, the title and, at the end, the result.

**Two limits**

- **The TV page knows what it shows.** It gets each parcel only when that parcel is due, never the whole order in advance.
- **Don't use the development server for real play.** `npm run dev:greybox` gives any phone the source files, rules included. I checked this: the rules came back with `200`. The built server answered `404`. So `game:play` always uses the built version.

**Styles.** Class and animation names get the game's name in front, so two games can both have a `.card`. An ordinary rule such as `button { … }` still changes the whole app. I tried that too, so the check refuses rules without a class from the game.

## One round, step by step

Today [`playScheduledGame`](../../src/engine/match.ts#L1216) picks players, makes up a winner and pays, all in one step. **The split:** the pick moves to the start, the payment to the end, and a new phase called `contest` goes between them. [`finishRound`](../../src/engine/match.ts#L1242) still starts the next round.

| Stage | Who can act | Clock | Saved | Next |
| --- | --- | --- | --- | --- |
| **Pick** | Nobody. From PR 6: any teammate names a player. | None | Game, players, sides, attempt 1 | Brief |
| **Brief** | Players: Ready, once the game has loaded. Host: go on without someone who is missing or can't load it. | None | Who is ready, who is left out | Countdown |
| **Countdown** | Nobody | 3 s | Start | Live |
| **Live** | Players only. Host: pause. | The game's length, plus 1 s for late messages | Every accepted input | Locked |
| **Locked** | Host: skip the show | 5 s | The outcome. **No coins yet.** | Paid |
| **Paid** | Host: continue | 12 s, as today | Result, attendance and coins, all in one step | Next round |

- **Nobody starts a scored round without the game on their phone.** The host can wait or go on without that person. They then have no score and haven't played, so they still count as waiting.
- **Coins move only after the reveal,** so no phone can give the result away through a wallet.
- The 3, 1 and 5 seconds are proposals.

### Settling a round once

[`settleGame`](../../src/engine/foundation/games.ts#L79) refuses a round without a winner today. Its only guard against doing something twice is the payment. **So the round gets its own record,** `scheduled/4`, whether or not anyone is paid. Result, attendance, coins and this record are saved together. If the record exists, everything is refused as `already_settled`.

**Attendance** counts once for everyone who was in the game at GO, including somebody who dropped out later.

| Best score | Red (Ana, Cy) | Blue (Ben, Dot) | Last round of the match |
| --- | --- | --- | --- |
| Ana and Ben | 4 | 4 | 6 and 6 |
| Ana and Cy | 4, once | 0 | 6, once |
| Nobody | 0 | 0 | 0 and 0 |

**No winner:** the TV says "No winner. Nobody got a parcel in the right place." and shows the answer. Phones say "No winner this round. No coins." Then the match goes on as usual, with no replay.

**Void** is different from no winner. It only exists after two game failures (Q403). The round's record says `void` and is saved once, so a crash or reconnect can't undo or repeat it. No coins, no attendance, and nothing for the odds. The TV says "This game broke, so the round doesn't count."

### What the match refuses

Every message says which attempt and which **stretch** it belongs to, plus its own number: round 4, attempt 1, stretch 2, message 57. A stretch ends at each pause, and numbers start again at 1.

| Message | Answer |
| --- | --- |
| Someone who isn't playing | `not_playing` |
| An earlier attempt, or from before a pause | `stale`. The phone throws it away. |
| Already saved | Confirmed again with the same answer, never counted twice |
| A number that skips one | "Send 56 first." So a confirmation never covers a message that got lost. |
| Arrived over 1 s after the moment it claims, or claims over 0.3 s in the future | `too_late` or `invalid_time`. Chance uses [the same limits](../../src/shared/chance.ts#L15). |
| Claims a moment after the end | `after_end` |
| More than 20 a second, or over 500 characters | Not taken, and the number stays free. The phone slows down. |

### Two clocks and one order

**Each message has two times:** when the player says it happened, and when the laptop received it. The laptop writes down the second one at once. **The claimed time decides what the move does. The received time decides whether it was in time.** Neither depends on when it gets saved.

**The order is always the same:**

1. Messages in the order received. If two have the same millisecond: by player id, then by number.
2. Before each message, everything that was due in an **earlier** millisecond, such as a gate closing.
3. In the same millisecond: messages first, then what is due, then a pause, "go on without" or restart.
4. When the game is finished, or 1 s after its time is up, the outcome locks. Anything later in the order is refused as `locked`.

**A batch only covers milliseconds that are completely over.** A batch closed at 9.000 s covers everything up to 8.999. What arrives at 9.000 waits for the next batch, together with the gate that closes at 9.000. So it never matters whether the batch or the message came first within that millisecond.

- **Received times never go backwards,** and nothing is stamped into a millisecond that a batch has covered.
- **A pause** at 9.000 stops the clock at 9.000. Its batch closes as soon as that millisecond is over. Messages from 9.000 still count, later ones are `stale`. After the pause, the clock goes on at 9.001.
- **A failed save** covers nothing. The next batch starts from the same place, with the same received times.
- **Saving fails for 1 s:** the round clock stops at exactly that moment, even if it takes minutes to fix. No gate closes meanwhile. The first save that works ends there and pauses the game.

**This needs one exception in today's code.** [`apply`](../../src/engine/match.ts#L177) settles a passed deadline *before* the command that follows it. In a live game, only batches may move the clock, or the case below would go wrong.

**Each batch goes through four steps:** try it on a copy, save the line, make the copy live, confirm to the phones. The line holds the batch's end time, every message with both times and its number, and what came last. The saved state holds each player's last number and the refusals of this stretch. Replaying the lines gives exactly the same game.

**Traces.** Gate 4 is at 8.0 s and closes at 9.0 s. Cy's phone sends the position of 7.99 s.

| Case | What happens |
| --- | --- |
| **Received at 8.98, batch at 9.05** | The message goes first, then the gate closes at 9.0. Cy passes. |
| **The confirmation gets lost,** and the phone sends it again at 9.10 | Confirmed again. Still four gates settled, not five. |
| **Paused at 9.20,** and a message from before arrives | `stale`. Messages received before the pause are already in its line. |
| **Saving fails at 8.99 and 9.09, and works at 9.19** | Nothing changes in between, and the gate stays open. Then the message received at 8.98 still goes before the gate at 9.0. Cy passes, once. |
| **A position of 8.000 is received at 9.000,** and a batch closes in that same millisecond | It counts, whichever came first. The gate closes right after it. |
| **Received at 9.01** | The gate has closed, and the message is over 1 s old: `too_late` |

I ran these six on paper. I also made 40 streams of messages, with 596 messages arriving in the very millisecond a gate closes. Each was cut into batches in 50 random ways, also between two messages of the same millisecond, with failed saves. Thirty of the streams had a pause. **All 2,000 runs gave the same gates and finish time as one single batch,** and replaying the saved lines gave the same game. The first version of this rule failed the same test: 164 of 400 runs differed. A five-minute save outage ended exactly like a pause at its cutoff. PR 2A and PR 4 should each include these as tests.

**What counts as safe**

- **Confirmed means saved.** It survives a crash of the server program.
- **Not confirmed can be lost.** Normally that is a tenth of a second of movement. It can be longer after a slow moment, failed saves or a bad connection.
- **Not covered:** power loss. The save goes to the system, not straight to the disk. That is true today as well.
- **After a crash** the game continues, paused, from the last saved moment. The clock is saved at least once a second while saving works.

### Saving fast input

A single answer closes a batch by itself, at once. PR 4 adds fast input: **collect for a tenth of a second, then close the batch.** It is the same line and the same order, so only the timing of batches is new. The server already has that beat ([`TICK_MS`](../../src/server/room.ts#L75)). A phone shows its own movement at once.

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
| **A save fails** | Nothing changes and nothing is confirmed. The messages wait with their times. After one second, the round clock stops there, the server takes no new messages and the TV tells the host. The first save that works, even minutes later, pauses the game at that moment. |
| **A player drops out** | Everything stops (Q330 A). The host waits, restarts, or goes on without them ([Q401](#questions-for-steve)). |
| **A phone goes silent** | The server only notices a lost connection after up to [10 s](../../src/server/app.ts#L49), which would cost several gates. So phones send a small sign of life four times a second during live play. After 1 s of silence, the player counts as missing. |
| **A player returns after the host went on** | They can play again from that moment. Nothing is filled in for the time away. An answer they had sent still counts. |
| **A spectator drops out** | Nothing stops |
| **They come back** | The phone gets its current view, the last confirmed number and the time left. Nothing is drawn again. |
| **Crash just before paying** | The locked result is saved. The match returns paused. After **Continue**, the show ends and the prize is paid once. |
| **Crash just after paying** | The match returns to the result, with the coins already there. A second attempt is refused as `already_settled`. |
| **The host restarts the game** (Q336 D) | Only before the result is locked. Attempt 1 is void and keeps no scores. Attempt 2 has the same game, players and prize. Parcel Recall gets a new order, Ribbon Run the same gates. |
| **The game itself has a bug** | The match stays as last saved, records a **game failure** for this attempt, and pauses. The host can restart it. After a second failure, the host can also end the round without a result ([Q403](#questions-for-steve)). |
| **The server restarts** | Never a new draw, and never a restart by itself |

**What counts as a game failure:** only an error in the game's own rules, or an outcome that breaks the contract. A refused message, a lost connection, silence, a failed save or a bad score never counts.

**A host can't swap a game for a simulated result.** Otherwise a bad score could be replaced after seeing it.

**While play is stopped,** every screen covers the game. Otherwise a pause would give extra time to look at a parcel.

**Nothing restarts automatically.** The brief on motion proposed that for lost readings. It isn't part of this design.

## Choosing games, and keeping old matches safe

**Choosing.** Today's plan still decides which rounds are for everyone (60%, and always the last). New is which game fills each round: one that fits, not used yet if possible, otherwise the one used longest ago (Q301). Candidates are always sorted by id, letter by letter, before anything is drawn. The choice uses its own random numbers, so dice, stars and shops stay as they are. It is saved before anyone sees it.

**If no real game fits,** the round is simulated as today, and says so. When the match starts, the TV tells the host: "6 of 10 round games are real. 4 are simulated, because no game for one player per team is ready." This is decided before the round, never after play. A development flag, `--simulate-games` (proposed), simulates all of them. The party-ready version should refuse to start with simulated rounds.

### What a match remembers

- **In the first line of its save file,** from the moment the room opens: every game it may use, sorted by id. For each: `id`, `kit`, `rules`, `formats`, `players`, `controls`, `seconds`, `restart`, `skill` and a **fingerprint**. Also which games the host switched off, and the version of the code.
- **In the saved state:** the game of each round so far, the attempt, and where each random sequence stands. Each attempt has its own sequence, named after round and attempt. Reconnecting reads nothing from it.

**The fingerprint** is calculated at every build from the text of `server.ts`, every file it imports (also from the kit), and the values above. **If any of it changes, the fingerprint changes,** even for a scoring rule that no test ever reaches. Nobody has to remember anything. The `rules` number is only for people, so a message can say "Parcel Recall 2".

| Change | A saved match | A new match |
| --- | --- | --- |
| A game is added | Opens, and never uses it | Can use it |
| Only the look: `Phone.tsx`, `Tv.tsx`, styles, assets | Opens | New look |
| Title, how to play, or `status` | Opens | New text, or no longer chosen |
| Rules, or a kit file that they use | **Isn't opened** | New rules |
| Formats, players, length or skill | **Isn't opened** | New choice |
| A folder is removed | **Isn't opened** | Can't choose it |

- **"Isn't opened"** means: the file stays, a new room opens, and the message names the game and the code version that can still open it.
- **It is strict on purpose.** Even tidying up a rules file closes old matches. A party match lasts one evening, so that is a fair price.
- **Why the look is safe:** screens only draw the views that the rules give them. They can't decide anything, and replaying a match never runs them. That is also why `server.ts` may not import `game.ts`, where the title is.
- **The match engine gets this list handed to it,** as it gets the seed today. It never looks in the folders itself.
- **Tried in the throwaway copy:** a changed style, screen and title kept the fingerprint. One added rule that nothing uses changed it. Windows line endings didn't matter.
- **Checks for PR 1 and 2A:** each row of the table, once with an old match and once with a new one.

**Taking back a game safely.** Set `status: 'draft'` and leave the folder. New matches don't choose it, and saved ones can finish. Delete the folder later, once no saved match needs it.

**Other effects**

- **Save version.** PR 2A changes what a match saves, so `greybox-18` becomes `greybox-19`. As with earlier stages, older matches then aren't opened and their files are kept. **Adding games never changes the version.**
- **An existing weak spot.** Only the newest five save files are kept. So after five more rooms, a match that couldn't be opened is deleted. PR 2A should leave such files out of that count.
- **Untouched:** the original game, Lantern Bay, Tap Frenzy, Number Guess, the current kit commands and all studies.

**One change to the odds** needs your approval: ties, in [Q402](#questions-for-steve).

## What today's code gives us

| Today | Keep | Change |
| --- | --- | --- |
| [Generator](../../scripts/new-minigame.ts), [runner](../../scripts/minigame.ts) | The idea and the friendly messages | They write three files in three folders, and load a test file by name. The new ones use one folder. |
| [Tester](../../scripts/minigameBench.ts) | Same seed gives the same game, plain data, nonsense input, a missing player, 3 to 10 players with both layouts | It knows no privacy, two sides, one per team, pauses, repeats or restore. PR 1 and 2A add those. |
| [Game contract](../../src/engine/minigames/types.ts) | Rules without side effects, separate views | It exposes the real time, one public view for everyone, and match rules |
| [Two hand-kept lists](../../src/engine/minigames/registry.ts), [the other](../../src/client/minigames/index.tsx) | For the original game only | They caused the conflict in my trial |
| [Scoring](../../src/engine/minigames/scoring.ts) | For the original game only | It averages teams and pays by place. The board pays each winning team one prize. |
| [Tap Frenzy](../../src/engine/minigames/tapFrenzy.ts) | Instant feedback, then a report five times a second. A limit on what is humanly possible. | Copied as an idea, not as code |
| [Shared clock](../../src/client/clock.ts), [saving first](../../src/engine/match.ts#L189), [holding a clock](../../src/engine/play.ts#L432) | Used as they are | The game's clock joins them |
| [Scripts](../../package.json), [Vite and Vitest](../../vite.config.ts), [TypeScript](../../tsconfig.json) | One Vite build for the screens, one esbuild file for the server | PR 1 runs the finder before each, adds the tests inside game folders, and type-checks `scripts/games.ts` too |
| [Simulated results](../../src/engine/simulatedGames.ts), [match state](../../src/shared/match.ts) | Used when no real game fits | The winning side becomes a list of sides, which can be empty. The public result says which game it was, and whether it was simulated. |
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
| `npm run game:list` | Your game, its formats and its fingerprint |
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

*For later, as PR 7. Not run, and it needs your approval.* Two fresh agents build two **new** games, not the examples. Run everything from the project folder. `game-a` and `game-b` stand for the real ids.

**1. Build, at the same time.** Save this as `start.sh` outside the project, put in the two ids, and run it with `bash start.sh`. It freezes the kit at the current `main`.

```sh
set -euo pipefail
A=game-a B=game-b
REPO=$(git rev-parse --show-toplevel)
KIT=$(git rev-parse --verify 'origin/main^{commit}')
WORK=$(mktemp -d)
for G in "$A" "$B"; do git worktree add "$WORK/$G" -b "game/$G" "$KIT"; done
printf '%s=%q\n' A "$A" B "$B" REPO "$REPO" KIT "$KIT" WORK "$WORK" > "$WORK/vars"
echo "$WORK/vars"
```

Each agent runs the commands from its assignment in its own folder, with ports 4101 and 4102. Both servers stay up together, and each QR code opens its own game. Test results go to `test-results/<id>-<port>/`. At the end, both agents commit their work.

**2. Check, merge both ways, remove one, copy one.** Save this as `check.sh` and run it with `bash check.sh <the vars file that start.sh printed>`. It stops at the first surprise. Only `PASSED` counts.

```sh
set -euo pipefail
. "$1"
fail() { echo "FAIL: $*" >&2; exit 1; }

# Each game alone
for G in "$A" "$B"; do
  cd "$WORK/$G"
  [ "$(git branch --show-current)" = "game/$G" ] || fail "$G is on another branch"
  [ -z "$(git status --porcelain)" ] || fail "$G has uncommitted files"
  git merge-base --is-ancestor "$KIT" HEAD || fail "$G didn't start from the kit commit"
  [ -f "src/minigames/$G/game.ts" ] || fail "$G has no game"
  OUTSIDE=$(git diff --name-only "$KIT" HEAD -- . ":(exclude)src/minigames/$G/")
  [ -z "$OUTSIDE" ] || fail "$G changed shared files: $OUTSIDE"
  npm run game:check -- "$G"
done

# Both orders
merge() {
  git clone -q "$REPO" "$WORK/$1"
  cd "$WORK/$1"
  git switch -qc "$1" "$KIT"
  git merge -q --no-edit "origin/game/$2"
  git merge -q --no-edit "origin/game/$3"
  for G in "$A" "$B"; do
    git merge-base --is-ancestor "$(git -C "$WORK/$G" rev-parse HEAD)" HEAD || fail "$1 is missing $G"
  done
  git rev-parse 'HEAD^{tree}' > "$WORK/$1.tree"
  npm ci
  npm run game:check
  for N in 1 2; do npm run --silent game:list -- --seed 4242 --players 4 --rounds 10 > "$WORK/$1.list$N"; done
  for G in "$A" "$B"; do grep -qF "$G" "$WORK/$1.list1" || fail "$1 doesn't list $G"; done
  cmp "$WORK/$1.list1" "$WORK/$1.list2" || fail "the same seed chose differently"
}
merge both-ab "$A" "$B"
merge both-ba "$B" "$A"
cmp "$WORK/both-ab.tree" "$WORK/both-ba.tree" || fail "the order changed the files"
cmp "$WORK/both-ab.list1" "$WORK/both-ba.list1" || fail "the order changed the games"

# Without one game
git clone -q "$WORK/both-ab" "$WORK/one"
cd "$WORK/one"
git rm -rq "src/minigames/$A"
npm ci
npm run game:check -- "$B"
npm run build
npm run --silent game:list > "$WORK/one.list"
grep -qF "$B" "$WORK/one.list" || fail "$B is gone too"
if grep -qF "$A" "$WORK/one.list"; then fail "$A is still listed"; fi

# The same game twice
git clone -q "$WORK/both-ba" "$WORK/twice"
cd "$WORK/twice"
npm ci
npm run game:check
cp -R "src/minigames/$A" "src/minigames/$A-copy"
[ -f "src/minigames/$A-copy/game.ts" ] || fail "the copy didn't work"
if npm run game:check > "$WORK/twice.log" 2>&1; then fail "the same game twice was accepted"; fi
grep -qF "src/minigames/$A-copy: uses the same id as src/minigames/$A" "$WORK/twice.log" || fail "it stopped for another reason"

echo "PASSED"
```

`game:list --seed` (proposed) prints ids, formats, fingerprints and the game chosen for each round.

**The script has to fail when it should.** I ran it with two tiny games and a stand-in for `npm`:

| Situation | Result |
| --- | --- |
| Everything fine | `PASSED` |
| A game also changed `package.json` | Stops, and names the file |
| Uncommitted file, or no game committed | Stops |
| Branch deleted, or missing when merging | Stops |
| `game:check` fails for any reason | Stops |
| The copied game is accepted | Stops |
| The copied game is refused, but for another reason | Stops |
| The same seed chooses differently | Stops |

**3. Break a test on purpose.** In a copy, break one of each game's own tests. `game:check` must fail and name it.

**4. Play each game inside a match.** In `both-ab` and in `both-ba`, once for each game:

```sh
npm run game:play -- <id> --in-match --players 4 --bots 3 --port 4103
```

`--in-match` (proposed) forces that game at the end of a round, then returns to the board. Each time: reconnect a phone, stop and start the server, and check for one payment. In `one`, play the game that is left. Then run the full [checks](../../AGENTS.md#verify-and-hand-off) in both copies, browser tests alone.

| Must be true | Fails if |
| --- | --- |
| Both copies have the same files, list and choices | Anything differs |
| Each game plays a round in the match, with TV and phone screens | A blank or broken screen |
| Privacy, reconnect, crash and restart pass for both | One leak, or one lost or doubled prize |
| Without one game, the other still builds and plays | Any leftover |
| A copied game stops the check with a message that names both folders | It passes |
| 3 to 10 players, both layouts at 7 and 9. 11 stays in simulation. | A group that can't play |
| **Nobody edited a shared file, repaired a merge or coached an agent** | **Any of these. Then the test has failed, however well the games work.** |

**Before inviting parallel work:** steps 1 to 4 pass. **Kept separate:** your own test with real phones, and the Q357 D test with an independent developer after several games exist.

## The pull requests

**Recommendation:** approve only PR 1 now. Each later one gets its own go-ahead.

| PR | Adds | Authors can now use | Still simulated | Accepted when |
| --- | --- | --- | --- | --- |
| **1 · Kit** | Contract, finding games, fingerprints, import and secret checks, guide | `game:new`, `game:check`, `game:list` | Everything. No effect on matches or saves. | A test-only game passes, and every mistake in the tables above is caught |
| **2A · Round engine** | The `contest` phase, order of messages, saving, recovery, restart, settling once, automatic pick. Single answers only. | `game:list --seed` | Everything, as no game is ready | All cases under [Two clocks and one order](#two-clocks-and-one-order), [Settling a round once](#settling-a-round-once) and [When something goes wrong](#when-something-goes-wrong) pass without any screen, for everyone and for one per team |
| **2B · Screens** | Messages, phone and TV, reconnect, signs of life, on the same engine | `game:play`, `--in-match` | Everything | A test-only game with one answer runs in browsers, with privacy, reconnect and a server restart |
| **3 · Parcel Recall** | One folder | | Rounds with one player per team | Four real phones, one full round |
| **4 · Fast input** | Batches of a tenth of a second, a small live view | Moving controls | As before | The random cuts, and a load test with scripted players |
| **5 · Ribbon Run** | One folder | | Encounters and casino | Four real phones, and Q362 C as described below |
| **6 · Choose and practise** | A team names its player for half of these rounds, and practice rounds | Practice content | As before | Anyone in the team can name. A missing teammate, and a repeated or late name, are tested. Practice pays and records nothing. |
| **7 · Rehearsal** | Two new games by two agents | | As before | The table above |

- **Until PR 6,** the match picks the player in every one-per-team round, as today.
- **How to undo:** PR 1, 2B, 4 and 6: revert. PR 3, 5 and 7: [set the game to draft](#what-a-match-remembers), don't delete it. PR 2A: revert, but keep the fix that protects old save files. Matches in a newer save version then stay closed, and their files stay.
- **PR 6 changes what a match saves,** so it needs its own save version.
- **Q362 C is three separate things:** four real phones, ten scripted players together, and extra connections above ten only to find the limit. Above ten is a load test, not a bigger match.
- **Counting towards 3 to 5 prototypes:** Parcel Recall and Ribbon Run are two. The two rehearsal games make four, if they pass review and you like them. Otherwise they are thrown away and don't count.

**Later kit work, only when a game needs it:** shared buttons and timers, two-sided formats, switching off single games, and motion.

**Later coverage**

| Contest | What it needs beyond PR 2B |
| --- | --- |
| **3 to 5 prototypes** | More folders. For the rehearsal: spotting a difference, and a pair that talks. |
| **Duels, Star Challenges, Heists for a star** | Two sides chosen by the board. The result goes to [`carryOnEncounter`](../../src/engine/encounters.ts#L364) or [`simulateContest`'s caller](../../src/engine/powers.ts#L260). |
| **Solo** | One player against a target, standard or hard |
| **Spectator odds** | Real skills replace Q381 A's labels. Q366 B stays. **First a rule for bets when a game restarts.** |
| **Survival** | Every team passes or fails by itself |
| **Casino** | Fixed chances, so its games mostly show a result. Q365 B stays. |
| **Finale, awards, sudden death, starter guide** | The last game is already for everyone. The rest is board work. Sudden death needs a game without ties. |

## Questions for Steve

None of these blocks PR 1. Q400, Q401 and Q403 are needed for PR 2A, and Q402 before the first real game.

| Question | Status |
| --- | --- |
| **Q400, Q401, Q403** | **Decided by Astra for this design: A.** Astra did so under your delegation of ordinary product questions, [here](https://github.com/skotevski/secret-santa-game/pull/21#issuecomment-8214003432) and [here](https://github.com/skotevski/secret-santa-game/pull/21#issuecomment-8214333800). You haven't confirmed them yourself, and you can overrule each one. |
| **Q402** | **You approved A** with [PR 2A](https://github.com/skotevski/secret-santa-game/pull/22). |

**Q400 · What if nobody scores?** Example: all four get every parcel wrong.

- **A · Nobody wins (chosen).** No coins, "No winner" on the TV, and the match goes on. Each game says itself when this applies. The original game pays nothing if nobody taps, but if everyone takes part and scores zero, all share first place. *Objection:* a round without a prize can feel flat.
- **B · Everyone ties and wins.** Every team gets 4 coins. *Objection:* pays for nothing, and makes stars a little easier to afford.
- **C · Play it again.** *Objection:* can take forever, and nobody enjoyed it the first time.

**Q401 · What if you go on without a missing player?** Example: Cy has passed 5 gates, the phone dies, and you press "Go on without Cy". Only for round games.

- **A · Cy keeps the 5 gates (chosen).** Cy misses the rest, but still beats Ben's 4. A sent answer also counts. *Objection:* someone well ahead could leave on purpose.
- **B · Cy's result is void.** Red can't win this round. *Objection:* hard on Red for a flat battery.
- **C · You can only wait or restart.** *Objection:* a phone that never returns holds up everyone.

**Q402 · How does a tie count in the spectator odds?** This adds to Q366 B. It never changes the prizes. Example with four people, each playing for themselves. Today a win counts +0.75 there and a loss −0.25.

- **A · Tied winners share one win (recommended).** Ana and Ben each get half: +0.25. Cy and Dot: −0.25. Rounds without a winner don't count at all. *Objection:* a tied win looks weaker than it felt.
- **B · Leave tied rounds out.** *Objection:* games with many ties would teach the odds nothing.
- **C · Every tied winner counts as a full win.** *Objection:* games with many ties would make everyone look good.

**Q403 · What if a game breaks, and breaks again after a restart?** Example: a bug in the scoring stops Parcel Recall twice.

- **A · The host can end the round without a result (chosen).** The button appears only after two recorded game failures in the same round, with a restart in between. No coins, no attendance and nothing for the odds. So a broken game can't end the evening, and nobody can use this to escape a bad score. *Objection:* someone who was ahead gets nothing.
- **B · Play another game for the same prize.** *Objection:* changes the game after people have seen it, which the restart rule (Q336 D) doesn't allow today.
- **C · Only restarting is possible.** *Objection:* one bug can end the whole match.

Nothing here needs a new package, service or network change.

## Risks

- **PR 2A touches the heart of the match.** That is why it brings no game and no screens, and gets the most tests.
- **A second of silence may be too strict.** On weak Wi-Fi, the game could stop too often. PR 2B should measure it.
- **"Independent" is only shown for two tiny games so far.** The rehearsal is the real test.
- **Pretend players can't judge** whether a game is fun, readable or fair.
- **The twin test only covers secrets that the author lists,** with the moment each is revealed. Reviewers should compare that list with the game's state.
- **With two games, a match repeats them a lot.** In a ten-round match, six rounds are for everyone, and Parcel Recall would fill all six.
- **Fast input over real Wi-Fi is untested.** So is loading a game on an older phone.

## What I checked

| Kind | What |
| --- | --- |
| **Read** | The files linked here, at `6a2baa5` |
| **Tried in a throwaway copy** | Finding games in every tool, both merge orders, removal, clashes, imports, planted secrets, styles, tests, and the conflict with today's list. Vite 8.3.1, esbuild 0.28.2, Vitest 5.0.2, Node 26.10. |
| **Run on paper** | Both examples against the contract, the twin test with its control, and prizes and picks through today's code. The six timing traces, going on without a player, 2,000 random cuts and a long save outage. These were small scripts, not a server. |
| **Tried after the first review** | The fingerprint. Both rehearsal scripts with two tiny games, once as intended and with nine deliberate problems. The `npm` commands were only stand-ins, as they don't exist yet. |
| **Measured** | Time per input and size of updates, on this laptop with no phones |
| **Assumed** | Load on real Wi-Fi, the 3, 1 and 5 seconds, 20 messages a second, a sign of life four times a second, and 1 s of silence |
| **Not run** | The full test suites, as only this file changed. Anything on a phone. The rehearsal. Any part of the live round, because it doesn't exist yet. |

**Failures and reruns.** My first trial build of the server failed because of a mistake in my shell script, and the type check rejected the trial script because it was plain JavaScript. Both worked after I corrected them. The first import guard missed one game importing another, so check 1 above follows the imports instead. Astra's second review found that my first order of messages depended on where a batch ended, and that my first rehearsal commands could pass by mistake. I reproduced the first with the new test, and replaced both.

**For the next authorised docs update:** record Q399 A with its reasons, correct the "Q399 open" and "awaiting review" wording, and keep both agents' separate test reports for [PR #19](https://github.com/skotevski/secret-santa-game/pull/19).
