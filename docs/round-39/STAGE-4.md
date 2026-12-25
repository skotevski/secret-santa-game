# Stage 4 · Encounters, shared bets and selective shopping

**The biggest difference in star purchases came from how teams shopped.** Over 1,200 games per strategy, balanced teams bought 9,271 stars under Stage 3 rules, 9,037 with live encounters and 8,973 with spectator bets too. That's a 3.2% drop overall. Switching everyone to selective shopping brought the full result to 10,467, up 16.6% from balanced. Saving every coin for other purposes still produced the most purchases at 10,971.

[Comparison tables](STAGE-4-TABLES.md) · [Raw totals](stage4.jsonl) · [Stage 3](STAGE-3.md) · [Rules](../handoff.md#landing-encounters)

## What changed for players

- **Selective shoppers could afford more of the stars they reached.** They spent 26.16 coins per team in shops versus 57.36 for balanced teams. They reached fewer star offers (12,601 versus 13,768) but came up short only 16.9% of the time versus 34.7%. They still bought 21,737 items. These are whole tables playing the same way. This cannot tell us who wins at a mixed table.
- **Boss had the largest immediate effect on cash.** Across 2,100 balanced encounters, Boss removed 21,004 coins net. Teams fell below the asking price 820 times and crossed back above it 313 times. This includes changes to the asking price itself. Chance moved money and stars between teams and changed the lead 360 times in 2,831 visits. Balanced teams made 18,792 physical casino visits with a net loss of 33 stars there.
- **Debt was usually brief, with a clear risk for heavy spenders.** Of 901 debt episodes, 890 cleared in an average of 6.38 board moves across all teams, including immediate recovery. Eleven of 9,600 games ended with debt. Opportunistic shoppers went into debt in 332 of 1,200 games, compared with 76 balanced and 58 selective. Only Duel losses opened episodes. Credit could deepen them. The −10 floor held.
- **Bets can make losses feel more frequent.** With balanced teams, games with three closely spaced losses rose from 1.5% to 7.3% when bets were enabled. In 51.3% of team appearances the team faced at least two direct item attacks during the game. Leaders at the previous turn's end received 55.4% of attacks. In 31.8% of games a team behind on stars halfway through reached at least a tie for first before awards.

### Betting needs another test

Across all layouts, bots placed 129,342 bets from 270,564 funded spectator opportunities. The wallet rejected 4,367 attempts. Players staked 629,595 coins and got 554,156 back, **losing 12.0%**. This is a result of the provisional odds and random choices. The no-bet comparison produced 75,830 star purchases against 75,288 with betting.

A [repeatable test](stage4.test.cjs) also found an advantage for a patient bettor. At a 15-coin star price, one spectator bets six on side A. With 1 ms left, another bets two on B. At lock, B pays five including stake. If the Duel is a fair coin flip, the late bettor either loses two or makes three, averaging **+0.5 coins**. A further bet can change the payout. This is conditional on the imbalance and timing, with no guaranteed profit. Test late selective bets against random bets and abstention before choosing a payout formula. Dynamic odds remain intact.

### Eleven players

| Layout, balanced bots | Star purchases per game | Short at star | Games with debt out of 100 | Estimated encounter time | Other board moves between a person's turns |
| --- | --- | --- | --- | --- | --- |
| Five pairs and a solo | 8.95 | 42.8% | 18 | 5.09 min | 11 for a pair member, 5 for the solo |
| Four pairs and a trio | 8.41 | 38.1% | 6 | 4.20 min | 9 for a pair member, 14 for a trio member |

The six-team game has 240 board moves against 200 for five teams. Selective shopping cut the shortfall rates to 25.1% and 23.2% respectively. In the five-team layout, pair and trio members each lost about 0.20 coins per eligible betting opportunity across all strategies. The trio has three people drawing on one wallet. That creates more exposure per team. Keep both layouts in testing and measure time between meaningful decisions, especially for the trio. Scheduled games, reactions and bets can all break up the gap between moves.

## Seven parts and their assumptions

[Match integration](match.cjs) uses the existing schedule, prices, pawn bags, movement and wallet. [Encounter settlement](encounters.cjs) records teams, before and after balances, star changes, leading teams, choices and ledger ranges. [Markets](markets.cjs) handles reservations, deadlines, locked payouts and auction ties. Those mechanics can be tested separately from the probabilities below. The following trial choices are simulation inputs, pending playtests.

1. **Duels.** Alternate individual and team formats in shuffled pairs, with solo fallback and rotating trio roles. Shortlist up to three rivals with double weight for teams ahead. Protect poor nonleaders and use non-coin stakes against the richest protected fallback. Bots spin half the time, otherwise prefer a listed leader. Stakes follow opponent selection. Compulsory funded bets target 20–30% of ordinary price within the cap. Either side can propose the maximum funded raise (35% proposal, 50% acceptance). Of 5,570 proposals, 2,696 were accepted. Trial win rate is 50%. Eligible items join the menu after the first third with 65% probability, stars in the last third with 25%. Special stakes enter after the first third at 15% or when needed. Bots choose uniformly from offers. Theft samples an occupied bag and item, discarding the first item if full. Dice transfer up to three steps while leaving one. Swaps and remote levers are used immediately. A ticket pays the minimum chip from the bank half the time. Insurance protects the loser's star while the winner still gains one. On entering eligible debt, half try credit immediately, the rest wait for a casino. Profiles are uniform.
2. **Solo.** Use the 50/40/10 coin, item and movement draw. Convert unusable movement into coins. Offer hard mode 20% of the time when funded. Half accept. Model 60% standard and 35% hard success, with double prizes or a five-coin hard loss.
3. **Boss.** Deal the historical hidden hand, reveal a random alternative and switch half the time. All eleven outcomes occurred. Survival includes everyone with a 50% loss chance per team and one eight-coin charge per losing team. Bounties pay ten for defeating a marked leader over two circuits. Redraw unavailable bounties or expired Surge actions. Auction teammates can revise one private bid until 15 seconds. Bots bid uniformly from zero through the lesser of 15 and spendable cash. Of 1,480 auctions, 243 needed tie flips. Heads escape, identical flips repeat, and only the lowest loser keeps their bid and takes the hidden penalty.
4. **Trickster.** Use the historical 15/45/40 groups and weighted legal redraws. Bags exchange actual items. Borrowed Time passes the steps actually lost to the other pawn. In nine cases no disruptive option remained, so the simulation moved back two edges. Mystery purchases sample item IDs 0–2. Both are provisional.
5. **Chance.** The mover stops the first two reels. A nominee from the first team stops the third on another team. Uniform stops approximate timing without a deadline or skill model. Debt stays put. Impossible exchanges redraw among legal ordinary choices for those teams. The 1% draw adds one slot to twenty. It appeared 297 times over 22,876 visits and landed ten times. An early run reused identical reel sequences across layouts and got zero stops. The published run separates new streams by layout and separates inclusion from stopping. A [100,000-seed first-visit check](reel-check.cjs) gave 1,006 inclusions and 41 swaps, consistent with about 48 expected swaps. The check isolates reel selection and skips coin transfers.
6. **Spectators.** Duels, including Star Challenges, and Solo open private individual bets for other teams. Edits and cancellations reserve shared money in arrival order. Warn at seven seconds and lock and reveal together at ten. A unit is ordinary price divided by ten, rounded with minimum one. Choices are one to three units capped by available cash. Seed each side with two units, divide total pool by that side's pool, cap at 3× and round gross coins at lock. Only profit counts as new earnings. Bots try to bet half the time, choose sides uniformly and submit once. A trial special appears in 20% of markets, attracts 10% of picks there and pays 3× with independent one-third success. These are logical timers and private views in a local simulation.
7. **Combined play.** The eighth [shopping policy](policy.cjs) buys at most once per visit, skips team duplicates and values items by situation. It reserves the full asking price within six steps, otherwise 80% or 45% when behind on stars, rounded up. The tests include a mixed 11-player trio game where a team spends four in a shop and loses four in a Duel on move 29, leaving one. All three trio members bet from one wallet on that Duel. A team is targeted on moves 26 and 31. Other cases cover auction during Surge, missed shopping, insurance, deferred credit, bag exchanges and last-turn conversions.

## Reading and reproducing the study

Node v26.0.0, version 39.4, seeds 1–100, 40 rounds, 15 starting coins, Stage 3 prices and scheduled payouts. Twelve layouts cover 3–11 players with both solo and trio variants at 7, 9 and 11. Eight policies × twelve layouts × 100 seeds × three conditions gives **28,800 runs**. The control uses Stage 3 rules, including its simplified Duels. Selective has a newly generated control. The other 84 control totals match the saved Stage 3 sales. Every condition has 1,472,000 board moves. Ordinary dice and scheduled winner draws match turn by turn. Routes and later choices can diverge. Policies reuse seeds, so counts are descriptive and correlated.

Lead changes require no shared leader before and after, ranking by stars then coins. Clustered losses mean one team loses net cash or stars at three encounter settlements with gaps of at most one team circuit each. Other events may intervene. Encounter changes include bets, credit and immediate purchases. Timing estimates allocate 30 seconds per Duel or Challenge, 20 per Solo, ten per Boss or Chance, five per Trickster and 15 extra per auction. Betting overlaps instructions. These estimates exclude ordinary moves, handoffs and scheduled games.

Run from the worktree root in zsh or Bash. The study checks wallet and income reconciliation, holds, debt, bags and stars, and replays seed 1 in each layout and policy with bets both off and on.

```sh
set -o pipefail
node --test docs/round-39/stage*.test.cjs
node docs/round-39/reel-check.cjs
node docs/round-39/encounter-study.cjs | diff -q docs/round-39/stage4.jsonl -
node docs/round-39/stage4-tables.cjs | diff -q docs/round-39/STAGE-4-TABLES.md -
```

To replay the mixed case from the worktree root, run

```sh
node <<'JS'
const {run}=require('./docs/round-39/match.cjs')
const r=run({players:11,trio:true,rounds:40,seed:1,encounters:true,
  strategy:['aggressive','selective','balanced','movement','aggressive']})
console.table(r.book.entries.filter(e=>e.turn===29))
JS
```

**Recommendation for review before Stage 5.** Keep prices unchanged. Connect scheduled rewards, secret awards and final standings before judging which strategy wins. Compare mixed tables and late betting, then vary match length and measure idle time. The current evidence concerns provisional models and does not require changing an approved rule.
