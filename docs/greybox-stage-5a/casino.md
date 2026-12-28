# Casino, credit and Safety Net · Stage 5A

The casino works in a real match, from the fork at the top of the board to the last coin. The rules are the approved ones. Only the **results** of its games are made up, because the games can't be played yet.

![The casino fork on the TV, with the smallest bet](tv-casino-road.png)

## A visit

1. **At the fork,** the TV and the phone show the smallest bet before the player chooses a road. The casino road is one step longer.
2. **Only the player who moves decides.** A Detour waits for the next fork, and no teammate can veto. A missing player is waited for, or helped by a teammate if the host allows it (Q372 B).
3. **Taking the road is the commitment.** Only then is the game drawn: Blackjack, Roulette, Higher or Lower, The Vault or The Pendulum.
4. **The whole visit is settled before the next step.** Then the pawn walks on with the rest of its roll.

A team with nothing to bet walks past without being asked, and the TV says so. That covers 0 coins, debt with its credit used, and debt of 10. Landing on the fork, moving by Portal and walking backwards aren't visits.

### Coins

One to three bets on the same game. The first is compulsory. The player can leave after the first or second. The third ends the visit, and so does having no coins left.

| Star price | Small | Medium | Large |
| --- | ---: | ---: | ---: |
| Below 25 | 5 | 10 | 15 |
| 25–34 | 8 | 15 | 25 |
| 35–44 | 12 | 20 | 35 |
| 45–54 | 15 | 25 | 45 |
| Higher | From the study's formula | | |

Going all in is always possible. The phone asks twice, unless the all-in bet is the compulsory first one and the only one the team can make. Then there is nothing else to choose. A team below the smallest bet can only bet everything. What a team can afford is worked out again after every bet, so ordinary bets never cause debt. Stakes go by the ordinary star price. The code has one place to keep them there once Price Surge exists.

### Stars

A team with a star and a coin is invited on 10% of visits, and on 12, 12, 15, 15, 18 and 18% in the last six rounds.

- **Keep the star:** the compulsory coin bet follows.
- **Two vaults:** win 1 star or lose 1.
- **Three vaults:** win 2 or lose 1. One of the two vaults that weren't picked is opened at random. If the stars were in it, the bet is lost at once. Otherwise the player keeps their vault or changes. Every way of playing wins one time in three.
- **One more:** if a star is left, one last bet of exactly one star on two new vaults.

A star bet replaces the coin bets. Picking a vault is real, not simulated. These stars never change the price or place of the star on the board.

![One vault opened, two left](tv-swap.png)

## Credit

A team below 0 coins and above −10 has **one bet on credit for each time it falls into debt**.

- It can be offered on the spot, or taken later by walking to the casino. Saying **Not now** on the spot, or taking the other road, keeps it.
- The bet is 1 to 5 coins, and never more than the room left above −10.
- The player picks the risk first: +1× at 1 in 2, +2× at 1 in 3, or +4× at 1 in 5. Then the game is drawn. A loss costs the stake.
- Nothing else happens on that visit: no star invitation and no second bet, even after a win.
- Income pays the debt. At 0 or more the debt is over, and a new one brings a new bet on credit. Losing more in the same debt doesn't.

In an ordinary match, only [losing a Duel](../greybox-stage-5b/encounters.md#debt-and-credit) starts a debt. That can happen on a rival's turn. The team then decides about its bet there and then, and has no say in anything else of that turn.

![A bet on credit](tv-credit.png)

## Safety Net

The South shop sells it for 7, and Item spaces offer it, with the study's stock and rarity.

- **Q377 A:** the player decides with the bet, by ticking **Use pawn A’s Safety Net if this loses**, or pawn B’s, on their own phone. If the bet loses, the net gives back half, rounded down. If it wins or ties, the net stays in the bag.
- **Q376 A:** the coins come back at once and can be bet again in the same visit.
- One net covers one loss of 2 or more. The box starts empty for every bet. It also works for a bet on credit, but not for stars.
- On the team's own turn, it has to be in the bag of the pawn that moves. A teammate has to pass theirs over before the bet, and the phone says so.
- **Q380 A:** for a bet on credit on a rival's turn, one from either bag will do.
- **Nobody else can tell.** The game never stops for a net, so other phones and the TV get exactly the same whether a team holds a Safety Net or, say, a Shield. A net only shows once it pays.

![Deciding with the bet](phone-net.png)

![The TV after a refund](tv-refund.png)

**When it is on offer (Q254).** It is left out only when the team can never use it any more. A Duel that could still leave the team in debt [counts too](../greybox-stage-5b/encounters.md#effect-on-what-is-for-sale). Apart from that:

- **On the last walk,** the casino road must still be ahead, with more losses of 2 or more possible than older nets would cover. One coin is enough, since a win can make it 5.
- **With one more turn,** the pawn that moves then must be able to reach the casino road with that roll. What counts:
  - its die, and any bonus or Tripwire already waiting for it
  - one Stride, Double Dice, Portal or Switcheroo from either bag, or one that this walk could still bring after paying for the net
  - being swapped or pushed back by a rival who may hold an item by then. Which item that is stays secret, so any item counts.

  A debt that can't be paid by then, with its credit used, also rules it out.
- **With more turns** it is always on offer. That is a simplification: it doesn't look two turns ahead.

Other items count casino winnings too. An item for a star is still worth having if a win on the way could pay for that star.

## Free casino tickets

A ticket is a bet of the smallest ordinary stake that the bank pays for. Winning adds the profit, and losing costs nothing. Each ticket has a name and can be played once. A [Duel](../greybox-stage-5b/encounters.md#stakes) can be for one.

**Approved:** a free bet of the smallest stake that counts for no award. **Made up:** it is settled at once at 50/50, like in the study, without drawing a game.

## Awards

[`awards.ts`](../../src/engine/foundation/awards.ts) works out four of the awards from the saved payments alone, for Stage 6 to use.

| | High Roller | Casino Ace | Top Earner, Best Round |
| --- | --- | --- | --- |
| Casino bets | Stake counts | Profit or loss counts | Never (Q365 B) |
| Credit bets | Stake counts | Profit or loss counts | Never |
| Tickets | No | No | Never |
| Safety Net refunds | No | No | Never |
| Other income | No | No | As before (Q255) |

The approved example is a test: 10 staked and 20 returned gives +10 coins, High Roller 10, Casino Ace +10 and nothing for the others.

## What is made up

All of it is in [`simulatedCasino.ts`](../../src/engine/simulatedCasino.ts), and the TV says **Simulated result** each time.

| Game | Win pays | Wins | Tie |
| --- | --- | ---: | --- |
| Blackjack | 1× | about 44% | 10% |
| Higher or Lower | 1× | 49% | |
| Roulette, The Pendulum | 2× | about 33% | |
| The Vault | 4× | about 20% | |

These are the study's models with its 2% house edge. Credit has no edge.

## Money and recovery

- **One payment for each bet,** holding its stake and result, so a stake can't be taken without being settled. Every payment has its own name, and the ledger refuses the same name twice.
- **Results are saved before anyone sees them.** The numbers for all three bets are drawn as the team goes in, so neither the stake nor leaving early can change them.
- **Separate random sequences** for visits, vaults, credit and tickets. Nothing at the casino changes dice, shops or games.
- **A failed save changes nothing.** The same press then works, with the same result.
- **After a restart** the match waits for the host, with the same question, coins, hidden vault and permissions.
- **No decision here has a time limit,** so none is ever made for a player.
- **Hidden vaults** are never sent to any screen, not even to the player who is picking.

## Test scenarios

```sh
npm run greybox -- --scenario casino --fresh
```

| Scenario | What it sets up |
| --- | --- |
| `casino` | 60 coins at the casino fork |
| `casino-low` | The same with 3, 0 and 12 coins in turn |
| `casino-stars` | 2 stars each. Round 1 always brings the invitation. The first star is in vault 1. |
| `casino-reveal` | 1 star each. With three vaults and vault 1 picked, the first team sees vault 2 opened with the stars in it. |
| `casino-credit` | Debts of 4 and 9 with an offer on the spot, 4 with credit used, 10, and 1 |
| `safety-net` | 40 coins, and the first bet of round 1 loses. The net is in the moving pawn's bag, then its teammate's, then both. |
| `free-ticket` | Each team starts round 1 with a ticket. The first wins, the second loses, the third owes 3. |
| `casino-last` | One round. Every second team is at the fork with a net. The others pass the South shop, which no longer sells it. |

With fewer teams, only the first rows of each list appear. `casino-credit` needs five teams, such as 10 players, to show all five.

## What Stage 5B settled

[Duels](../greybox-stage-5b/encounters.md) now cause debt and hand out tickets. One player per side decides on credit (Q378 A), a team that isn't moving may use a Safety Net from either bag (Q380 A), and tickets still settle at once.

## Code

| Part | Where |
| --- | --- |
| Stakes, rates and limits | [`src/shared/casino.ts`](../../src/shared/casino.ts) |
| Visits, credit, nets and tickets | [`src/engine/casino.ts`](../../src/engine/casino.ts) |
| Made-up results | [`src/engine/simulatedCasino.ts`](../../src/engine/simulatedCasino.ts) |
| Award accounts | [`src/engine/foundation/awards.ts`](../../src/engine/foundation/awards.ts) |
| What is worth offering | [`src/engine/worth.ts`](../../src/engine/worth.ts) |
| Both screens | [`src/client/greybox/Casino.tsx`](../../src/client/greybox/Casino.tsx) |
| Tests | [`tests/casino.test.ts`](../../tests/casino.test.ts), [`e2e/greybox-casino.spec.ts`](../../e2e/greybox-casino.spec.ts) |
