# Stage 3 · What happens when teams can shop?

**The balanced bots spent more on items than on stars.** Across 1,200 matched games they bought 9,271 stars, down 16.5% from 11,109 in Stage 2. That's 7.73 instead of 9.26 per match. They reached 13,806 star checks and were short of cash 4,528 times (32.8%). Movement-focused bots reached even more checks, but couldn't afford 39.1% of them.

[Detailed tables by strategy, roster and item](STAGE-3-TABLES.md) · [Raw comparison](stage3.jsonl) · [Paired turn results](impact.json) · [Stage 2](STAGE-2.md)

**Recommendation for review.** Keep the prices and trial prizes unchanged through the encounter study. The buying bots can purchase two different items on every ordinary visit and tend to favour high prices. Compare a single selective purchase against repeat buying before attributing the shortfalls to item prices. Test mixed opponents once the remaining money flows and awards are available. A higher number of stars purchased by the whole table doesn't establish which strategy wins.

## Two turns that explain the trade-off

Both examples have three people, 40 rounds and the balanced policy. Turn numbers count board moves across teams. The [paired replay](impact.cjs) keeps the match identical until the intervention.

- **A purchase cost the team a star.** Seed 2, turn 46. The solo team paid 8 for Gust, leaving 19. On turn 48 its other pawn passed a 23-coin star. With shopping skipped on turn 46, the team followed the same path on turn 48 and bought the star.
- **An item made a purchase possible.** Seed 4, turn 39. Portal joined the other pawn at p23. One step later the team bought the star at t0 for 17. With active use skipped that turn, the same die led the pawn through the East shop instead.

In 1,035 games there was an active-use turn with a purchase beyond a waiting offer. Skipping that active action on the first such turn removed all purchases on that turn in **536** cases. In 856 games a team missed an offer by no more than its shop spending since its last sale and bought no star that turn. Skipping purchases on its most recent paid shopping turn led to a sale on the original missed turn in **446** cases. These samples are selected for particular outcomes, can overlap and cannot be subtracted to estimate a net effect. Later routes, wallets and star sites can diverge. A purchase on the same turn need not be the same star.

## What the balanced games looked like

Each of the 4,600 team appearances covered 40 moves. Figures below describe the bots.

| Measure | Observation |
|---|---|
| Shopping | 5.43 visits and 7.43 purchases per team. Average spend 59.19 coins on items and 44.85 on stars. |
| Availability | At least one affordable stocked item on 24,260 of 24,980 visits. The budget rule kept the bot from buying on 4,500 affordable visits. On 2,580 visits its highest-ranked in-budget item was sold out. |
| Traffic | East had the most visits (8,287), followed by South (7,859), West (7,686) and the temporary market (1,148). West sold the most items (12,009). |
| Inventory | 4.72 sends, 7.64 uses and 1.74 items left per team. Only 132 voluntary discards across all balanced matches. Bots borrow for immediate use or send to make room. An early version passed situational items back and forth. The reported runs exclude that behaviour. |
| Interaction | 9,997 direct attacks. 2,370 team appearances drew at least two attacks. The simulation recorded 1,344 successful blocks, including protection against lever traps. Eligible bots always respond in time. |
| Attention | About 20 additional counted prompts per team, including 8.54 shop or repeat-buy prompts and 6.60 active selections. This excludes transfer coordination and deliberation over unused options. It measures frequency only. |
| Casino | 18,970 physical visits versus 15,087 in Stage 2. Credit after a Duel is counted separately from physical visits and excluded here. |
| Behind on stars | At the start of their move, trailing teams accounted for 7,806 checks, of which 2,336 were unaffordable. This measures a cash constraint, not eventual comeback chances. |
| Matched outcomes | 757 games had fewer star purchases than Stage 2, 208 the same and 235 more. Casino stars, Heists and Challenges do not count as purchases. |

**Eleven people.** The six-team solo layout averaged 9.36 sales over 240 moves and the five-team trio layout averaged 8.85 over 200. That's 1.56 versus 1.77 purchases per team. The solo layout also generated 114.4 counted prompts per game versus 98.1 for the trio. Preserve both layouts for later timing and fairness work. The ten-player and eleven-player trio figures coincide because these bots coordinate at team level and scheduled prizes still ignore participation.

**Items to watch.** All 30 items were bought and used across the 8,400 strategy matches. Reverse Gear ended in bags 11,910 times. The bot only uses it if it sees the star in its recent trail. Counterfeit Coin was used 219 times and Insurance 314 times. Counterfeit is normally attempted only when short of full price. Insurance has few triggers until more star stakes are implemented. These are reasons to examine bot choices and opportunity counts before changing prices.

## Six parts of the implementation

| Part | Behaviour and limits |
|---|---|
| A · Shops | [Inventory](inventory.cjs) reads the frozen catalogue and seeded shelves through the [historical bridge](historical.cjs). Four-round shared refresh, two unlimited common offers, three finite local offers per shop, tier unlocks and late single copies. Visiting mid-walk never restores the active-use window. Stock, funds and bag consent are checked before charging. |
| B · Bags | Two three-slot bags per team. Distinct free choices, transfers either way, replacement, refusal and first-valid controller rights use the schedule. Transfers preserve copy age. The team view exposes own contents, rival counts, public purchase and rare acquisition notices. The analysis log contains private information and must stay off player screens. |
| C · Movement | [Match loop](match.cjs) connects roll modifiers, Relay, reversal, portals, swaps, Gust and lever actions. A single active use can occur before or after the roll. Bots act after rolling. Passive and reactive items are separate. Reverse Gear retraces recorded steps, skips intermediate visits and resolves the destination. Tripwire's cap survives another replacement. |
| D · Economy and information | Rain Boots, Payday, Loyalty Card, Safety Net, Counterfeit Coin and Time Capsule affect the shared ledger. A 5-coin deposit matures four team rounds later for 15, of which 10 is fresh. Safety Net refunds are excluded from earnings. Compass gives only the owner's team access to the successor until sale. Star Signal respects directed separation and keeps price and queue. |
| E · Attacks | [Powers](powers.cjs) connects personal and shared responses, attacks, trap losses, theft and insured star Duels. An insured Duel pays the winner from the bank. An insured theft fails and the attacker loses the fee. The match records Challenge wins separately from scheduled wins. Full encounter integration remains for Stage 4. |
| F · Behaviour | [Policies](policy.cjs) separate spending preferences from transaction rules. [Study](shopping-study.cjs) compares all seven policies over the same twelve layouts. Mixed policies are supported and replay-tested. This study uses one policy across a whole table to isolate its effect on the economy. |

### Trial assumptions

- Saver buys nothing but uses free items. Conservative reserves the current asking price. Balanced reserves 60%. Aggressive, movement and support reserve 25% and prioritise their category. Opportunistic reserves the full asking price within six directed steps and otherwise spends freely, with priorities varying by distance, position and cash. Base item ranking increases with catalogue price. Bots limit ordinary purchases to two distinct items per visit. The rules support further purchases where legal.
- Market Day draws from West stock and allows one purchase per pass at −3, minimum one. The unresolved Lucky and Unlucky shop token is modelled as −3 or +3 for that visit. Loyalty Card takes another 4 off the next item, floor zero except at the market. The late-game filter checks future action windows and allows team transfers. It cannot predict every future landing or target.
- Counterfeit uses the preview's 25% catch rate and fine up to five, with half price rounded up. Safety Net refunds half the first qualifying wager loss, rounded down, after the modelled session. The refund does not change that session's subsequent bets. Detour chooses the exit farthest from the current star at the next ordinary fork, leaving casino commitment to the mover.
- Star Heist uses **17.5% defender success**, the midpoint of an unmeasured target. Star Challenge uses a **50/50** individual outcome. Bots immediately accept eligible defences. Tests exercise refusal, invalid responses and the five-second timeout. These assumptions are simulation inputs, not measured human skill or response times.
- The Stage 2 dice, roster, 4/6 scheduled prizes, +2 star rise and 40 rounds are unchanged. There is no full Boss, Trickster, Chance, Solo, betting or minigame participation economy yet. No production work or tuning was performed.

## Reproduce

Run at the board-design worktree root with Node v26.0.0 in zsh or Bash. No dependencies to install. The first two comparisons preserve the Stage 1 and 2 controls. The final two reproduce this study.

```sh
set -o pipefail
node --test docs/round-39/stage*.test.cjs
node docs/round-39/compare.cjs | diff -q docs/round-39/stage1.jsonl -
node docs/round-39/study.cjs | diff -q docs/round-39/stage2.jsonl -
node docs/round-39/shopping-study.cjs | diff -q docs/round-39/stage3.jsonl -
node docs/round-39/impact.cjs | diff -q docs/round-39/impact.json -
```

[Stage 3 tests](stage3.test.cjs) add 15 cases for 36 total. The study runs seeds 1–100 per roster, rebuilds the 1,200 Stage 2 controls and checks ordinary dice and scheduled winner draws against each strategy. It reconciles wallet flows and every item copy, checks bag limits, nonnegative stars and debt floors, and replays seed 1 for all 84 policy/layout combinations. Seeds are reused across layouts. These descriptive totals are not independent samples of player behaviour.

To inspect a particular replay, set `strategy` to a policy name or one name per team. Omitting it retains Stage 2 behaviour.

```sh
node <<'JS'
const {run,replay}=require('./docs/round-39/match.cjs')
const {record}=run({players:3,rounds:40,seed:2,strategy:'balanced'})
const r=replay(JSON.parse(JSON.stringify(record)))
console.table(r.frames[46].items)
console.table(r.frames[48].starChecks)
JS
```
