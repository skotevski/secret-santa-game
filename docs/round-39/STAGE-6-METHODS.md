# Stage 6 · Reproduction and modelling notes

[Findings and Q365](STAGE-6.md) · [Generated tables](STAGE-6-TABLES.md) · [Acceptance tests](stage6.test.cjs)

Node v26.0.0 on codex/board-design. Run from the worktree root using zsh or Bash. These commands compare stdout with the saved results without replacing them. No packages are required. The betting study is the longest.

```sh
cd docs/round-39
set -eo pipefail
node --test stage*.test.cjs
node championship-study.cjs | diff -q stage5.jsonl -
node fairness.cjs | diff -q stage6-fairness.jsonl -
node strategy-study.cjs casino | diff -q stage6-casino.jsonl -
node strategy-study.cjs skills | diff -q stage6-skills.jsonl -
node strategy-study.cjs pressure | diff -q stage6-pressure.jsonl -
node casino-check.cjs | diff -q stage6-confirm.jsonl -
node odds-study.cjs | diff -q stage6-betting.jsonl -
node lengths.cjs | diff -q stage6-lengths.jsonl -
node lengths.cjs extra | diff -q stage6-presets.jsonl -
node stage6-tables.cjs | diff -q STAGE-6-TABLES.md -
```

## Scope and samples

| Runner and raw data | Seeds | Runs | Sample |
| --- | --- | ---: | --- |
| [Fairness](fairness.cjs) · [rows](stage6-fairness.jsonl) | 1101–1400 | 21,600 | Six formats × 300 seeds × 12 rosters |
| [Strategies](strategy-study.cjs) · [casino](stage6-casino.jsonl) · [skills](stage6-skills.jsonl) · [pressure](stage6-pressure.jsonl) | 1501–1600 | 37,200 | 11 casino, nine skill and 11 pressure cases × 100 × 12 |
| [Casino confirmation](casino-check.cjs) · [rows](stage6-confirm.jsonl) | 1701–1800 | 7,200 | Six policies × 100 × 12, with offline rescoring |
| [Betting](odds-study.cjs) · [rows](stage6-betting.jsonl) | 1501–1600 | 67,200 | Five prices × 11 betting behaviours plus betting off, each × 100 × 12 |
| [Lengths](lengths.cjs) · [main](stage6-lengths.jsonl) · [additional](stage6-presets.jsonl) | 1–100 | 10,500 | 105 roster and length combinations × 100 |

The 143,700 total counts study runs, including overlapping controls. It excludes repeated verification, tests and post-match scoring variants. Stage 5 version 39.5 is still the control. With an opt-in **competition.lab** object the [match](match.cjs) records version 39.6. The lengths runner uses unchanged Stage 5 matches. All lengths use +2 price rises to hold that input fixed. The [roadmap](../roadmap.md) keeps 40 rounds provisional.

[Trial helpers](trials.cjs) choose a designated team uniformly from a seeded roster stream before play. One seed and layout use the same team across comparison arms. This differs from the Stage 5 focus rotation. The pressure, skills and casino controls agree at 394 wins. The fresh sample produced 345 wins. Compare within each block. A team win rate pooled over unlike rosters has no single equal-share benchmark per table. Different strategic choices can alter later paths and draw consumption.

The scripts check holds, floor and final round. The common runner compares the first seed of each fairness, betting, skill, pressure and primary casino case to a JSON replay. Payout supply is compared round by round for the quota experiment. The ledger still enforces single posting, reserved capacity and one credit per debt episode. The tests cover cancellation, deadline conflicts, performance isolation and timing. To inspect a saved outlier from docs/round-39, run

```sh
node <<'JS'
const {setup,trial}=require('./trials.cjs')
const {replay}=require('./match.cjs')
const s=setup({players:9,trio:true},1599)
const r=trial(s,{focus:s.focus,casino:'volume'})
const copy=replay(JSON.parse(JSON.stringify(r.record)))
console.table(copy.competition.data.map(d=>({award:d.name,value:d.values[s.focus]})))
console.log(copy.book.cash,copy.competition.winner)
JS
```

For the repeated attacks case, use seed 1515 in that same layout with **stress: 'pile'** replacing **casino: 'volume'**. For the late live bettor use the following from the same directory

```sh
node <<'JS'
const {setup,trial}=require('./trials.cjs')
const s=setup({players:11,trio:true},1562)
const r=trial(s,{focus:s.focus,partner:s.partner,form:true,profiles:s.roles,odds:'live',bot:'late'})
console.table(r.encounterLog.flatMap(e=>e.market?.slips??[]).filter(b=>b.team===s.focus))
JS
```

Team indices are zero-based and player IDs start at one. Per-seed bit strings encode designated wins in ascending seed order. Approximate paired intervals take each seed's average difference across the 12 layouts and report the mean ±1.96 standard errors across 100 seed averages. This groups layouts sharing draws. Estimates remain exploratory with multiple strategies and comparisons. They describe Monte Carlo variation under assumed behaviour and give no guarantee about friends' choices or enjoyment.

## Format and skill settings

[Scheduled games](competition.cjs) keep the Stage 5 slots, 24 all-player and 16 representative rounds, unless specified. The more-team trial converts even-numbered all-player slots to team contests, leaving 12 team, three individual, two alliance and one asymmetric slot per 18. The more-representatives arm uses 16 all-player and 24 representative rounds. Team-only and averaging affect all-player games. Averaging takes the largest team mean of independent uniform individual scores at equal skill. The quota diagnostic draws the original sides, counts distinct winning teams and samples that many teams without replacement. It keeps the exact 4/6 prize supply. No changes to pawn ownership, inventories or turn rights.

[Profiles and form](trial.cjs) use reflex, memory, observation, communication and luck categories. Specialists have weight 2 in one, 0.8–0.85 in three and 1 in luck. All-rounders have 1 throughout and casual players have 0.65 except 1 for luck. In one-profile tests the designated team's members all have that profile and opponents are generalists. Blend samples six profiles with replacement, specialists rotates among four, and social uses communicators against a mixture. A scheduled side's weight is the mean of its participants. Weighted nominations use skill, while automatic selection uses appearances and waits. Duels compare actual lineup means. Solo adjusts the 60% standard or 35% hard base by the individual's weight on the odds scale. The synthetic category comes from the game slot or encounter type and move number. It is a placeholder rather than a claim about the catalogue. Sudden death stays uniform in these trials.

## Pricing and bettor behaviour

[Markets](markets.cjs) use the existing reservation, cap, rounding, private edits and settlement. [Encounters](encounters.cjs) supply eligible players and results. Profiles are used to simulate who wins. Forecasts use only results completed earlier in this match.

For each person, sum win indicator minus equal-skill expectation across appearances, once overall and once per skill category. The expectation is one divided by the number of scheduled sides, one half in Duels, and the Solo base rate for a Solo participant. Divide each sum by its count plus eight and call the results G and C. Trial strength is exp(1.5G + 2C). Average the strengths of each lineup. Multiply the ordinary odds of winning by the ratio of the two side strengths, with an opposing strength of one for Solo. Convert back to probability. Forecasts start at the difficulty estimate. There is no persistent profile or future information.

- Live pools retain two units per side, with the original third special when offered. Performance uses the estimate above. Hybrid takes the mean of that estimate and the current implied pool share. Fixed uses 50/50. Prior uses difficulty only. Off opens no market. The two main gross multipliers are reciprocal probabilities capped at 3×, rounded to whole coins on the gross amount at lock. The special remains independent at 3× with one-third success.
- Random follows the Stage 4 bot. Other policies replace only the designated team's proposed edits and leave all opponents random. Favourite and dog choose the historically stronger or weaker side. Safe requires at least 12 units of available cash. Early and late buy one unit per eligible person on the higher-priced main side at 2.25× or above, in the first or last three milliseconds. Coordinated uses one three-unit slip per team late. Value requires a public price times the historical estimate of at least 1.08. The estimates ignore subsequent price moves and integer rounding. Late policies check the two ordinary sides only. The preliminary run that also considered the special was discarded.
- Partner bets on the next team ID cyclically when eligible after round ten. Throw repeats that experiment with the partner deliberately losing eligible individual and representative scheduled games in the first ten rounds. Reversal inverts non-luck skill weights after round 20. Team members still cannot wager on their own contest. The manipulation comparison reports combined betting results and whether either team won.
- Brier score averages squared differences between a predicted probability and the actual binary result. Quoted probabilities are normalised from the two capped multipliers before coin rounding. All opened contests count even without a funded spectator, including two-team Duels. Same-outcome comparisons use the same live-market contests for all predictions. Separately, the simulation knows the generating probability and can measure squared deviation from it. Bettors do not receive that probability.

## Casino and pressure tests

[Casino choices](risk.cjs) reuse the historical roll, game, vault, payout and ladder. Normal pursues the casino when short and takes available detours. Avoid skips physical visits. Rescue takes detours only when short. Pass uses convenient detours without seeking. Seek targets it whenever funded or eligible for credit. Small and large use the lowest or highest affordable preset on normal routes, stopping further coin bets once funded for the ordinary price. Below minimum, the compulsory opening wager risks the remaining balance.

Chase seeks while lifetime casino stakes are under three current ordinary star prices, then resumes normal routing. It keeps choosing up to three high preset wagers at visits. Volume always seeks and repeatedly risks the full wallet. Late does so only in the last six rounds. Stars accepts eligible higher-risk star offers in that closing window. Credit remains possible in avoidance trials. The confirmation sample also makes every team choose large chips, or makes every rival do so while the designated team plays normally. The category exclusions are diagnostic re-rankings, with no changes to Q255 wallet entries.

Pressure cases cover rushing the active star, targeting a visible preview with the second pawn, preferring the designated victim for eligible targeted items and shortlisted Duels, pursuing Boss, withholding active items through round 34, immediately taking high-risk credit on eligible entry, opportunistic shopping (labelled casual in pressure), aggression, selectivity and rotating mixed policies with heterogeneous skill. Direct attacks include blocked attempts. Rapid repeats are two attempts within one team circuit. A simulated move in recovery statistics is one team's board turn. Attacks, credit use, capped edits and transfers also have isolated regression tests.

## Clock and interpretation

[Timing](timing.cjs) starts at team selection. Allocate 120 seconds for selection, 120 for teaching and 60 for the roll-off. Each board turn uses 12 seconds plus a two-second handoff. Add five per shop prompt, two per star check, eight per casino wager or star pick, three per block and eight per immediate credit rescue. Base turns absorb routine item and navigation decisions. Duel and Star Challenge take 30 seconds, Solo 20, Chance ten, Trickster five and Boss ten. Add 25 for Survival or 15 plus two per tie flip for auction. Betting overlaps the first ten contest seconds. The auction actor is approximated by the round controller per team.

Each scheduled game uses nine seconds of instructions, six ready-up, 30 play and five transition. Add 15 seconds of interruption per 20 moves, then 45 for results plus 15 per award and 45 for sudden death if needed. Exclude joining and voluntary breaks. The slow scenario simultaneously increases ordinary turns by five, handoffs to five total, ready-up by five, play by 15 and interruptions to 45. Single-variable rows isolate each increase. These assumptions use the Q291 window and count the handoff once.

Gaps run from the end of a person's activity to their next active segment, including the final wait for results. Count the mover, scheduled participants, contest lineups, Chance nominee, Survival, auction proxy, actual blockers and sudden-death nominees. Optional gaps add accepted bet slips. The totals omit passive viewing, private browsing, conversation, declined reactions and unrecorded team deliberation. Segments approximate continuous involvement. The model does not reproduce network lag, human decision distributions or the exact order of every nested effect.

The slower trial length is the longest tested count in each roster with modelled p95 at or below two hours. The near-90 counts are selected from the reference grid. Percentiles use nearest ranks over 100 matches per cell. They show variation in event counts under fixed assumptions, with much larger uncertainty from real human pacing. No duration defaults were changed.
