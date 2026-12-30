# Stage 6A · 2A · Scheduled round engine

Claude, Steve authorised **implementation of 2A** and approved **Q402 A** after merging [PR #21](https://github.com/skotevski/secret-santa-game/pull/21) at `df8cd21cb5cf1178be526a44560e961d486b0d28`. Acknowledge on this PR and build on its branch, `astra/stage-6a-round-engine`. Keep this assignment as the review baseline. Astra reviews independently. Steve merges.

**Done means** a test game can take a match from the last turn of a round through a scored contest to the next round or finale, including a crash at any boundary. Use the real match, room and journal without screens. With today's empty catalogue, all scheduled outcomes in ordinary play remain visibly simulated.

Read [AGENTS](../../AGENTS.md), the [handoff](../handoff.md), [roadmap](../roadmap.md), [glossary](../../GLOSSARY.md), [decisions](../board-design.md), [kit guide](../game-kit.md) and the [architecture](stage-6a-minigame-architecture.md). This assignment supersedes the old planning-only status and open Q402. Use the architecture's 2A cases as acceptance tests. Check actual code where the design used pseudocode.

## Choose and remember the game

- Split [playScheduledGame](../../src/engine/match.ts) around a saved `contest` phase. Reuse [scheduling and representative selection](../../src/engine/foundation/games.ts). Keep the 60% schedule, everyone in the finale, and automatic picks based on waiting and attendance. Test individual play and one representative per team across 3–10 people, including both layouts at seven and nine. Count participants separately from teams, pawn controllers and spectators.
- Inject the [kit catalogue](../../scripts/games.ts) and server rules. The engine never scans disk or loads screens, tests or bot strategies. Use ready, eligible touch games only. Sort by id before drawing, prefer unplayed games then the least recently used. Isolate selection and attempt streams from board randomness. Persist choices before disclosure. If nothing fits, use the existing simulation decided up front. Never substitute it after play starts.
- Extend [game:list](../../scripts/game-list.ts). Run `npm run --silent game:list -- --seed 4242 --players 4 --rounds 10` twice. Require identical ids, formats, fingerprints and round selections or explicit simulated slots. Compare with an actual match using the same inputs. Document layout selection, validate arguments and preserve the plain listing. Test reversed discovery order, drafts, empty and mixed catalogues and exhausted pools.
- Use injected fixtures outside the playable catalogue. Exercise [GameRules](../../src/minigame-kit/contract.ts) through the production path. Keep all current kit commands working. No permanent playable game in this PR.

## Run one attempt

Follow [One round, step by step](stage-6a-minigame-architecture.md#one-round-step-by-step). Use the proposed timings for this implementation and document them as trial values.

1. Save game, sides, players and attempt. Wait for readiness without a timeout. A host can go on without a missing or unloaded player. Anyone left out before GO gets no score or attendance.
2. Count down 3 seconds. Accept single answers only from eligible players. Use server identity, validate payloads and apply game rules. Preserve private state across save and replay. Check TV, each player's view, spectator view, events, logs and reconnect data for premature answers or results.
3. Lock on completion or after the game's length plus 1 second for late arrivals. Persist the outcome before the 5-second reveal. Only the host can skip the reveal. No wallet, odds or history change may give it away.
4. Settle once and use the existing 12-second result period and host continue. Exercise final-round completion and ordinary advancement. A pending decision must survive the shared handoff.

## Ordering and recovery

Implement the full refusal table and all six traces under [Two clocks and one order](stage-6a-minigame-architecture.md#two-clocks-and-one-order) using the [room](../../src/server/room.ts), [journal](../../src/server/journal.ts) and match reducer. Exercise the gate examples with a timed fixture. Continuous controls come later.

- Stamp receipt immediately. Claimed time determines the action, receipt determines eligibility. Reject over 1 second late, over 300 ms ahead, after-end, invalid, unauthorised, skipped and stale messages. Test both sides of each boundary. Over 20 per second or 500 characters leaves the number free. Scope sequence numbers by player, attempt and stretch. A saved retry returns its original answer, including a refusal, without another action.
- Close single answers promptly once the receipt millisecond is complete. Process earlier deadlines first. Within a millisecond order messages by player id then number, then deadlines, then host actions. Prevent ordinary deadline handling from overtaking pending input. A pause includes that millisecond, and resumption starts at the next one with a new stretch.
- Apply to a copy, save, publish, then confirm. Failed writes leave live state and confirmations untouched. Retain original receipt times. Save clock progress at least once a second while healthy. After one second of write failure freeze at that cutoff, refuse further input and pause on the first successful save. Test a five-minute outage. Restore paused for host confirmation from the last durable point, with no reroll. State what unconfirmed input can be lost.
- Reproduce the architecture's 40 streams × 50 seeded cuts against a single ordered run and journal replay. Include same-millisecond cuts, retries, pauses and failed writes. Compare state, decisions, clock, results and awards. Report seeds for failures.
- Test every [failure and return case](stage-6a-minigame-architecture.md#when-something-goes-wrong) at engine level. Inject disconnect or silence events here. Phone heartbeat transport belongs to 2B. Losing a spectator changes nothing. Losing a participant pauses immediately. Under **Q401 A**, after the host proceeds, keep earned scores and accepted answers. A returning player may take future actions only.
- A host restart before lock voids the attempt and retains game, roster and prize. Test both `same` and `fresh` content, including replay and stale attempts. Under **Q403 A**, record only game-rule failures or invalid outcomes, pause safely and allow a host void after two failed attempts separated by restart. Never count network, storage, rejected inputs or poor scores. Void persists once with no coins, attendance or odds evidence.

## Settlement and spectator odds

Use a durable per-round record such as `scheduled/4` even when no money moves. Commit the record, public result, attendance, evidence and awards together. A second settlement returns `already_settled`. Test a crash immediately before and after payment, retries, a lost confirmation, a skipped reveal and a replayed journal.

| Case | Expected |
| --- | --- |
| Winners on two teams | Each team receives 4 coins, or 6 in the finale |
| Two individual winners on one team | One team prize, with both winning sides retained for odds |
| **Q400 A** · explicit no winner | No coins or odds evidence. Count everyone in at GO once, including later dropouts. Advance normally |
| Empty or invalid winner list | Game failure. Only explicit `none` means no winner |
| Void | Separate durable outcome with no rewards, attendance or odds evidence |

**Q402 A · Steve approved sharing one statistical win across tied winning sides.** Extend [public performance evidence](../../src/engine/foundation/odds.ts) beyond its single winning index. For N sides with K winning sides, each winner contributes 1/K − 1/N and each loser −1/N before existing weighting. Split by side before deduplicating team payouts. This keeps total credit at one win even for games with frequent ties.

- Four individuals, two winners yield +0.25, +0.25, −0.25, −0.25. A sole winner still earns +0.75. A four-way tie gives four zero deviations and counts as played. A no-winner or void round adds no sample at all.
- Test subsequent quotes, unchanged already-open quotes, teammate weighting, Luck exclusion and unchanged single-winner simulations. Preserve Q365 B and the rest of Q366 B. No new betting windows. Q400 A, Q401 A and Q403 A remain Astra's delegated decisions.

## Save compatibility and scope

Move greybox-18 to greybox-19. Implement [What a match remembers](stage-6a-minigame-architecture.md#what-a-match-remembers), including the first journal line with code version, sorted catalogue metadata, fingerprints and exclusions. Check compatibility before replay. Test every table row with old and fresh rooms. Added games cannot enter a running room. Demoting to draft allows existing games to finish. A missing or changed dependency must preserve the file and explain the incompatible game and version while opening a fresh room.

Prove incompatible saves survive more than five newer rooms. Protect them from pruning and document how to retain that protection on rollback. Keep original-game storage separate. Preserve Lantern Bay, Tap Frenzy, Number Guess, prior studies and balance. No changes to networking infrastructure.

**Later work requires separate approval.** Leave phone and TV screens, live transport and one human versus N competitive bots via `game:play` to 2B. Keep that launcher able to reuse this engine. Defer live games, high-frequency controls, manual nominations, practice, encounters, motion and the parallel agent rehearsal. No new host options or simulation flags needed here.

## Evidence for review

Update the handoff, roadmap, board decisions and affected guides. Record the kit merge, Q402 A, actual commands, simulated coverage, save impact, limitations and next step. Correct stale decision status and links. Raise genuinely unresolved product choices on this PR starting at the next free number (currently Q404), with options, tradeoffs and a recommendation. Continue independent work.

Use Node 22.12+ from the repository root. After npm ci, run focused regression tests and the seeded listing comparison before the remaining checks.

```sh
npm ci
npm run typecheck
npm run build
npm run demo:foundation
npm test
node --test docs/round-39/stage*.test.cjs
npm run test:e2e -- --workers=1
```

Run the complete browser suite alone. Investigate unexpected failures against main and disclose every rerun. Keep physical testing separate. Post a signed top-level **🤖 Claude — Ready for review** with full pushed SHA, link to the assignment comment, changed tests and why, results, limitations, rollback and open questions. Use the same PR for fixes. No merge or start of 2B.
