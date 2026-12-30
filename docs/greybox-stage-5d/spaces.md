# Boss, Boss Auction, Trickster and Chance · Stage 5D

All four systems work in a real match, with real choices, stakes and lasting effects. Only **Survival** has a made-up result, because no game for it exists yet. The TV says so.

![Keep the first card or take another one](tv-switch.png)

**Contents** — [Boss](#the-boss) · [Boss Auction](#the-boss-auction) · [Trickster](#the-trickster) · [Chance](#chance) · [Lasting effects](#lasting-effects) · [Coins, stars and items](#coins-stars-and-items) · [Who sees what](#who-sees-what) · [Missing players and restarts](#missing-players-and-restarts) · [Scenarios](#test-scenarios) · [Study comparison](#differences-from-the-study) · [Limits](#limits) · [Before Stage 6](#before-stage-6) · [Code](#code)

## Where they are

| Space | Where | Who decides |
| --- | --- | --- |
| **Boss** | p37 | The player who landed. In an auction, every team. |
| **Trickster** | p76, on the right-hand road of its fork | Nobody. The wheel is settled at once. |
| **Chance** | p25 and p33 | The player who landed, then the first team, then the player it names |

Ending a walk there starts them. Passing by, a Portal, a swap or a Shuffle doesn't.

## The Boss

1. **The hand.** Three, four or five different cards, equally likely, face down. The TV and the phone show how many.
2. **Pick one.** It stays hidden.
3. **Another one opens blind.** It may be the free star. Then nobody can have it any more.
4. **Keep or switch** to a card that is still hidden. This has no time limit.
5. **All cards open,** and the chosen one takes effect.

- **The free star** is behind any single card on 5% of landings, however many cards there are.
- **Punishments** share the rest equally: 9.5% each while all ten are possible.
- **No protection helps,** neither Shield nor Insurance Policy.
- **Left out of the hand:** Price Surge and Bounty on the last turn of the match, and Bounty while every team is level. The others are always dealt and can find nothing to do. The TV then says why.

| Card | What it does |
| --- | --- |
| **Redistribution** | All coins above zero are pooled and shared evenly. What doesn't divide goes to the lowest teams, one coin each. Debts stay. |
| **Star Robbery** | The team that landed loses a star. Without one, up to 10 coins. |
| **Heavy Tax** | Every team loses half its coins, rounded down. |
| **Survival** | Each team gets through or fails, 50% each and independently. Every team that fails loses up to 8 coins, once, whatever its size (Q383 A). |
| **Shuffle** | All pawns are mixed over the spaces they stand on. Those spaces do nothing. A pawn on the star can buy it when its own next turn starts (Q252). |
| **Price Surge** | The star costs double. [Details](#lasting-effects) |
| **Bounty** | Beating a marked team pays 10 coins. [Details](#lasting-effects) |
| **Forced Donation** | The richest team gives 20–50% of its coins to the poorest, rounded down. Ties are drawn. |
| **Inventory Purge** | Every bag with something in it loses one random item. |
| **Boss Auction** | [Below](#the-boss-auction) |
| **Lucky Escape** | A free star. The one on the board stays, at the same price. |

## The Boss Auction

![Bidding is open](tv-auction.png) ![One bid for the team](phone-bid.png)

1. **Fifteen seconds** start once every screen has caught up with the card.
2. **One secret bid per team.** Everyone on the team can set and change it. The last press counts. It can be anything from 0 to what the team has.
3. **Time is up.** All bids lock and open together. A team without a bid has bid 0.
4. **The lowest bid keeps its coins** and gets the penalty. All other teams pay theirs, once.
5. **Tied for the lowest?** Every tied team tosses a coin. Heads gets away, tails tosses again, until one is left. If all show the same, they toss again. A tied team that got away pays its bid.

The penalty is drawn when the auction opens. The screens only say that it is hidden.

| Penalty | Share | Without anything to lose |
| --- | ---: | --- |
| Lose 15 coins | 25% | Whatever the team has. Never a debt. |
| Lose half | 20% | Nothing |
| Lose a random item | 15% | Up to 15 coins. Also if nobody moves after this turn. |
| Lose a star | 15% | Up to 10 coins |
| Next roll of both pawns is worth 3 at most | 10% | Up to 15 coins, if a cap can't cost either pawn a step any more |
| Miss the next shop | 10% | Up to 15 coins, if the team can't reach a shop any more or misses one already |
| Nothing | 5% | |

- **A capped roll** is counted after bonuses. The die itself doesn't change. Only pawns that can lose a step are capped, and one is enough. A roll that a Tripwire holds at 3 can't, whatever is added to it. Neither can one that enough steps were taken off, unless something could still add to it.
- **The missed shop** is the next one a pawn of that team reaches, whatever it sells. It walks past, and the penalty is over.
- **Can it still reach one?** That goes by the turns left, where the pawns stand, how the levers are set and what waits for the next roll. While nothing before that turn can interfere, every number, road and lever is tried, with walks backwards and the extra roll from a landing on Lucky. Otherwise it counts everything that could still change this, such as a rival near a lever, and rather says yes.
- **Coins instead give nothing away.** Everyone sees them, so both checks use only what everyone can see. Any item in a bag could be the one that helps.
- **It never ends early,** even if everyone has bid, because that would show it.

![All bids, then the penalty](tv-penalty.png)

## The Trickster

One spin. If that outcome is impossible, one more among what is still possible in the same group, in the same proportions. If the whole group is impossible, nothing happens and the TV makes a joke of it (Q386 A). There is never a third spin.

| Outcome | Group | Share | Possible when |
| --- | --- | ---: | --- |
| **Pocket Money.** Gain 4 coins. | Beneficial | 8% | Always |
| **Head Start.** +3 on this pawn's next roll. | Beneficial | 7% | This pawn moves again |
| **Reverse.** This pawn's next roll goes backwards. | Disruptive | 15% | This pawn moves again |
| **Mystery Purchase.** Pay 5 for Stride, Second Chance or Shield (Q385 A). | Disruptive | 15% | The team has 5 coins, the bag has room, and at least one of them can still be used |
| **Give It Up.** Up to 4 coins to a random team. | Disruptive | 15% | The team has a coin |
| **Mixed Bags.** Swap a random item with a random rival pawn. | Situational | 8% | One of the two gets an item and has another turn (Q389 C) |
| **Crossed Wires.** The team's pawns swap places. | Situational | 8% | It makes a difference |
| **Trade Places.** Swap with a random rival pawn. | Situational | 7% | It makes a difference |
| **Borrowed Time.** Up to 3 steps of this pawn's next roll go to the other one. | Situational | 7% | Both move again, in that order |
| **Loose Lever.** A random open lever is pulled. | Situational | 6% | One is open, and somebody still moves |
| **Runaway Star.** The star moves far away, for the same price. | Situational | 4% | There is such a place, and somebody still moves |

- **Swapped onto the star,** the moving pawn can buy it at once. No swap sets off a landing space.
- **Reverse** goes back along the pawn's own path. Where that ends, it goes on along random arrows that lead there. Reverse Gear stops instead.
- **A trap on a lever** goes off as if a player had pulled it.
- **The Mystery Purchase** isn't named on the TV or to rivals.

![Nothing up its sleeve](tv-empty.png)

## Chance

![A reel is running](tv-reel.png) ![The phone that stops it](phone-reel.png)

1. **First team.** The player who landed stops the first reel. It has every team on it, their own too.
2. **What they do.** The same player stops the second reel.
3. **Who stops the last one?** Anyone on the first team names one of its players, themselves included. A team of one skips this.
4. **Second team.** That player stops the last reel. It has every team but the first. With two teams it is skipped, since only one is left.

No reel has a time limit.

| Exchange | Share of the reel | Possible when |
| --- | ---: | --- |
| First gives second up to 10 coins | 30% | The first has a coin |
| First gives second half of its coins | 20% | The first has 2 coins |
| They swap their coins. Debts stay. | 15% | They have different amounts |
| First gives second a random item | 15% | The first has one, and the second has room and another turn |
| They swap everything they carry, pawn A for A and B for B | 10% | One of them gets an item and has another turn |
| First gives second a star | 10% | The first has one |
| They swap all their stars | 1 entry of 21, on 1% of exchange reels | They have different numbers |

An impossible exchange is replaced at random by a possible one from the reel, between the same two teams, and the TV says so. Without any, nothing happens. Swapping all stars never comes up as a replacement.

**Secret items stay secret (Q389 C).** Everyone sees whether an exchange was possible. So Give an item, Swap bags and Mixed Bags go only by how many items there are, the room for them and who has another turn. What the items are never matters. Something useless may change hands, such as a Time Capsule that can't pay out any more.

### A press decides, not luck

- **The reel is a clock.** It starts on a random entry and shows each one for 235 ms (Q387 A). Which entry shows at any moment follows from the server's clock alone. The ordinary exchange reel goes round in 4.7 seconds.
- **The phone sends only a time,** the one of the last picture it drew. It can't send a result. The server works out which entry was showing then. No random number follows.
- **Slow Wi-Fi is allowed for.** A press may arrive up to a second late. An older one, or one more than 0.3 seconds ahead of the server, is refused. The reel then runs on, and the player presses again.
- **A second press,** or one for an earlier reel, does nothing.
- **Around a pause.** A press names the reel as the phone saw it, and a pause gives the reel a new name. One from before the pause, or by a phone that hasn't heard of it yet, is refused. The player presses again.
- **Reduced motion** shows the same entries at the same pace, because they are the game. Only the decoration stops.
- **In a pause** the reel stands still, and it goes on from the same entry.

## Lasting effects

The TV shows what is running next to the star price, with the time left. Phones show it too.

![A marked team, and how long it lasts](tv-bounty.png)

| | Price Surge | Bounty |
| --- | --- | --- |
| **What** | The star costs twice the ordinary price | The bank pays 10 coins for each Duel or Star Challenge won against a marked team |
| **How long** | Four full trips around the table, from the next turn | Two full trips, from the next turn |
| **Ends early** | When anyone buys the star | Never |
| **Again** | Starts the time again. Never four times the price. | Replaces the old one: new marks, new time |

- **Surge.** Casino bets, Duels and spectator bets go by the ordinary price (Q253). A star at 15 costs 30, and the next one 17. A Counterfeit Coin takes half of the doubled price.
- **Bounty.** It marks the leader, or everyone tied in front, by stars and then coins. The marks stay whatever happens to the standings. Marked teams can't collect from each other. The coins count as income for the awards (Q384 A). Solo challenges and Heists don't count.

## Coins, stars and items

- **No debt.** None of the four can make or deepen a debt. They take what is there.
- **Each payment has its own name** in the ledger, such as `bid/12/2`, which refuses the same one twice.
- **Awards (Q255, Q365 B).** Coins received count as income. In a Redistribution or swap only the difference moves, so nobody's own coins count again.
- **Stars** that change hands or are given don't touch the star on the board, its price or its place.
- **Items** keep their own identity when they move, so none is lost or doubled. Stored steps, traps and marks belong to a pawn or team and stay where they are.
- **No betting** opens for anything here. Survival isn't a contest between two sides.
- **What is for sale near the end (Q254).** A pawn that could still reach one of these spaces can upset nearly everything: places, coins, stars and bags. So shops rule out less than before while that is possible.

## Who sees what

| | Everyone | Only the team | Nobody yet |
| --- | --- | --- | --- |
| **Boss** | How many cards, the first pick, the opened card | | The other cards, until the choice is final |
| **Auction** | That it is open, and the time | Its bid, who set it, and the most it can bid | The penalty. Rivals' bids. |
| **Mystery Purchase, Purge, moved items** | How many items a bag has. Powerful items that change teams, by name. | Which item | |
| **Chance** | The reels, and who stops them | Which item | Whether another exchange will be needed |

**A bid leaves no trace,** as with spectator bets. The TV and rivals receive no message when somebody bids. The version number, the server time, wallets and what a fresh or reconnected page shows stay the same. A refused bid is answered only to its sender. The host and the TV can't tell either.

## Missing players and restarts

| Situation | What happens |
| --- | --- |
| **The player at the Boss or a reel is away** | The match waits. The host can let a teammate do this one step (Q372 B). A team of one is waited for. |
| **Naming who stops the last reel** | Anyone of the first team can. It waits only while all of them are away. |
| **A named player is away** | As at any reel |
| **Auction: one of a pair is away** | Nothing stops |
| **Auction: a whole team is away** | The clock stops, and no bid can change (Q388 A). It goes on when one is back, or when the host presses **Go on without them**. Their last bid stands, or 0. If they return and drop out again, that is a new decision. |
| **The host pauses** | Auction time and reels stand still |
| **The server restarts** | It waits for the host, with the same cards, bids, penalty, time and reel. Up to about a second of time can come back. A reel has no time limit, but its time is saved every second as well. |

- **Saved before shown.** A failed save changes nothing, and the press can be repeated.
- **Random numbers** come from sequences of their own: `boss`, `bossEffects`, `survival`, `auction`, `trickster`, `backwards`, `chanceReels`, `chanceInclusion` and `chanceExchanges`. Dice, shops, Duels and prizes are unaffected.
- **Saves.** The rules version was `greybox-17` in this stage. Older greybox saves won't load. Their files are kept, and a new room opens. Finish a running match first, then reload every page.

## Test scenarios

```sh
npm run greybox -- --scenario boss-surge --fresh
```

The die shows 1 in round 1. In a Boss scenario, pick **card 1** and keep it.

| Scenario | What it shows |
| --- | --- |
| `new-spaces` | Boss, Trickster and Chance in turn, with chance left as it is |
| `boss-peek` | The free star opens, so nobody can have it |
| `boss-redistribute`, `boss-robbery`, `boss-tax`, `boss-survival`, `boss-shuffle`, `boss-surge`, `boss-bounty`, `boss-donation`, `boss-purge`, `boss-auction`, `boss-gift` | Card 1 is this one. For the surge, the next team is one step from the star. For the bounty, it is one step from a Duel. |
| `auction-coins`, `auction-half`, `auction-item`, `auction-star`, `auction-rolls`, `auction-shop`, `auction-nothing` | Card 1 is the auction, with this penalty |
| `auction-ties` | If nobody bids, two tosses settle nothing before a third |
| `auction-broke` | The first team has 4 coins and the second owes 3. Nobody goes into debt. |
| `trick-trade`, `trick-bags`, `trick-reverse`, `trick-mystery`, `trick-give`, `trick-lever`, `trick-signal`, `trick-crossed`, `trick-borrow`, `trick-coins`, `trick-boost` | The wheel stops on this one. Take the right-hand road. |
| `trick-nothing` | One round, no coins. The wheel can do nothing. |
| `lasting` | Surge, Bounty and doubled spaces together. The Bounty ends after turn 2 and the Surge after turn 3, or with a sale. |
| `chance` | Everyone is one step from Chance, with coins, stars and items |
| `chance-rare` | The swap of all stars is on the first exchange reel |
| `chance-nothing` | Nobody has anything to exchange |
| `last-spaces` | All of them on the last turns of a match |

The [play guide](../greybox-guide.md#stage-5d-checks) has the physical test.

## Differences from the study

The rules come from Round 39. Tests compare the hands, shares, groups and possible exchanges with its code. These differ on purpose:

| | Study | Here |
| --- | --- | --- |
| **Survival, Bounty** | Trial values | The same values, now decided (Q383 A, Q384 A) |
| **Nothing possible at the Trickster** | Back two spaces | Nothing happens (Q386 A) |
| **Possible outcomes** | Some could do nothing late in a match | Left out where nothing would change (Q254) |
| **Auction penalties** | Coins only when no turn is left | Also when no shop can be reached, a cap can't cost a step or nobody moves any more |
| **Swap all stars, both with the same number** | Counts as done | Impossible, so another exchange is drawn |
| **Replacement exchange** | Drawn from the possible kinds | Drawn by their share of the reel |
| **The reels** | Drawn, because no person pressed | Stopped by the press |

## Limits

- **Browsers only.** All of this ran in Chromium on one computer. Whether 235 ms is hard enough, fair on slow phones or readable from the couch needs people. A TV with a picture delay shows the reel later than the phone does. The phone counts.
- **A changed phone page could cheat a little.** It could claim any press from a second ago to 0.3 seconds ahead. In 1.3 seconds about six entries pass, so it could choose among those. Ordinary phones can't.
- **Pace.** An auction takes at least 15 seconds, plus its reveal. Chance takes up to four steps.
- **Shops near the end** may offer things that turn out useless, because so much is still possible.

## Before Stage 6

- **Survival** needs a real game. Look at its difficulty and the 8 coins again then (Q383 A). It plugs in where `simulateSurvival` is called.
- **Lucky, Unlucky and Event spaces** did nothing in this stage. [Stage 5E](../greybox-stage-5e/wheels-and-events.md) added them.
- **Physical tests** of Stages 3 to 5D are outstanding.

## Code

| Part | Where |
| --- | --- |
| Values, names and what each device may know | [`boss.ts`](../../src/shared/boss.ts), [`trickster.ts`](../../src/shared/trickster.ts), [`chance.ts`](../../src/shared/chance.ts) in `src/shared` |
| Boss and cards | [`src/engine/boss.ts`](../../src/engine/boss.ts) |
| Auction | [`src/engine/auction.ts`](../../src/engine/auction.ts) |
| Trickster | [`src/engine/trickster.ts`](../../src/engine/trickster.ts) |
| Chance and reel timing | [`src/engine/chance.ts`](../../src/engine/chance.ts), `cellAt` in [`src/shared/chance.ts`](../../src/shared/chance.ts) |
| Bounty payment | `payBounty` in [`src/engine/encounters.ts`](../../src/engine/encounters.ts) |
| Whether a penalty still matters | `capMatters` in [`src/engine/auction.ts`](../../src/engine/auction.ts), `shopAhead` in [`src/engine/worth.ts`](../../src/engine/worth.ts) |
| Whether items can change hands | `mayExchange` in [`src/engine/trickster.ts`](../../src/engine/trickster.ts) |
| Silent bids | `isPrivate` in [`src/engine/match.ts`](../../src/engine/match.ts) |
| What is still useful late | [`src/engine/worth.ts`](../../src/engine/worth.ts), [`src/engine/upsets.ts`](../../src/engine/upsets.ts) |
| Screens | [`Boss.tsx`](../../src/client/greybox/Boss.tsx), [`Wheels.tsx`](../../src/client/greybox/Wheels.tsx) |
| Tests | `boss`, `auction`, `trickster`, `chance`, `newSpaceWorth`, `stage5dReview`, `scenarios` and `greybox` in `tests`, and [`e2e/greybox-spaces.spec.ts`](../../e2e/greybox-spaces.spec.ts) |
