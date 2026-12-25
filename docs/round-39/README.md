# Round 39 · Integrated simulation audit

**[Stage 7 findings and Q366](STAGE-7.md)** · [Comparison tables](STAGE-7-TABLES.md) · [Milestone 1 review and replay instructions](MILESTONE-1.md)

**Milestone 1 complete.** Q365 B and Q366 B are approved. See the [handoff](../handoff.md) for current rules. Earlier reports preserve the scoring rules in force when each study ran.

**[Stage 6 findings and Q365](STAGE-6.md)** · [Comparison tables](STAGE-6-TABLES.md) · [Methods and replay instructions](STAGE-6-METHODS.md)

**[Stage 5 findings and replay instructions](STAGE-5.md)** · [Strategy, award and roster tables](STAGE-5-TABLES.md)

**[Stage 4 findings and replay instructions](STAGE-4.md)** · [Encounters, betting and selective shopping tables](STAGE-4-TABLES.md)

**[Stage 3 findings and replay instructions](STAGE-3.md)** · [Strategy, roster and catalogue tables](STAGE-3-TABLES.md)

**[Stage 2 results, including both 11-player layouts](STAGE-2.md)**

**[Stage 1 results and replay instructions](STAGE-1.md)** · The original coverage audit follows.

Original audit · [Roadmap](../roadmap.md#first-assignment-for-the-next-agent) · [Rules](../handoff.md#consistency) · [Design history](../board-design.md) · [Glossary](../../GLOSSARY.md)

**All eight historical rows reproduced exactly.** The 8,000 matches measure award supply under partial settlement. The controller assertions run separately. No match here tests a trio spending from the same wallet through shops, encounters, bets and the finale. The next step is to give every turn a team, pawn and controller from one schedule and record each wallet change once.

## Reproduce the comparison

Run from the board-design worktree root on `codex/board-design` (audited at `f25de26`). The runner reads the adjacent HTML by script markers. Keep the two files together. The captured stdout is [review.jsonl](review.jsonl). To repeat without overwriting it, use Bash or zsh.

```sh
node --version
set -o pipefail
node docs/round-38/review.cjs | diff -u docs/round-38/results.jsonl -
wc -l docs/round-38/results.jsonl docs/round-39/review.jsonl
shasum -a 256 docs/round-38/results.jsonl docs/round-39/review.jsonl
```

Observed Node **v26.0.0** (handoff recorded v26.10.0). [review.cjs](../round-38/review.cjs) exited successfully, both files contained eight lines, and unified diff against [results.jsonl](../round-38/results.jsonl) was empty. Both SHA-256 values were `75a9ef65953f6b160b5b7eb4a25c5ae8278e9941d6d487cfdb30d3dde242124a`. No output discrepancies, including row order and category counts.

Each row below gives both saved and observed counts. Short means fewer awards available than the requested maximum. Empty counts matches without a positive leader in each category, in order High Roller, Casino Ace, Top Earner, Best Round, Minigame Champion and Duelist. Several categories can be empty together.

| Pair teams | Rounds | Matches | Short 3 | Short 4 | Short 5 | Empty by category | Comparison |
|---:|---:|---:|---:|---:|---:|---|---|
| 2 | 10 | 1000 | 0 | 158 | 582 | 336, 672, 0, 0, 0, 651 | Exact |
| 2 | 40 | 1000 | 0 | 0 | 73 | 0, 389, 0, 0, 0, 196 | Exact |
| 3 | 10 | 1000 | 0 | 56 | 405 | 184, 528, 0, 0, 0, 580 | Exact |
| 3 | 40 | 1000 | 0 | 0 | 24 | 0, 196, 0, 0, 0, 107 | Exact |
| 4 | 10 | 1000 | 0 | 20 | 248 | 100, 392, 0, 0, 0, 521 | Exact |
| 4 | 40 | 1000 | 0 | 0 | 6 | 0, 95, 0, 0, 0, 69 | Exact |
| 5 | 10 | 1000 | 0 | 18 | 172 | 64, 300, 0, 0, 0, 499 | Exact |
| 5 | 40 | 1000 | 0 | 0 | 3 | 0, 44, 0, 0, 0, 36 | Exact |

### Historical settings

- **Role checks** use seed 37, 3–10 people, both trio request flags, rounds 1–40. Only seven and nine permit a trio. Assertions cover alternation, controller recurrence, nominees, Duel roles and trio opening dice. These checks produce no JSON rows.
- **Match grid** uses seeds 1–1,000 inclusive afresh for every row. The runner sets 20 rounds during layout, then 40 for role checks, then 10 or 40 for each batch. The actual call is `simulate(id,4,sampleDecisions(id),{},2,true,null,{players:count,boost:6,prize:4})` for 4, 6, 8 and 10 people. Compact frames, no manual edits, no injected Surge. All six categories enabled. Limits 3, 4 and 5 reuse each match.
- **Board** uses spacing C, Boss p37, avoidance budget 3, second Solo enabled, d10 opening, d6 movement, four-step reveal, early arrivals enabled, wallet and ordinary price 15, rise 2, Blue/Red ±3 doubled for the last six rounds, luck mode 2. Split targets after reveal, casino rescue routing (detour 2), seeded 50% lever choices. `sampleDecisions` uses seed + 3461 and the outer five-team turn limit even for smaller rows.
- **Casino and Duels** use policy 2, stake 2, gradual scale, edge 0.02, takeStar 3 (three vaults only when late and down at least two stars), switch enabled, press both ways when possible. finalRate 0 selects the default ramp from 10% to 12/12/15/15/18/18%. Leader mode all, targetLeader false, credit 2, profile 0 (even). Duel win probability 50%.
- **Scheduled prize** goes to one uniform team each round, 4 coins then 6 in the finale. The wrapper's optional prize argument defaults to 8 but the review call fixes 4. The separate [awards runner](../round-38/awards.cjs) varies prizes. The [schedule runner](../round-38/check.cjs) calls the replay without the prize trial. Neither contributes rows here.

## Coverage trace

References below are functions and line numbers in the frozen [Round 38 board](../round-38/board.html). **Settled** means a change feeds later turns or the final result. **Model** means a shortcut determines a real outcome. **Preview** means a separate calculation or display. **Absent** means the indicated interaction has no settlement path. The browser's `recalc` (2507) calls `simulate` without a trial. The review adds the trial above. `tryAwards` (4846) runs another simulation with its own prize and finale controls.

| System | Coverage and evidence |
|---|---|
| Opening and controllers | **Settled** team order and alternating pair pawns via `openingOrder` and `simulate` (1863–1935). **Preview** `hostPlan.move/roles` (1824–62), shown by `paceView`, separates people from pawns and ranks the third die. Replay derives teams from pawn indices and cycles its own order. Historical one/three-pawn branches and participant counts supply no acting controller or authority checks. |
| Routes and levers | **Settled** `layout` (2704), `assignSpaces`, `positionBoard`, `rotateSpace`, `build` (1299–1370), `simulate.flip` and step loop (1990–2120). Directed paths, bridge reversal, rotation of riders and sites, physical landing kinds, per-round locks and remaining steps interact. **Model** route cost, exploration, Boss avoidance and `sampleDecisions` (2769). Remote use absent. |
| Star race | **Settled** `openingSites`, `draw`, `reveal`, `purchase` and waiting set (1893–2110). Opening distance >6, hidden successor, sticky reveal, passing checks, exact landing credit before purchase, immediate queue advance and price rise, next-turn check on activation. Review buys when affordable. **Preview** `testArrival` (4615). Forced displacement, private peeks and power arrivals do not enter this loop. |
| Wallet and closing rounds | **Settled** `landingChange`, `coinMultiplier`, `purchase`, `resetCredit` and direct coin writes (1897–2195). Shared signed balances and stars, ordinary losses limited to positive funds, review doubles base Blue/Red. **Absent** reservations and transaction history. `reference` replays the same landings without bets since purchase for comparison only. |
| Lucky, Unlucky and Item | **Settled** `drawReward`, `drawItems`, `landingChange` and extra-step loop (1445–61, 1935–1990, 2100–2135). Coin changes, rival transfers, item gain/loss, roll modifiers, caps and extra movement persist. **Model** random free choice, full bag pass, local future-turn checks. Shop adjustment is recorded and cleared on visit without a purchase. |
| Shops and bags | **Preview** `stockFor` (1432) attaches offers to visits. `sendItem`, `acquire`, `useLab` (4273–4411) operate separately. **Absent** shared depletion, paid repeat purchases, authorised transfers, replacement and active-use windows in replay. Internal packs retain IDs but frame snapshots expose counts. |
| Powers and reactions | **Preview** `defendFromBag`, `resetPower`, `reaction`, `starLoss`, `beginHeist` (4242, 4495–4652). **Absent** persistent trails for Gust, movement and attack items, Time Capsule maturity, Shield, Insurance, response deadlines and first-valid shared defence in the match. Heist skill remains unmeasured. |
| Casino and debt | **Settled + model** `rollVisit`, `playVisit`, `vaultTrial`, `payout`, `creditAllowed`, `rescueVisit` (1462–1519, 1639–49). Routing can change affordability mid-walk. Coin sessions, star invitations, blind reveal, press and credit affect balances. Credit also follows eligible Duel losses, resets on recovery and respects −10. Game probabilities and betting choices are assumptions. |
| Duel | **Settled + model** `duelOptions`, `encounterDeck` (1574–1621) and Duel block (2140–2175). Paired format draws, weighted eligible opponents, uniform pick in review, first stake only. Non-coin first stakes move zero coins but still produce a winner for Duelist. **Preview** `chooseRival` (3899). No negotiated raises, actual non-coin consequences or controller-driven lineups. |
| Solo and audience | **Preview** `encounterDeck` draws prize and hard availability. `showEncounter`, `spendable`, `submitBet`, `updateMarket`, `lockBets` (3870–4021) show local choices and betting. **Absent** Solo result, costs, spectator reservations and payouts in replay. |
| Boss, auction and Surge | **Preview** `dealBoss`, `revealOther`, `auctionBids`, `coinRound`, `testEffect`, `lockAuction` (1536–54, 3431–3721). Replay deals a hand. Effects use copied state and synthetic bids. Surge can rerun a branch with one doubled `price` also feeding stakes. No natural trigger, refresh or separate asking price in review. |
| Trickster | **Preview** `drawTrick` and `encounterDeck` record a draw. `eligibleTrick`, `validTrick`, `testEffect` (3445 onward) test alternatives outside the turn loop. No lasting bag, position, lever or future-roll change from that draw. |
| Regional Events | **Preview** `applyLocal`, `advanceRegion`, `regionHistory`, `localPreview` (1685–1823) derive windows and example effects from frames. **Absent** live stacking, route changes, tolls, traps, markets, hub movement and rewards affecting subsequent turns. |
| Chance | **Preview** `legalExchange`, `chanceSettle` (1727–63), `startReels`, `stopChanceReel` (3296–3387). Exchanges use copied wallets, scores and bag counts. No nominated stop or exchange feeds back into replay. |
| Scheduled games | **Model** trial-only `mini` block (2175–95) pays before the round closes. **Absent** participants, multiple winning teams, one credit per winning team across multiple winners, weighted selection versus nomination and enforced all-player finale. Normal replay emits no paid game. |
| Awards and standings | **Settled downstream** `awardData` (2203) folds frames into six statistics. Positive bet deltas count as earnings, net profit tracks losses too. Best Round closes only on `mini`, so ordinary replay lacks that boundary. `awardOrder` (2238) groups unique winners first, then extras and tied fallbacks. `finaleResult` (2258) caps cards, draws tied winners and ranks by stars then signed coins. Exact first-place ties return `top`. Sudden death is **absent**. |
| Clock, studies and recovery | **Model/preview** `pacing` (2896) scales cached allowances. `showSoloStudy` and `showTrioStudy` (4890–4911) read saved samples. **Absent** complete selection-to-results timing, handoffs, idle time, recoverable pending decisions and restart settlement. Seeded draws alone do not cover replay of human choices. |

## Q250–256 acceptance cases

These are expected results for the integrated match. The historical run checks part of Q256. It does not execute this suite.

| Decision | Setup, action and expected result |
|---|---|
| Q250 · Bag authority | On trio A1, A sends to full bag 2. Only B can choose its discard or decline. Decline preserves both bags. A controls replacement in bag 1. A free slot accepts automatically. Repeat with a solo controlling both. |
| Q251 · Final roll | Resolve dice and replacements, then modifiers, then clamp to at least one and any applicable cap. Tripwire replaces the die uniformly with 1–3. A replacement 3 plus Relay 4 finishes at 3, a 1 minus 2 finishes at 1. Consume effects without carryover. The replay's capped d6 branch cannot establish this. |
| Q252 · Mass movement | Run both Boss Shuffle and Moving Walkway onto the star, including the mover. No immediate offer, landing reward or reservation. Check before that pawn's next roll only if still there under the same active star. An intervening sale cancels the opportunity even if the site later recurs. |
| Q253 · Price Surge | At ordinary 35, ask 70 for the next four full circuits (20 turns with five teams). Repeat mid-window to restart the count from the next turn, still 70. Casino, Duel and spectator stakes use 35 throughout. Sale charges 70, ends Surge and sets 37 at +2. Without sale, expiry restores 35. |
| Q254 · Remaining opportunities | Just after the first team moves in the last round, apply a next-roll effect only to pawns still scheduled to roll. With no usable target, convert an unavailable auction action to a fine up to 15 (4 pays 4, −3 pays zero) or Solo movement to coins. Otherwise redraw a usable result or stake of the same kind. Hide unusable voluntary purchases. |
| Q255 · Fresh earnings | For both Top Earner and Best Round exclude starting funds, returned principal, refunds and deposits. Risk 20, receive 40, credit 20. Time Capsule purchase 5 and deposit 5 earn zero. Receipt 15 four rounds later earns 10 in that round. Swap 15 and 40, credit 25 to the gaining team and zero to the other. Count positive redistribution differences and actual incoming theft or Duel proceeds once. Later losses and spending leave earned totals intact. |
| Q256 · Award shortage | Request five with four distinct positive categories. Prefer unused unique alternatives over ties, then draw one winner per unavoidable tie. Grant exactly four stars without repeats or filler. With maximum zero grant none. Review asserts distinct positive supply and capped counts for 3–5. Zero is outside its loop. |

## Findings and first integration step

Three awards were available in all 8,000 runs. Five fell short in 582 of 1,000 two-team short matches and 73 of 1,000 two-team 40-round matches. The two income categories and scheduled wins always had positive leaders here. The guaranteed random payout supplies income and a win even when the board pays nothing. Treat this as evidence for handling shortages, with no guarantee of future supply or evidence of roster fairness.

**Reuse deterministic rules with explicit inputs.** Keep graph construction, rotation, distances, opening exclusions, roll ranking and tie resolution, controller rotation, price tiers, debt limits, legal exchange checks, category eligibility and signed ranking separate from the browser. Pass settings, choices and recorded draws explicitly. Adapt code that assumes global five-team timing, pawn-index ownership, a single price or a paid game as the round boundary. Reuse award selection independently of its incomplete income source.

**Keep simulation assumptions outside the rules.** Route splitting, avoidance thresholds, random lever pulls, buying whenever affordable, random bag choices, wager strategies, synthetic bids, contest probabilities, uniform team prizes, duration allowances and comparative balances belong to the experiment. Record opportunities, choices and outcomes separately. Future participation trials should distinguish weighted selection from nominations and count the all-player finale within the trial 24 of 40 all-player games.

### Proposed first change after review

1. Build one ordered schedule from the opening and legal roster. Emit each team turn with round, team, pawn and acting person, then one scheduled game and an explicit round close. Index future turns by team and pawn. Test 3–10 people, both seven- and nine-person layouts and odd lengths. At five teams × 40 expect 200 turns, 20 per pawn and 40 games.
2. Resolve rights from that schedule. Store position, trail, bag and effects on each of two pawns, shared coins and stars on the team. Check trio A1 B2 C1 A2 B1 C2, including A1 deposit maturity on B1 four rounds later. Keep star identity separate from site and ordinary price separate from temporary asking price.
3. Route existing payments through one ledger before adding encounters. Record unique settlement ID, turn, reason, payer, recipient, principal, signed change and fresh earnings. Track reservations separately from cash, preserve the debt episode and reject duplicate settlement or overspending. Assert conservation on transfers, distinguish bank flows and close earnings after the finale prize. Compare the pair-only path against these rows with historical policies held fixed and inspect the first divergent turn.
4. Log rule version, settings, seed, ordered inputs and independent stream positions for movement, stars, encounters, policy and minigames. Preserve hidden draws, pending choices and timers on recovery. Check uninterrupted versus restored replay and one payout across a deliberate restart. Later add star movements and clocks, inventory, encounters, betting and full scoring in paired comparisons.

No new product decision surfaced. Integration, executable acceptance tests, tuning and production work remain outside this audit.
