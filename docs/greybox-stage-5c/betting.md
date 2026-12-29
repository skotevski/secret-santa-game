# Spectator betting · Stage 5C

Whoever isn't in a Duel, a Solo challenge or a Star Challenge can bet on who wins. Betting stays open for ten seconds, in private. Then everyone sees all the bets together, and only after that is the result drawn. Who wins is still made up, as in [Stage 5B](../greybox-stage-5b/encounters.md#what-is-made-up).

![The TV while betting is open](tv-open.png)

## From start to finish

1. **The contest is final.** Players, difficulty and stake can't change any more. A Star Challenge has already used up its item.
2. **Bets open.** The server works out both rates once and saves them. Every spectator can place a bet, change it or take it back. Nobody has to.
3. **Three seconds left.** The TV card turns red and says **Last seconds to bet!** The phones say **Closing in 3**.
4. **Locked.** After ten seconds, on the server's clock, every bet becomes final at once. The TV shows them all, in seat order. That order says nothing about who was first.
5. **The result.** Only once the TV has shown the bets is the outcome drawn, saved and shown.
6. **Paid.** Bets are settled first, then the contest itself, with debt, Insurance and prizes as before.

- **The ten seconds are always the same,** even if everyone has bet. They start once the screens have caught up with the move.
- **No bets:** the result follows as soon as time is up.
- **Nobody could bet:** the game doesn't wait at all. That is a Duel between the only two teams, or one where no watching team has a coin.

![All the bets at once](tv-bets.png) ![Paid](tv-settled.png)

## Who can bet

Every person on a team that isn't in the contest, each for themselves. Two teammates may pick opposite sides from the same wallet. The partner of somebody who plays can't bet, even in one against one. Those phones show the contest and the rates without any buttons.

This works for every group from 3 to 10, with solo teams and trios. The server checks it for every press.

## How much

- **One to three units.** A unit is a tenth of the ordinary star price, rounded. At 15 that is 2, 4 or 6 coins. Price Surge will not change it (Q253).
- **Never more than the team has.** With 3 coins, the choices are 2 and 3.
- **No coins, no bet.** Debt or credit can't pay for one, and a Safety Net doesn't cover one.

![A bet that was accepted](phone-bet.png) ![A phone whose team plays](phone-in-contest.png)

## The rates (Q366 B)

A rate is what one coin returns if the bet wins, stake included. The model is the study's `light` one, moved into [`odds.ts`](../../src/engine/foundation/odds.ts). A test compares it with the study's own code in 3,000 made-up histories.

**1. Start with the difficulty.** The first side is whoever started the contest.

| Contest | First side wins | Pays if it wins | Pays if it loses |
| --- | ---: | ---: | ---: |
| Duel, Star Challenge | 50% | 2.00× | 2.00× |
| Standard Solo | 60% | 1.67× | 2.50× |
| Hard Solo | 35% | 2.86× | 1.54× |

**2. Rate each player** from finished contests and round games of this match.

- **Score** of a result: 1 for a win or 0 for a loss, less the chance it had. A won Duel counts +0.5, a lost standard Solo −0.6. In a round game with *n* sides, that chance is 1 in *n*.
- **Weight:** 1, or ⅓ if the player shared the result with a teammate. If any side of a round game has teammates, the result counts ⅓ for everyone in it.
- **Luck** never counts.
- **Threshold:** the weights in the skill being tested must add up to 2. Until then the rating is 1. That takes two results of one's own, or six shared ones.

```text
form(results) = sum(score × weight) ÷ (sum(weight) + 8)
rating        = exp(0.2 × (1.5 × form(all skills) + 2 × form(this skill)))
```

**3. Combine.** A side's strength is the average rating of its players. Against a Solo challenge it is 1.

```text
chance = strength₁ × difficulty ÷ (strength₁ × difficulty + strength₂ × (1 − difficulty))
rates  = min(3, 1 ÷ chance)  and  min(3, 1 ÷ (1 − chance))
return = stake × rate, rounded once to whole coins (.5 goes up)
```

### Worked examples

All at a star price of 15.

| Case | Calculation | Rates |
| --- | --- | --- |
| **No history, standard Solo** | 1 ÷ 0.6 and 1 ÷ 0.4 | 1.67× and 2.50×. Bets of 2, 4 and 6 return 3, 7 and 10, or 5, 10 and 15. |
| **No history, hard Solo** | 1 ÷ 0.35 and 1 ÷ 0.65 | 2.86× and 1.54×. They return 6, 11 and 17, or 3, 6 and 9. |
| **One Duel each** in this skill | Below the threshold, so both ratings are 1 | 2.00× and 2.00× |
| **A won two Duels against B** in this skill, and they meet again | Form is ±1 ÷ 10 = ±0.1. Ratings are exp(±0.2 × 3.5 × 0.1) = 1.0725 and 0.9324. Chance is 0.5349. | 1.87× and 2.15× |
| **The same two Duels,** but this one tests another skill | Nothing in that skill, so both ratings are 1 | 2.00× and 2.00× |
| **Five team Duels** won together | 5 × ⅓ = 1.67, still below 2 | 2.00× and 2.00× |
| **Six team Duels** won together | 6 × ⅓ = 2, as strong as two of one's own | 1.87× and 2.15× |
| **A won two standard Solos,** and plays another | Form is 2 × 0.4 ÷ 10 = 0.08. Rating is exp(0.056) = 1.0576. Chance is 0.6134. | 1.63× and 2.59× |
| **Six individual wins against six losses** | Form is ±3 ÷ 14. Ratings are 1.1618 and 0.8607. Chance is 0.5744. | 1.74× and 2.35×. A bet of 6 returns 10 or 14. |
| **The cap** | A chance below ⅓ would pay more than 3× | 3.00× |

**What the rates never use:** hidden skill, anything that hasn't happened yet, and any bet. They are saved when betting opens and stay the same through edits, disconnects and restarts.

**Q381 A · Temporary skills.** Until real games exist, each contest and round game gets one of the study's five labels: Reflex, Memory, Observation, Communication or Luck. The screens call it temporary. It changes no result. Both devices also say whether earlier results moved the rates.

## One wallet, several bets

| | Means |
| --- | --- |
| **Free** | Coins the team can still commit |
| **Reserved** | Coins in its open bets. They are still in the wallet. |
| **Settled** | Coins that left or arrived once the result was known |

- The server handles one press at a time. A bet has to fit into what is free, plus the player's own earlier bet. So a team can never promise more than it has, however close together two presses are.
- **A change replaces the old bet in one step.** If the new one is refused, the old one stays.
- **Settling** takes the stake, then pays the full return if the bet won. Each payment has its own name, such as `bet/3/2`, and the ledger refuses the same name twice.
- **Awards (Q255, Q365 B).** Only the profit is new income: 20 that come back as 40 count as 20. A lost bet doesn't take back earlier income. Betting profits count for Top Earner and Best Round. Casino proceeds still don't.

Bets are settled before the contest pays, so no coins are still reserved when a debt or credit is worked out. Betting teams are never in the contest, so nothing they win or lose changes its stake.

## Who sees what

| Device | While betting is open | After it closes |
| --- | --- | --- |
| **The player who bets** | Their own bet, what it would return, and the team's free and reserved coins | Everything |
| **Their teammate** | Free and reserved coins. Not who bet, on what, or when it was changed (Q382 A). | Everything |
| **TV, rivals, players in the contest, guests** | The contest, the rates, the time and who is allowed to bet. Not whether anyone did. | Everything |

- **Q382 A · Only the coins left.** A team of two can still work out from the reserved coins that its partner has bet, and how much.
- **Not even a message.** Placing, changing or cancelling a bet sends something to that team's phones only. The TV and the other teams receive nothing, and the version number they see doesn't move.
- **Nor the clock.** A bet doesn't touch anything that a fresh view shows: not the server time in it, not when the clock is next saved (which moves the version number once a second), and not the time that is left after a crash. A bet that arrives just before the server's own clock looks doesn't open or close betting for the others either.
- **A refused press** is answered only to its sender.
- **The result can't leak.** It hasn't been drawn while betting is open or while the bets are being shown.

## When someone is missing

| Who | What happens |
| --- | --- |
| **Someone who plays** | Time stands still, and bets can't be changed. It goes on when they are back, or when the host presses **Go on without them** (Q330 A). That covers only the players the TV named. |
| **Another player drops out later** | Time stands still again until they are back too, or the host decides about them as well. The same goes for a player who came back and drops out again. |
| **A spectator** | Nothing waits. Their bet stays, and is there when they return. |
| **The host pauses** | The remaining time is kept, and bets can't be changed. |
| **The server restarts** | The match waits for the host. Rates, bets and permissions are the same. Up to a second of the time can come back. |

![Waiting for a player](tv-held.png)

- **Saved before shown.** A failed save changes nothing, and the press can be repeated.
- **Late, repeated or outdated presses** do nothing. Each window has its own name, and a press for another one is refused. What reaches the server before the deadline counts.
- **No random numbers.** Betting draws none. The same match has the same dice, results and prizes whoever bets. A test compares whole matches.
- **Saves.** The rules version is now `greybox-16`. Older greybox saves won't load, including those from the first version of this stage. Their files are kept, and a new room opens.

## Effect on what is for sale

Shops leave out what a team could never use any more (Q254). A bet can now bring coins, or cost a rival some. So the check allows for up to three times each possible stake before a purchase, a debt or a Duel. In a few cases near the end, an Insurance Policy is now offered where it wasn't before.

## Test scenarios

```sh
npm run greybox -- --scenario solo --fresh
```

| Scenario | Players | What it shows |
| --- | --- | --- |
| `solo` | 4 | Two pairs. The team that isn't playing bets, for either version. The first two challenges are won. |
| `bet-funds` | 4, or 5 and more for the empty wallet | The second team has 3 coins to share, the third none |
| `bet-odds` | 4 | Made-up earlier results. The first challenge tests Luck, so its rates don't move. The second pays 1.81× and 2.23× in the standard version, and 3.00× (the cap) and 1.44× in the hard one. |
| `duel` | 5 or more | A Duel with a watching team. With 4 players there is nobody to bet, and it doesn't wait. |
| `bet-star` | 5 or more | A Star Challenge |
| `bet-duel` | 5 or more | A Duel with moved rates, 1.64× and 2.56× in the browser test's six-player match. The second one tests Luck. |

The [play guide](../greybox-guide.md#stage-5c-checks) has the physical test.

## Temporary, and left for later

- **Who wins** and the **skill labels** are made up.
- **Difficulty** is the study's guess. Measure it once games exist, and change `DIFFICULTY` in `odds.ts`.
- **The study's occasional special bet** that pays 3× isn't in the game.
- **A contest can't be called off** yet, so a bet never has to be refunded. Stage 6 needs a rule for bets when a contest restarts (Q336 D).

**For Stage 6.** A real game goes where [`carryOnEncounter`](../../src/engine/encounters.ts) now draws the result, after `closeBetting`. It has to report who won, its skill and whether it was hard. Settlement, history and rates then work as they are. The ten seconds are meant to run alongside its instructions.

## Limits

- The pace is untested with people. Each contest that someone can bet on takes at least ten seconds longer, and up to two more cards.
- Tested only in Chromium. Nothing has been tried on real phones or a TV.
- On a 320 × 568 phone all six bets fit without scrolling. **Take my bet back** is below them and may need a scroll.

## Code

| Part | Where |
| --- | --- |
| Values, stakes and what each device may know | [`src/shared/betting.ts`](../../src/shared/betting.ts) |
| Rates | [`src/engine/foundation/odds.ts`](../../src/engine/foundation/odds.ts) |
| Bets, lock, time and settlement | [`src/engine/betting.ts`](../../src/engine/betting.ts) |
| Where contests wait | [`src/engine/encounters.ts`](../../src/engine/encounters.ts), [`src/engine/powers.ts`](../../src/engine/powers.ts) |
| Who hears about a bet | `sendToTeam` in [`src/server/room.ts`](../../src/server/room.ts) |
| Both screens | [`src/client/greybox/Betting.tsx`](../../src/client/greybox/Betting.tsx) |
| Tests | [`tests/odds.test.ts`](../../tests/odds.test.ts), [`tests/betting.test.ts`](../../tests/betting.test.ts), [`tests/greybox.test.ts`](../../tests/greybox.test.ts), [`e2e/greybox-betting.spec.ts`](../../e2e/greybox-betting.spec.ts) |
