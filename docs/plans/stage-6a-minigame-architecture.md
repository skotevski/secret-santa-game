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
