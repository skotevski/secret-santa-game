# Stage 2 · Movement, stars and temporary board effects

**Ready for review.** Keep both 11-player layouts in future simulations. At 40 rounds the trio preserves the ten-player turn count. The solo adds 40 moves. Track its pacing separately before recommending a duration preset. No settings were tuned.

| 11-player choice | Teams | Pawns | Board moves | Scheduled games | Four circuits |
|---|---:|---:|---:|---:|---:|
| Five pairs and a solo | 6 | 12 | 240 | 40 | 24 moves |
| Four pairs and a trio | 5 | 10 | 200 | 40 | 20 moves |

Both give every team 40 turns and every pawn 20 moves. The additional 40 moves would add **10 minutes at 15 seconds per move** or **13 minutes 20 seconds at 20 seconds**, holding everything else equal. Those are arithmetic examples. Real decisions, handoffs and encounters still need timing. The experiments retain the +2 increment even at 240 moves to isolate the schedule change. Compare increments later. The 11-player extension applies to this study only. No production limits, device tests or host controls changed.

## What now runs together

- [Schedule and wallet](foundation.cjs) support 3–11 players, with trio alternatives at seven, nine and eleven. The six-team case exposed two fixed limits. [Match](match.cjs) extends the seeded lever choices beyond the old five-team horizon. [Historical bridge](historical.cjs) adds the sixth team's two labels in memory. The six-team sample recorded 112 lever pulls after turn 200.
- [Board rules](board.cjs) separate the active star's identity, location and asking price. Exact landings pay first. Passing skips the reward. A purchase advances the queue immediately. Each further star on the route has a separate offer and settlement. A pawn's deferred offer is checked before its next roll and expires with the activation.
- **Regional Events run on actual landings by default.** East changes the available exits, recalculates routes and charges rival tolls. West changes landings to Lucky, records market visits and consumes a trap on the first rival. Each region holds two timed effects. Repeats refresh the owner and duration. A third distinct effect evicts the oldest. Hub results move riders, boost eligible pawns or distribute 12 coins across distinct teams. The temporary market records the opportunity and discount. Buying awaits shops.
- **Scripted tests** inject the effects of Portal, Switcheroo, Gust, Tripwire, Remote Lever, Boss Shuffle and Price Surge. These run against the same positions, schedule and wallet. Their acquisition, player selection, defensive responses and complete Boss draw remain later work. A scripted effect is not an estimate of how often it will occur.
- **Trail assumption** for testing is to carry physical trail locations with platform rotation, append Walkway steps, start a fresh trail after teleportation or shuffle and stop Gust at the oldest recorded step. Reverse Gear and its item-use rules remain for Stage 3.

## What changed in matched games

[Study](study.cjs) · [Raw counts](stage2.jsonl) · [Stage 1 control](STAGE-1.md)

For each layout, compare the same 100 seeds (1–100) at 40 rounds with regional effects disabled and enabled. The two arms use identical ordinary dice and scheduled prize draws, checked every turn. Each arm contains 184,000 board turns. New routes can change which encounters occur. The bots retain the historical split routing and casino policy, uniform 4/6 team payouts and incomplete item and encounter economy.

**Regional Events changed star sales in 688 of 1,200 pairs.** Sales decreased in 367, stayed equal in 512 and increased in 321. The pooled total rose from 11,096 to 11,109. The small pooled difference hides substantial changes to individual matches. Sales count purchases only, excluding casino star changes and awards.

The last column is a separate controlled experiment. Force Surge once after the first Boss landing with four complete circuits remaining, keeping regional effects on. Count eligible branches, branches reaching a doubled offer (including unaffordable offers), then branches buying at double price. Of 920 branches, 675 reached a doubled offer and 585 bought. These counts are conditional on the forced trigger. The study does not estimate the probability of drawing Surge.

| People | Teams | Mean sales off | Mean sales on | Fewer / same / more | Forced / offered / bought |
|---|---:|---:|---:|---|---|
| 3 solo | 2 | 6.68 | 6.74 | 13 / 74 / 13 | 51 / 30 / 28 |
| 4 | 2 | 6.67 | 6.75 | 12 / 75 / 13 | 51 / 30 / 28 |
| 5 solo | 3 | 8.40 | 8.53 | 21 / 54 / 25 | 72 / 55 / 45 |
| 6 | 3 | 8.41 | 8.58 | 21 / 53 / 26 | 71 / 54 / 45 |
| 7 solo | 4 | 9.34 | 9.23 | 40 / 34 / 26 | 79 / 59 / 53 |
| 7 trio | 3 | 8.41 | 8.58 | 21 / 53 / 26 | 71 / 54 / 45 |
| 8 | 4 | 9.40 | 9.15 | 44 / 32 / 24 | 81 / 61 / 54 |
| 9 solo | 5 | 10.80 | 10.94 | 36 / 25 / 39 | 91 / 67 / 58 |
| 9 trio | 4 | 9.40 | 9.15 | 44 / 32 / 24 | 81 / 61 / 54 |
| 10 | 5 | 10.78 | 10.86 | 38 / 27 / 35 | 91 / 67 / 59 |
| 11 solo | 6 | 11.89 | 11.72 | 39 / 26 / 35 | 90 / 70 / 57 |
| 11 trio | 5 | 10.78 | 10.86 | 38 / 27 / 35 | 91 / 67 / 59 |

The same team count can produce identical results for pairs and trios. The current bots make team-level decisions and the prize model largely ignores individual participation. Seeds are reused across layouts. These are descriptive checks, not independent evidence of equal winning chances. Keep both layouts in the later participation and fairness study.

## Acceptance and limits

[Stage 2 tests](stage2.test.cjs) add 13 checks to the original eight. All 21 passed. A controlled Gust test exposed an incorrect Start entry for custom initial positions. Trails now start at the actual supplied position.

| Decision | Evidence |
|---|---|
| Q251 | Dice replacements precede bonuses and penalties. A 1–3 restriction survives +4, minimum one. Tripwire uses a uniform replacement and clears after use. An ordinary cap limits the existing roll. |
| Q252 | Shuffle and Walkway defer the mover too. Tests check purchase on that pawn's next turn, loss of the opportunity after another sale, and stale activation rejection even at the same location. Portal and the swap initiator get an immediate check. Gust and rotation yield none. |
| Q253 | Four circuits across two to six teams. Repeat refreshes the timer. 35 asks 70, casino and Duel inputs remain 35 and the spectator unit uses 35. A sale leaves 37, expiry alone restores 35. Spectator settlement remains future work. |
| Q254 | Check the actual remaining pawn or team moves, including a partial final round. Tests exercise partial targeting, specific auction and Solo conversions, hidden purchases and same-kind redraw selection. Full stock and encounter flows still need to call those rules when connected. |
| Board integrity | Four physical rotations × two bridge directions × four temporary exit combinations. All 84 positions reach one another and all ten star sites. Tests include lever pass, lock and reset, travelling riders and queued sites, a double purchase, regional refresh and eviction, and wallet charges. |

## Reproduce

Run from the board-design worktree root in zsh or Bash with Node v26.0.0. No packages required.

```sh
set -o pipefail
node --test docs/round-39/stage1.test.cjs docs/round-39/stage2.test.cjs
node docs/round-39/compare.cjs | diff -u docs/round-39/stage1.jsonl -
node docs/round-39/study.cjs | diff -u docs/round-39/stage2.jsonl -
```

The first comparison explicitly disables regional Events. All 700,000 historical turns and eight pair-only summary rows still matched. The second comparison reruns the 12 rows above. The study replays the enabled arm from a JSON record for every 11-player seed and seed 1 for every other layout. The tests also cover both 11-player options at 1, 7, 40 and 47 rounds.

```sh
node <<'JS'
const {run,replay} = require('./docs/round-39/match.cjs')
for (const trio of [false,true]) {
  const {record} = run({players:11,trio,rounds:40,seed:1})
  const {calendar,frames,star} = replay(JSON.parse(JSON.stringify(record)))
  console.log(calendar.teams.map(t=>t.controllers.length), frames.length-1, star.activation-1)
}
JS
```

For the original Stage 1 walkthrough supply `regional:false`. Version 39.2 records that flag and any controlled scenario alongside the seed and ordered inputs.

**Next review point.** Connect stock, purchases, inventory transfers and power use to these effects in Stage 3. Keep duration and price changes for the later balance comparison.
