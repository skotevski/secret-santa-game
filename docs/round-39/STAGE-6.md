# Stage 6 · Balance and player experience

**The biggest repeatable advantage came from choosing larger casino chips while still pursuing stars.** At three awards, that team won 486 of 1,200 matches versus 394 under normal play. At zero awards it won 362 versus 369. The advantage showed up again on fresh seeds. The scoring decision below is the first one I would review.

[Detailed comparison tables](STAGE-6-TABLES.md) · [Methods, seeds and commands](STAGE-6-METHODS.md) · [Stage 5](STAGE-5.md) · [Approved rules](../handoff.md#consistency)

All eight investigations ran in Round 39. The 143,700 match runs include repeated controls and matched variants. They span 3–11 players across 12 layouts. Award comparisons reuse completed matches. Stage 5 remains the control, with unchanged starting funds, prices, payouts, odds, category rules and 40-round default. Trials model behaviour, skill and elapsed time. No live sessions or production changes.

## 1. How should uneven teams compete?

A solo has fewer chances to produce an individual winner. A trio can have several chances. Paying only once per winning team helps, but the size difference survives.

| Eleven players, 300 matches per condition | Equal share | Current mix | More team contests | More representatives | Same prize count, random teams |
| --- | ---: | ---: | ---: | ---: | ---: |
| Five pairs and a solo, solo win rate | 16.7% | 12.7% | 16.0% | 15.7% | 14.7% |
| Four pairs and a trio, trio win rate | 20.0% | 31.0% | 20.7% | 21.0% | 19.7% |

The last column pays exactly as many teams in each round as the current mix, including the finale, and randomly assigns those winning team slots. The trio gap largely closed even with the same prize supply. This diagnostic suggests that access to wins matters. It is unsuitable as an actual scoring rule because it discards performance.

**Try more team-scored games while keeping the 60/40 participation split.** This preserves all-player appearances. Increasing representative games leaves more people watching. Simply averaging individual scores can favour smaller groups because their averages vary more. At eleven, the solo won 21.0% under averaging. At seven and nine, some gaps persisted across variants. A share from 300 games can vary by roughly 4–6 percentage points. Test real scoring formats before locking a catalogue or giving solo players extra resources.

## 2. Why the casino matters

The designated team played against balanced opponents. Each row covers the same 1,200 layout and seed combinations.

| Behaviour | Stars purchased | Casino net coins | Wins with zero awards | Three | Five |
| --- | ---: | ---: | ---: | ---: | ---: |
| Normal | 2,717 | −1,293 | 369 | 394 | 389 |
| Avoid detours | 2,887 | −15 | 404 | 261 | 215 |
| Largest affordable preset | 2,601 | −3,989 | 362 | 486 | 520 |
| Seek a wager target | 1,878 | −7,547 | 203 | 471 | 596 |
| Seek and repeatedly go all-in | 274 | −121,013 | 9 | 115 | 229 |

At three awards the large-chip team received 654 wager awards and 566 earnings awards, versus 378 and 385 normally. A win can help Casino Ace, Top Earner and Best Round. The stake can help High Roller. A later loss lowers net profit but leaves earlier fresh earnings intact under Q255. This is why coin losses and a competitive advantage can coexist. Immediate credit explains the small remaining loss in the avoidance row.

Repeated all-ins hurt badly. In a nine-player trio-layout match, seed 1599, team index 0 staked 166,679 coins cumulatively through repeated payouts, earned 120,755 fresh coins across all sources, ended with 38 coins and lost. This extreme path also makes the average casino loss sensitive to a few runs. Check display limits and arithmetic before offering real all-ins.

### Q365 · How should casino outcomes count toward the ceremony?

On **fresh seeds**, I replayed the same completed matches through four scoring calculations. Each column below shows wins out of 1,200 for the designated team. Only the first column uses approved scoring. Diagnostic columns refill vacancies under the same three-award cap. They cannot predict how people would adapt to new rules.

| Policy | Approved | Remove High Roller only | Separate casino earnings only | Both changes |
| --- | ---: | ---: | ---: | ---: |
| Normal | 345 | 339 | 348 | 347 |
| Avoid | 225 | 239 | 290 | 300 |
| Large chips | 419 | 394 | 376 | 348 |
| Wager target | 471 | 407 | 314 | 263 |
| Normal when rivals bet large | 282 | 300 | 320 | 350 |

- **A. Keep Q255 unchanged.** All fresh receipts count. Simple to explain, with a repeatable incentive to wager more.
- **B. Separate casino receipts from Top Earner and Best Round. Recommended.** Keep High Roller and Casino Ace. Casino, credit and free ticket proceeds still change the wallet. They stop helping the two general earnings awards. This preserves all six categories and narrows the large-chip advantage from 74 to 28 wins on fresh seeds. It creates a specific exception to the fresh-income rule. Spectator profits continue to count.
- **C. Make B's change and retire High Roller.** Large and normal end up one win apart. The wager-target team falls below normal and the ceremony has only five categories, including just one wager category. That reduces variety and makes a five-award ceremony harder to fill.

Removing High Roller alone left a sizeable difference. B is the smallest tested change that addresses repeated credit across groups and retains the catalogue. It still leaves a disadvantage for casino avoidance. No option has been adopted. The next controlled check should compare B against A with mixed opponents, especially short games and players who usually bypass the casino.

## 3. Steve's performance-based betting idea

The new trial uses results already visible in the current match. It gives more weight to the relevant skill category, accounts for the number of competing sides and dampens early streaks. For a team Duel it combines the actual participants. A player with no results starts at the contest's ordinary chance. A performance quote stays fixed throughout the betting window. The same private reserves, edits, lock, reveal, payout cap and shared wallet apply.

| Pricing | Return on all coins staked by random bettors | Probability error, lower is better | Return for designated late-price shoppers |
| --- | ---: | ---: | ---: |
| Current live pool | −12.3% | 0.2682 | +17.7% |
| Player performance | +1.0% | 0.2476 | +10.7% |
| Half performance, half live | −8.7% | 0.2530 | +3.8% |
| Equal odds | +0.7% | 0.2500 | No qualifying prices |
| Contest difficulty alone | +0.03% | 0.2454 | +5.0% |

**Performance pricing removed the reward for waiting.** The same 2.25× threshold applied immediately or just before lock produced identical performance bets, stakes and returns. Live odds produced only five early bets, versus 4,501 late bets. Prices change while others bet, and an accepted bet can still move its own final payout. Coin returns measure profitability, not necessarily victory. The live late shopper won 369 games versus 360 for the random reference, a difference consistent with noise.

**It still paid too much for some underdogs.** In this model a player backing long prices earned 10.7% even with performance quotes. On the same 6,719 live-market contests, player history predicted outcomes less accurately than contest difficulty alone (0.2473 versus 0.2455). The difference grew after simulated skill reversals. The estimator had little relevant history, and team results are noisy evidence about an individual. The difficulty control also knows the assumed Solo success rates. Real games need measured rates.

**Next trial.** Use difficulty as the starting quote, then allow a smaller performance adjustment only after several comparable results. Compare it against difficulty alone on unseen sessions. Track whole-coin rounding, cold starts and whether underdog bets still pay too well. Keep the live formula as the official control. A 50/50 blend retained most of the random bettor loss.

## 4. Awards and comebacks

Across 1,200 games per length, three awards displaced 44.9% of sole leaders at 10 rounds, 36.8% at 20, 28.0% at 40 and 24.4% at 60. At 40 rounds, only 33 of 420 leaders ahead by at least two stars lost after three awards. The biggest risks are close finishes and short games.

At 40 rounds, one team swept all three awards in 14.4% of games. Of 1,189 ceremonies containing both a wager and earnings card, 513 gave a team at least one from each group. Replacing High Roller alone changed 139 winners. Minigame Champion was next at 131. Five awards fell short in 296 short games and 20 standard games.

Keep three provisionally for standard play. Test zero, two and three for short sessions. One award actually displaced more leaders at ten rounds than two, so reducing the cap does not always make the ending less volatile.

## 5. Skill profiles

A team of reflex, memory, observation or communication specialists facing all-rounders won 30.6–33.5% versus 32.8% for the reference team. None showed a clear overall advantage. A team weaker in all four skill domains won 24.4%. Its mean scheduled wins fell from 15.22 to 13.15. These profiles are assumptions. Preserve a broad mixture, some luck and clear practice instructions. Measure comprehension and first-time performance before adjusting prizes.

## 6. Deliberate stress tests

- When rivals preferred one team, direct attacks rose from 2,940 to 6,890. Games with two attacks within a team circuit rose from 453 to 881 of 1,200. The target won 353 versus 394. In the nine-player trio layout, seed 1515, team index 2 faced 20 attempts. Count failed attempts separately from actual harm in playtests.
- Preview camping, rushing the current star, deliberately visiting Boss and withholding active items until the last six rounds all underperformed normal play. Extreme late all-ins won 376 versus 394. No general win advantage emerged from those behaviours.
- An immediate high-risk rescue produced only nine credit wagers. All nine debt episodes cleared. That sample is too small to settle the strategy question. The floor, single-credit rule and transfer accounting held. One hundred transfers between trio-controlled bags created no coins or items.
- A cancelled wager could move a live or hybrid quote right before lock. The performance and fixed quotes stayed put. Deliberately throwing early games did not improve the collaborating pair's combined win count in any pricing model. A participant's teammate cannot bet on their own contest.

## 7. How long might a party take?

The [clock model](timing.cjs) runs from team selection to results, including instructions, betting overlap, actual encounter counts, shop decisions, handoffs and ceremony. These are budgets, with no human timings yet.

| Teams | Median at 40 rounds | Rounds to test near 90 minutes | Slower-group rounds to test under two hours |
| ---: | ---: | ---: | ---: |
| 2 | 64 min | 58 | 52 |
| 3 | 76 min | 48 | 44 |
| 4 | 88 min | 40 | 36 |
| 5 | 100 min | 36 | 32 |
| 6 | 112 min | 32 | 28 |

**Eleven with a solo** means six teams. At 40 rounds, waiting the full five seconds on each handoff pushed 99 of 100 sessions over two hours. The 32-round reference median was 90.1 minutes. **Eleven with a trio** means five teams. The 36-round median was 90.3 minutes.

At 40 rounds, the median longest gap between required actions for a trio member at eleven was 5 minutes 28 seconds. The 95th percentile was 7 minutes 3 seconds. Counting successful bet submissions reduced the median by only five seconds. The corresponding pair member's median was 4 minutes 4 seconds. Check engagement during those gaps. Looking at the shared screen and talking are meaningful experiences the clock cannot infer.

## 8. Provisional defaults and next review

| Area | Recommendation |
| --- | --- |
| Economy | Retain 15 starting coins, 15 first star, +2 in the reference studies, existing shop prices, debt floor and credit rules. Recheck the long-game rise separately. |
| Scheduled games | Keep 4/6 prizes, one payment per winning team and the 60/40 split. Prototype more team-scored all-player games while preserving individual and alliance variety. |
| Casino and encounters | Keep current chip ladder, access, frequencies and payouts while deciding Q365. Track very large repeated all-ins. |
| Spectators | Preserve live pricing for comparison. Test smaller performance adjustments against difficulty alone. Do not rely on betting to fill long waits. |
| Awards | Keep three as the reference and zero to five as host choices. Review Q365 before implementing a scoring exception. |
| Length | Keep 40 as the control. Try the roster-specific counts above. Check the five-second handoff and real minigame lengths with people. |
| Human validation | Record wait between actions, individual decisions, teaching, readies, handoffs, casino use, reactions to repeat attacks and whether players can explain award reversals. |

No production or greybox work has started. The simulation cannot determine what feels fair or fun to a group of friends.
