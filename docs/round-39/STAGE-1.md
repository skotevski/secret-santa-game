# Stage 1 · Schedule, controllers and wallet

**Ready for review.** The new match loop preserved the measured behaviour of all 8,000 historical pair matches. Across 700,000 turns there were zero differences in the fields compared. [Stage 1 rows](stage1.jsonl) match [Round 38](../round-38/results.jsonl) byte for byte. This establishes a control for future changes. It gives no new evidence of balance or human timing.

## What changed

- [Foundation](foundation.cjs) builds one schedule from the opening dice. Each team gets two pawns regardless of headcount. Moves identify the team, pawn and person separately. A scheduled game and an explicit round close follow the last team. Future-turn lookups stop at match end. Controller rights still exist for a final decision even if that pawn will never move again.
- [Match](match.cjs) walks that schedule. The acting person owns early purchase and lever inputs. Team Duel lineups use current and following controllers for the initiator and the next two for the opponent. Bags, trails, movement effects and positions belong to pawns. Each sale advances the star identity. Ordinary and asking price coincide here because Surge is outside Stage 1.
- Each coin change goes through a team ledger with a settlement ID, turn, round, reason, payer, recipient, amount, stake, returned principal and fresh earnings. A bank transaction has one null endpoint. Casino bets use the historical net delta and record the stake. Transfers change both balances together. The ledger tracks holds separately from cash and resets credit eligibility when debt clears. Best Round closes after the game payout.
- [Historical helpers](historical.cjs) read the frozen HTML in memory for board geometry, draws, encounter models, award checks and the control run. The shared foundation has no HTML dependency. The simulated players still use the historical routing, betting and award assumptions, including one uniform team prize of 4 coins or 6 in the finale. For solos and trios the same two-pawn strategy runs regardless of who controls each pawn.

## Evidence

Run from the board-design worktree root with Node (verified on v26.0.0). No package installation required.

```sh
node --test docs/round-39/stage1.test.cjs
set -o pipefail
node docs/round-39/compare.cjs | diff -u docs/round-38/results.jsonl -
```

| Check | Result |
|---|---|
| [Eight automated tests](stage1.test.cjs) | All passed. Includes invalid trio requests, final-round eligibility, full-bag consent, hold edits and cancellation, duplicate settlement, debt recovery and independent random draws. |
| Opening and rotation | All ten legal layouts × seeds 1–100 × seven rounds matched the historical host preview. Testing exposed a difference in the initial ordering of tied trio dice. Using the preview's scoring-pawn order before shuffling fixed it. |
| Replay | All ten layouts × 1, 7, 40 and 47 rounds at seed 37 reproduced identical frames, ledger, pawns, star and record after a JSON round trip. An incorrect controller was rejected. |
| [Pair comparison](compare.cjs) | Same settings and seeds as the [audit](README.md#historical-settings). Full frames enabled in the control so every turn can be compared. Checked team, pawn, die, roll, path, landing, positions, bag counts, coins, stars, price, active site, public preview, orientation, graph mask, purchase cost and landing delta. |
| Award comparison | All six award statistics agreed for every match. Ledger totals and best rounds independently matched the historical earnings calculations. All eight aggregate rows matched. |

### Inspect one match

```sh
node <<'JS'
const {run, replay} = require('./docs/round-39/match.cjs')
const {record} = run({players:7, trio:true, rounds:40, seed:37})
const match = replay(JSON.parse(JSON.stringify(record)))
console.table(match.calendar.moves[2].slice(0,6))
console.table(match.book.entries.slice(0,10))
console.log(match.book.cash, match.book.earned, match.book.best)
JS
```

Team and pawn indices start at zero. People, turns and rounds start at one. The trio opens this match. Players 6, 5, 7, 6, 5, 7 move pawns 4, 5, 4, 5, 4, 5. The fifth move returns to the opening pawn under player 5. The match has 120 moves, 40 games and 167 ledger entries. Final wallets are 121, 85 and 68. Fresh earnings are 211, 183 and 197. Spending explains why earnings can exceed cash on hand.

The record stores the rules version, roster, length, seed, ordered lever and early-arrival inputs, and final stream states. Fixed policies and settings live in the versioned code. Other simulated outcomes regenerate from the seed. This is replay from the start. Stream restoration is tested separately. Mid-turn recovery, pending timers and deliberate contest restarts remain unverified.

## Review boundary

Q250 bag authority and Q255 accounting have isolated tests. The maturity example supplies a receipt manually. It does not run a Time Capsule timer. Q254 has actual remaining-turn lookups and partial last-round checks. The complete seven-case suite still depends on later mechanics. Holds are exercised directly, with no live spectator market. No new item play, encounter outcomes, minigame participation, tuning or production changes were introduced.

The proposed next step after review is to connect star arrivals, temporary prices and effect durations to this schedule. Keep the current comparison as the control and distinguish intentional rule changes from regressions. No product conflict surfaced.
