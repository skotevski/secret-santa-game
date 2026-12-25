# Stage 7 · Integrated results and decisions

**Q365 B is implemented in the simulation.** Keep it. The repeatable benefit of chasing casino wagers largely disappeared at 40 and 60 rounds. Ten rounds still give the ceremony a great deal of influence. After review, Steve chose Q366 B for the first playable test.

[Generated comparisons](STAGE-7-TABLES.md) · [Milestone review, controls and replay](MILESTONE-1.md) · [Stage 6 baseline](STAGE-6.md)

These are 128,400 simulated match runs, including matched variants and repeated controls. The twelve layouts cover three through eleven people. Only the scoring exception is approved. The combined experiment also changes the minigame mix, automatic selection and odds. All figures below describe bots.

## 1. What Q365 B changed

A team stakes 10 at the casino and receives 20. It has 10 more coins to spend. High Roller records the stake and Casino Ace records the net gain. Top Earner and Best Round get zero from that play. This also applies to casino credit and free ticket proceeds. A spectator gaining 10 from a bet still gets 10 towards both earnings awards. All six categories remain available.

Each cell shows the designated team's wins out of 1,200 at three awards, scoring the same play under Stage 6 → B.

| Casino behaviour | 10 rounds | 40 rounds | 60 rounds |
| --- | ---: | ---: | ---: |
| Normal | 329 → 331 | 355 → 354 | 360 → 339 |
| Avoid voluntary visits | 228 → 276 | 219 → 284 | 231 → 311 |
| Biggest affordable preset | 452 → 397 | 430 → 375 | 435 → 365 |
| Seek a wager target | 600 → 408 | 477 → 339 | 459 → 338 |

At 40 rounds, large bets beat normal by 1.8 percentage points with a margin of ±2.6. Avoiding the casino still cost 5.8 ±3.1 points despite buying 243 more stars across the sample. At five awards, large bets won 398 versus 329. Stakes and net profit still have dedicated awards.

**Short games warrant a separate playtest.** With ten rounds, chasing won 203 versus 338 without awards and 408 versus 331 with three. In the balanced intro trial, 229 of 1,200 games had no star sale. Three awards displaced 494 of 1,185 outright leaders. Try the same short session with zero, two and three awards and ask players to explain the finish. Keep three as the standard comparison and the host range at zero to five.

## 2. Participation and team size

Keep 24 all-player games including the finale and 16 representative games at 40 rounds. The trial doubles team-scored slots from six to twelve in each full pool of 18 all-player games. Three individual games, two alliances and one asymmetric game remain. Giving priority to the longest-waiting person after two missed games in automatic selections reduced the share of trio members missing four consecutive games from 9.9% to 5.2%. For pairs it fell from 1.5% to 0.7%. Nominations stayed free. A solo played all 40 games, a pair member averaged 32 and a trio member 29.3.

The additional 1,000 matches per cell used fresh seeds after the initial 400. Each percentage is the uneven team's win rate.

| Roster | Equal share | Stage 6 | Combined | Team scoring throughout group games |
| --- | ---: | ---: | ---: | ---: |
| 9, solo | 20% | 16.7% | 17.3% | 19.5% |
| 9, trio | 25% | 30.1% | 27.0% | 23.3% |
| 11, solo | 16.7% | 13.3% | 14.1% | 16.7% |
| 11, trio | 20% | 24.5% | 22.0% | 21.6% |

At eleven, the solo averaged 7.82 scheduled prizes versus 8.91 per pair in the combined trial. Scoring all group games by team brought that to 6.78 versus 6.64. This also reduces the supply of prizes from alliances. Individual rates here have roughly ±2–3 points of sampling uncertainty. At seven the combined solo and trio won 93/400 and 144/400 against equal shares of 25% and 33.3%. Seat differences varied by roster. Check opening order again with human decisions.

**Try the richer team mix and automatic wait priority first.** Use the team-only comparison as a fairness check for uneven groups. Test whether different formats can give each team the same opportunity to win while retaining variety. Hold off on extra solo coins or trio penalties. The simulation assumes sides with equal average ability compete equally.

## 3. Spectator odds

The live pool rewarded a spectator who waited until the last instant and picked a payout of at least 2.25×. A price set before betting opens removes the ability to move that price by placing a bet. Long prices can still be profitable even if available from the start.

| Pricing | All random bettors | Late price shopper | Expected shopper return under simulated skill |
| --- | ---: | ---: | ---: |
| Live pool | −12.6% | +16.4% | +16.1% |
| Difficulty only | +0.7% | +4.1% | +5.3% |
| Original performance adjustment | +0.4% | +8.4% | +8.3% |
| Small adjustment | +0.6% | +1.2% | +3.3% |
| Moderate adjustment | +0.2% | +2.0% | +3.5% |

Returns are net coins per coin staked. The small adjustment waits for two equivalent results in that category, gives shared results one-third weight and ignores luck. It changed 49% of held-out quotes. On 6,758 stable contests the prediction error fell slightly from 0.24458 to 0.24442, within sampling uncertainty. On 6,710 contests where abilities reversed halfway it rose from 0.24442 to 0.24479. Stronger adjustments made the reversal problem worse. The simulator already knows the assumed base difficulties, an advantage real games will lack.

Randomised whole-coin rounding took the small model's expected shopper return to +2.4%. It introduces another draw to explain and leaves a residual advantage. Keep ordinary rounding. Random returns still vary by spectator profile and exposure. Test coordinated play, deliberate losing, private betting information and confusion about locked prices with people. Earlier [manipulation tests](STAGE-6.md#6-deliberate-stress-tests) cover only specified bot tactics.

### Q366 · Which odds should the first playable test use?

- **A. Live pool.** Keeps the existing crowd interaction and rules. Other bets can move the payout, with a repeatable incentive to wait.
- **B. Difficulty plus a small performance adjustment, fixed when betting opens. Recommended for a trial.** Gives spectators a stable offer and responds to current-match results. It had the lowest expected shopper return of these three. It needs an explanation and can lag a change in form.
- **C. Difficulty alone, fixed when betting opens.** Easiest to explain and more robust to skill reversals. Long prices remained more profitable than under B and visible player performance has no effect.

Keep C as a comparison if B is chosen. Measure what people understand and how often they wait. The recommendation rests on price stability and betting behaviour. The prediction results alone do not establish an advantage for B. **Decision recorded after review.** Q366 B is approved. Live odds remain the historical comparison.

## 4. Length and progression

| Teams | Rounds near 90 minutes | Reference median range, minutes | Rounds for slower groups | Slow median range, minutes |
| --- | ---: | ---: | ---: | ---: |
| 2 | 58 | 89.3–89.4 | 52 | 114.5–114.6 |
| 3 | 48 | 89.6–89.7 | 44 | 117.6–117.8 |
| 4 | 40 | 87.2–87.7 | 36 | 114.0–114.1 |
| 5 | 36 | 90.0–90.5 | 32 | 116.7–116.8 |
| 6 | 32 | 90.0 | 28 | 115.3 |

These are planning estimates. The slower presets target staying under two hours, with up to three overruns per 100 in a layout. At eleven, five pairs and a solo took 111.8 minutes at 40 rounds, four pairs and a trio 99.7. The latter's trio members had a 95th-percentile longest required-action gap of 6m51s. Counting bets only lowered it to 6m44s. For the planned four-person greybox, ten rounds took 20.7 minutes at reference pace and 27.2 at slow pace.

At 60 rounds, reducing the star price rise from +2 to +1 lowered unaffordable checks from 36.4% to 27.8% and raised sales from 11.58 to 12.89 per match. Rare purchases rose from 6,405 of 49,899 to 7,471 of 55,406. Purchases combine stock, opportunity and bot choices. They cannot establish whether rare stock appears at the right time. Keep +2 as the reference and measure late choices in person.

At 40 rounds, 3,025 closing casino visits produced 395 star offers, 113 selections and 45 gains. At ten rounds there were 93 offers and no selections. Eligibility, acceptance and success are different. Check whether the short game gives players reason to risk a star before adjusting the final six rounds.

## 5. The combined game

Across 4,800 mixed matches per arm at 40 rounds, the share of unaffordable star checks rose from 29.1% to 30.5%. Winners trailing in stars halfway fell from 40.1% to 38.2%. In 12.4% the winner recovered from at least two stars back. Of 414 debt episodes, 410 cleared in an average of 6.27 board turns among those resolved. Six games reached sudden death. The [tables](STAGE-7-TABLES.md#mixed-matches) give encounter totals, opening seats and every award cap.

Selective shopping led the eight rotating strategies at 40 rounds with 30.3% versus saving at 29.0% and balanced play at 26.0%. Selective also led at 60, while saving reached 33.5% without awards at 40. The selective strategy's change from Stage 6 was −0.9 ±2.2 points. Among mixed opponents the wager chaser fell from 39.0% to 27.7% at three awards but reached 32.3% at five. Casino and spectator roles vary with roster and seed. Use the isolated trials for cause and effect.

## 6–7. Integrity and handoff

All 83 tests passed. The eight historical rows, eight Stage 6 studies and seven new datasets reproduced. The [milestone review](MILESTONE-1.md) maps the checks, assumptions, unresolved risks and suggested human test. Milestone 1 is complete. Steve approved the [seven-stage greybox plan](../roadmap.md#approved-greybox-stages) and authorised Stage 1.
