# Stage 5 · Who wins after the finale?

**The provisional minigame mix favours larger teams.** Solo teams won less often than an equal share in every odd roster. Trios won more often in all three layouts. The results moved much closer to equal shares when each all-player game produced one winning team. Keep both 11-player layouts and test the participation mix before changing prices or giving teams special resources.

[Comparison tables](STAGE-5-TABLES.md) · [Stage 4](STAGE-4.md) · [Match](match.cjs) · [Competition rules](competition.cjs) · [Tests](stage5.test.cjs)

## 1. Scheduled games and team rewards

The simulation pays four coins per winning team, six in the final game. Each team gets one prize and one scheduled win even when several teammates win. A temporary alliance can reward several teams. The wallet records each payment before closing that round. Individual appearances, selection method and wins are logged separately.

The trial [60/40 schedule](../roadmap.md) puts everyone in 24 of 40 games, including the finale. In the other 16, each team fields one representative. Automatic selection gives extra weight for appearances behind the team's most active member and consecutive rounds missed. Nominations permit any teammate and the bot samples by skill weight. Solos therefore play all 40 games. Pair members averaged 32 and trio members 29.33. In the sample a trio member missed seven consecutive scheduled games. Check how that feels alongside turns, Duels and spectator decisions.

**Simulation assumptions.** Thirty numbered slots approximate a catalogue. All-player slots include six team contests, six individual free-for-alls, four shuffled alliances split as evenly as possible and two one-versus-rest contests. Representative slots split six automatic and six nominated. Shuffle each pool once, use every eligible slot before cycling, and shuffle the participation schedule with the final round reserved. Each side's winning weight is its members' average skill, initially equal. A player's individual win probability depends on the format. These are probability models without playable minigames or measured player skill.

## 2. The six secret awards

[Q255 and Q256](../handoff.md#consistency) now operate on the completed match. The ceremony reads the closed ledger and recorded Duel outcomes. No shopping or movement decision reads the awards.

| Group | Evidence used |
| --- | --- |
| Wagers | High Roller totals actual casino coin stakes, including credit. Casino Ace totals signed profit on those wagers. Neither includes spectator bets, refunds or star wagers. The trial free ticket has no player stake and its bank gift counts only as fresh earnings. |
| Earnings | Top Earner totals new receipts. Best Round uses the largest single round including scheduled prizes. Opening funds, refunds, returned principal and returned deposits are excluded. Actual incoming transfers count. Later losses do not erase earlier gains. |
| Competition | Minigame Champion counts each scheduled team win once, including the finale. Duelist counts ordinary Duels and Star Challenges. Solo and casino wins add neither. |

The frozen Round 38 category ordering prioritises distinct groups among unique winners, then other positive unique results, then tied categories. Each tied fallback draws one winner. No category repeats. Any cap from zero to five works, with no filler. Cards use the same order and tie draws across caps.

## 3. Standings and the deciding game

The match records standings at 25%, 50% and 75% of rounds, immediately before the last scheduled game, after it, and after every award. Rank by stars then actual signed coins. The last scheduled prize shifted the entire leading group in 16 of 1,200 balanced games before awards. It can also affect earnings and scheduled-win awards.

All teams tied exactly for first nominate one representative each for sudden death. Any trio member is eligible. The simulation draws a nominee uniformly unless supplied, then samples the winner by skill. The result preserves tied scores alongside the decisive winner and finishing order. In the 40-round balanced sample three games needed sudden death at the default cap.

## 4. Does shopping pay?

Across 9,600 mixed tables each strategy occupied each team once per layout and seed, covering every opening position on those boards. Each strategy made 4,600 appearances. An equal share across that mix is 26.1%. Different rotations can also change opponents.

| Strategy | Wins with zero awards | With three | With five |
| --- | ---: | ---: | ---: |
| Selective | 34.3% | 27.5% | 25.8% |
| Conservative | 28.2% | 27.5% | 27.1% |
| Balanced | 24.1% | 26.9% | 27.5% |
| Saver | 33.3% | 24.4% | 21.9% |
| Aggressive | 20.9% | 25.4% | 26.7% |

Selective beat conservative by just two wins at three awards. The paired uncertainty range for their difference spans −2.2 to +2.3 percentage points. Neither has a convincing lead. Savers bought the most stars but averaged 0.55 awards versus 0.88 for aggressive shoppers. Much of that gap came from High Roller and the two earnings categories. The results support keeping multiple approaches in the next test.

**Casino incentives deserve the closest look.** In 1,200 matched balanced games one designated team stopped seeking the casino and bypassed the optional detour. It bought 2,823 stars versus 2,609 and won 390 versus 338 games without awards. With three awards it won only **227 versus 354**. It received zero wager awards versus 362, and 155 earnings awards versus 374. Immediate Duel credit remained possible. The route, wallet, subsequent choices and opponents can all change. This measures the whole strategy. It does not establish that deliberately farming wagers is optimal.

**Spectator betting.** Abstaining improved wins from 338 to 383 without awards. With three awards the comparison was 354 to 356, a difference too small to call. Under ordinary betting the test teams lost 2,717 coins net but received 6,855 in eligible fresh bet profits across winning slips. That follows Q255. They received 229 Top Earner awards versus 191 when abstaining. Monitor whether players can chase awards profitably despite losing coins.

**Steve's performance-based odds idea, saved for later.** Keep the current live pools for this baseline. In a separate comparison, estimate each side's chance from results available before the contest, distinguish formats and opponents, and start newcomers near the equal-skill estimate. Compare fixed performance quotes with live pools and a blended version. Test cold starts, changing skill, deliberate losses, late betting and unequal team sizes. Check whether estimated chances match observed wins, then compare wallet losses and final win shares. No performance-based odds were applied here.

## 5. Fairness, skill and comebacks

The initial 100 games per layout were too noisy to judge odd rosters. A separate 1,000 seeds per odd layout per condition produced the following 11-player results with three awards.

| Layout | Equal share | Mixed formats | Approx. 95% range | All-player games decided by team |
| --- | ---: | ---: | ---: | ---: |
| Five pairs and a solo, solo wins | 16.7% | 12.1% | 10.1–14.1% | 17.3% |
| Four pairs and a trio, trio wins | 20.0% | 26.2% | 23.5–28.9% | 20.8% |

The solo averaged 8.74 scheduled wins versus 11.13 per pair. The trio averaged 13.66 versus 11.89. Multiple people give a team more chances in individual and shuffled contests. Award credit amplified the gap. The all-team comparison changes both exposure and total prize supply, so isolate those effects before choosing a format mix. The uneven team always has the last team ID, while opening order varies by roll. For 11 with a trio, the first mover won 240 of 1,000. Check this on fresh seeds and rotate roster IDs before inferring a seat advantage.

In the skill sensitivity run, doubling every member's weight on one team increased its mean scheduled wins from 15.29 to 20.42 and its match wins from 354 to 547 of 1,200. The weight applies to scheduled games and sudden death only. A doubled weight does not imply twice the probability of winning.

With 20 of 40 rounds completed, teams one, two and three or more stars behind won 20.1%, 12.2% and 8.2% of the time with three awards. At 30 rounds those rates were 19.0%, 10.2% and 4.8%. A late recovery is possible but unusual from three stars back. These are per-team chances across rosters.

## 6. How much does the ceremony decide?

In balanced games, three awards displaced a sole leader in **44.9%** of 10-round matches, **28.0%** at 40 rounds and **24.4%** at 60. Five raised the 40-round rate to 34.4%. Three awards were available in all 1,200 default-length games. Five fell short in 20 of them and in 296 short games.

At 40 rounds with three awards, at least one team took multiple awards in 76.8% of games and swept all three in 14.4%. Two-team games necessarily give someone multiple awards when three are granted. Existing leaders received 38.4% of cards. Keep three as the trial default and test how players perceive both reversals and runaway wins, particularly in short games.

## 7. Stage 4 comparison and replays

The [paired run](stage5-pairs.jsonl) reproduced all 96 Stage 4 sales totals. Calendar order and ordinary dice matched turn by turn. Applying the new ceremony retrospectively to Stage 4 gives a consistent winner comparison. Scheduled winners differ by design. The same 4/6 prizes now pay 219.06 coins per match on average across layouts versus 162 because multiple teams can score. Balanced tables bought 9,510 stars versus 8,973, and came up short at 30.8% of offers versus 34.7%. The prize model and paths both contribute.

These cases use eleven players, five pairs and one solo, balanced shopping, 40 rounds and three awards unless indicated. Team numbers below start at one. Code indices start at zero.

| Seed | What happened |
| --- | --- |
| 4 | Team 3 earned Best Round with 27 fresh coins and High Roller with 88 staked, despite only two coins of casino profit. It went from one star to three and overtook Team 4. |
| 13 | Team 2 trailed 0–3 halfway, bought a star on move 228, won a Star Challenge on move 240 and got Best Round. Its 74 coins broke a three-way tie on stars. |
| 50 | Teams 5 and 6 finished on three stars and 47 coins. Player 10 represented the pair. Solo player 11 won sudden death. |
| 83 | Team 4 lost eight and five in consecutive Duels on moves 229 and 230, then lost five on credit. It finished at −7 with three stars. |
| 7 | Team 2 faced ten direct item attacks including moves 199 and 200. Targeting counts include attempted attacks. |
| 29, trio layout | The leading trio swept Duelist, Casino Ace and Top Earner, going from four stars to seven. The runner-up had two. |
| 52, opportunistic | Team 2 netted 64 coins from bets, won Top Earner and won the four-star tie on coins. This is an outlier under random picks. |
| 26, ten rounds and cap five | Casino Ace and Duelist had no positive result. Four categories qualified, including a tied High Roller draw. |

### Reproduce

From the board-design worktree root in zsh or Bash, Node v26.0.0. All files are local. The runs use version 39.5. Passing `competition: {}` enables the simulation. Omitting it keeps earlier versions available. [Study rows](stage5.jsonl) contain 27,600 matches across 192 combinations, seeds 1–100. Award caps reuse each completed match. The paired and diagnostic scripts repeat some of those games. [Odd-roster checks](stage5-checks.jsonl) and [team controls](roster-control.jsonl) add 16,000 games on seeds 101–1,100. No tuning or production changes.

```sh
cd docs/round-39
set -o pipefail
node --test stage*.test.cjs
node encounter-study.cjs | diff -q stage4.jsonl -
node championship-study.cjs | diff -q stage5.jsonl -
node stage5-pairs.cjs | diff -q stage5-pairs.jsonl -
node stage5-checks.cjs | diff -q stage5-checks.jsonl -
node roster-control.cjs | diff -q roster-control.jsonl -
node stage5-tables.cjs | diff -q STAGE-5-TABLES.md -
node <<'JS'
const {run,replay}=require('./match.cjs')
const {settings}=require('./championship-study.cjs')
const args=settings({players:11,trio:false},'balanced',50)
const r=replay(JSON.parse(JSON.stringify(run(args).record)))
console.dir(r.competition,{depth:5})
JS
```

The study checks payouts, coin balances, fresh earnings, Duel counts, cap limits, scheduled participation and ordinary dice. It replays the first seed in each condition. The comparison uses 10, 40 and 60 rounds with the same +2 price rise as Stage 4 to isolate length. The focused team rotates by seed. Mixed tables use a seeded permutation of the eight policies and all eight cyclic shifts. Intervals use 1.96 standard errors over 100 seed-level averages or paired differences. The additional odd-roster intervals use the binomial approximation for 1,000 games each. These describe simulation variation. They do not measure human behaviour or correct for testing many comparisons.

**Next review.** Prioritise roster fairness and casino award incentives. Separate the number of winning teams from the chance that each team wins, then compare casino participation at different levels of risk. Keep live betting and current balance settings as controls. The remaining milestone work includes strategy stress tests, full timing and idle-time sensitivity, and verification with real players later in the roadmap.
