# Play and test the greybox

The greybox is the new party board in plain shapes. You can join on phones, draw teams on the wheel, roll for turn order, race for stars on the 84-space board, buy and use items, bet at the casino, face Duels and Solo challenges, bet on everyone else's, and meet the Boss, the Trickster and Chance. Lucky and Unlucky wheels and Events do the rest.

## Start it

You need Node.js 22.12 or newer. Run this once in the project folder:

```sh
npm install
```

Then each time:

```sh
npm run greybox
```

1. Open the **Shared screen** link from the terminal on the laptop. Put it full screen on the TV.
2. Connect every phone to the same Wi-Fi as the laptop. Scan the QR code, or type the address under it.
3. If macOS asks whether Node may accept incoming connections, allow it.

| If you want to | Do this |
| --- | --- |
| Fix a join address that doesn't load | `npm run greybox -- --address <laptop IP>`. On a Mac, `ipconfig getifaddr en0` shows the IP. |
| Start with an empty room | `npm run greybox -- --fresh` |
| Test how it recovers | Press Ctrl+C, run `npm run greybox` again, then press **Continue** on the TV |
| Play the original game | `npm start`. Its saves are separate. |

Both games use port 3000, so stop one before you start the other, or add `--port 3001`.

## On the board

![Choosing a road](greybox-stage-3/route-choice-tv.png)

- **Roads.** Pawns follow the arrows and never turn back. At a fork, the phone shows both roads and where this roll would end on each. The numbers match the TV.
- **Star.** The gold star shows its price. You can buy it when you land on it or pass it. A dashed **NEXT** star shows where it goes after that. It appears once a pawn is within four steps.
- **Levers.** The two orange levers turn the centre platform or reverse the wooden bridge. The phone compares leaving and pulling it, with the steps to the star for both of your team's pawns as the board is now. Once pulled, a lever is locked for everyone until the next round.
- **Look around.** Open **Look at the board** on any phone to drag, zoom and tap spaces privately. On your turn, **Move the TV view too** moves the TV with you. It goes back to the game a moment after you stop.
- **Shops.** Walking past a shop stops the pawn, and the phone shows what's for sale. Buy as much as you like, then walk on with the same roll.
- **Casino.** Its road is one step longer, and taking it means betting at least once. Both screens show the smallest bet first. You can make up to three bets. Now and then you may bet a star instead. A team without coins walks past. [All the rules](greybox-stage-5a/casino.md).
- **Duels.** Landing on a crossed-swords space starts one. Pick a rival or spin for one, then see what it is for. For coins, either side can propose one raise. One player speaks for each side. Losing can put a team in debt, which brings one bet on credit. [All the rules](greybox-stage-5b/encounters.md).
- **Solo challenges.** The player who landed plays alone for coins, an item or extra steps. Now and then there is a hard version: twice the prize, but losing costs 5 coins.
- **Betting on the others.** When you aren't in a Duel, a Solo challenge or a Star Challenge, you have ten seconds to bet on who wins. Press a stake to bet, press another one to change it, or take it back. Your team shares its coins, but each of you picks alone. Rivals learn nothing until betting closes. [All the rules and rates](greybox-stage-5c/betting.md).
- **The Boss.** Pick one of the hidden cards. Then another one opens, and you can keep yours or change. Most of them hurt, and nothing you carry protects you. One is a free star.
- **Boss Auction.** Every team has 15 seconds for one secret bid, and anyone on the team can change it. The lowest bid keeps its coins but gets a hidden penalty. All the others pay.
- **Trickster.** A wheel decides, and nobody has to press anything.
- **Chance.** Whoever lands there stops two reels by pressing at the right moment. They say which team starts and what it does. That team names one of its players to stop the last reel, for the other team. Yours may not be involved at all. [All the rules of the four](greybox-stage-5d/spaces.md).
- **Lucky and Unlucky.** A wheel spins by itself, for coins, rolls, items or shop prices. If it stops on something impossible, it is 5 coins instead, and the TV says why.
- **Events.** They change the board for a while, such as a new road, a closed one, a toll, a trap or a market. The TV shows what is running, whose it is and for how long. Your phone's roads already count it in. [All the rules](greybox-stage-5e/wheels-and-events.md).
- **Lasting effects.** The TV shows a **Price Surge** or a **Bounty** above the scores for as long as it runs.
- **The end of the match.** Shops leave out what your team could never use any more. That depends on the turns, roads and coins you have left.
- **Items.** Each pawn has its own bag with three slots. Use one item a turn, before you roll or before the first step. An **Item** space lets you pick one of three for free.
- **Passing items.** On your team's turn, you can pass items between your two pawns. If the other bag is full, the teammate who looks after it throws something out or says no.
- **Attacks.** The TV shows who is attacked. That team has five seconds to defend on the phone. If nobody answers, the attack lands and the item is kept. The pause is always the same, so it never shows who could have defended.
- **Secrets.** Rivals see how many items you hold, not which. Purchases are announced to everyone. Setting a trap on a lever isn't announced. Several teams can trap the same lever without knowing it. Each pull sets off the oldest trap, and the others wait.
- **Timing.** Phones ask only once the TV has shown the move, whatever their motion settings.
- **Missing player.** The game waits. The host can roll for them, or let a connected teammate answer one question: a star, road, lever, shop, free item, full bag, casino bet, Duel, Solo challenge, Boss card, reel or item after the roll. The next question needs a new press, even in the same shop. If the player comes back first, the question is theirs again.

| Works now | Placeholder for now |
| --- | --- |
| All 84 spaces, with Boss Auctions, Price Surge, Bounty and Events | Who gets through Survival. The TV says it was simulated. |
| Stars, levers, forks and overpasses | Who wins a Duel or a Solo challenge. The TV says it was simulated. |
| Duel stakes, raises, debt and free tickets | Which skill a contest or round game tests. Both screens call it temporary. |
| Betting on other teams' contests | How likely each side is to win, before any results count |
| Casino bets, star vaults, credit and Safety Net | Who wins a bet. The TV says it was simulated. |
| Three shops and all 30 items | Who wins a Star Challenge or a Heist for a star. The TV says it was simulated. |
| One prize per winning team after each round | The result itself. The TV says it was simulated. |
| Standings by stars, then coins | Awards and sudden death |

This version can't open older greybox saves. Finish or drop that match first, and reload every open page. The old save isn't deleted. It moves to `.data-greybox/journals/kept/`, and the terminal says which version can open it. [How to open it again](handoff.md#stage-6a--round-engine--merged).

## Reach a situation on purpose

Test scenarios open a normal match with everything already in place, so you don't have to wait for the right roll:

```sh
npm run greybox -- --scenario shops --fresh
```

| Scenario | What it sets up |
| --- | --- |
| `shops` | Every team is next to a shop with 40 coins. The first team has a Loyalty Card. |
| `bags` | Every bag is full, next to the West shop |
| `full-bags` | The moving pawn's bag is full, and its teammate holds items for after the roll |
| `free-items` | Every team is 3 steps from an Item space and holds Loaded Dice |
| `movement` | Pawns are spread out, with movement items |
| `attacks` | Everyone can attack. Pawn A of each team has a Shield, and pawn B has none. |
| `star-attacks` | Every team has 2 stars, a Heist Contract and a Star Challenge |
| `traps` | Every team has a Sabotaged Lever, and pawn A is one step from the platform lever |
| `last-turns` | A match of one round, next to the South shop with 40 coins |
| `last-coin` | A match of one round, next to the South shop with 10 coins and Loaded Dice. The star is six steps away and costs 17. Every second team also has a Payday. |
| `delayed` | Time Capsules pay out in round 2, and the platform lever is trapped |
| `casino` | Every team is at the casino fork with 60 coins |
| `casino-low` | The same with 3, 0 and 12 coins in turn |
| `casino-stars` | 2 stars each. Round 1 always brings the star invitation, and the first star is in vault 1. |
| `casino-reveal` | 1 star each. With three vaults and vault 1 picked, the first team sees the stars in vault 2. |
| `casino-credit` | Teams owe 4 and 9 with an offer on the spot, 4 with credit used, 10, and 1 |
| `safety-net` | 40 coins and a Safety Net in the pawn's bag, then its teammate's, then both. The first bet of round 1 loses. |
| `free-ticket` | Every team starts round 1 with a free ticket. The first wins and the second loses. |
| `casino-last` | A match of one round. The first team is at the fork with a Safety Net, and the second passes the South shop. |
| `duel` | Every team is one step from a Duel with 20 coins. First one against one, then two against two. The first team wins, the second loses. |
| `duel-credit` | The second team has 3 coins, a star and a Safety Net. It loses on the first team's turn. |
| `duel-poor` | Only the first team has coins. The second owes 8. |
| `duel-items` | A match of two rounds with full bags. Every Duel can be for an item. |
| `duel-stars` | A match of one round with a star each. Every Duel can be for a star, and the second team has an Insurance Policy. |
| `duel-specials` | Everyone owes 10. With four players, the Duels are for a lever and then a swap. |
| `solo` | Every team is one step from a Solo challenge that also has a hard version: for coins, then for items with full bags. |
| `solo-last` | A match of one round with 4 coins each. Prizes nobody could use are paid in coins. |
| `bet-funds` | As `solo` for coins. The second team has 3 coins to bet with. With five players or more, the third has none. |
| `bet-odds` | As `solo` for coins, with made-up earlier results, so the rates of the second challenge move. |
| `bet-duel` | The same for Duels. Needs three teams, so five players or more. |
| `bet-star` | Every team has a star and a Star Challenge. Needs three teams for bets. |
| `new-spaces` | One step from the Boss, the Trickster and Chance in turn, left to luck |
| `boss-peek` | Pick card 1, and the free star opens. Nobody can have it. |
| `boss-…` | Card 1 is the one you name: `redistribute`, `robbery`, `tax`, `survival`, `shuffle`, `surge`, `bounty`, `donation`, `purge`, `auction` or `gift` |
| `auction-…` | Card 1 is the auction, with this penalty: `coins`, `half`, `item`, `star`, `rolls`, `shop` or `nothing` |
| `auction-ties` | If nobody bids, two tosses settle nothing before a third |
| `auction-broke` | The first team has 4 coins, and the second owes 3 |
| `trick-…` | The wheel stops on this one: `trade`, `bags`, `reverse`, `mystery`, `give`, `lever`, `signal`, `crossed`, `borrow`, `coins` or `boost`. Take the right-hand road. |
| `trick-nothing` | A match of one round without coins. The wheel can do nothing. |
| `lasting` | A match of three rounds. A Price Surge, a Bounty and doubled spaces run together, and the first two end in turns 2 and 3. |
| `chance` | Every team is one step from Chance, with coins, stars and items |
| `chance-rare` | As `chance`, and the first exchange reel includes the swap of all stars |
| `chance-nothing` | Nobody has anything to exchange |
| `last-spaces` | A match of one round. Teams land on the Boss, the Trickster and Chance. |
| `wheels` | One step from Lucky, Unlucky and the three Events in turn, left to luck |
| `lucky-…`, `unlucky-…` | The wheel stops on this one: `coins`, `many`, `own`, `item`, `partner`, `shop`, `roll`, `rivals` or `jackpot` |
| `lucky-full` | A free item meets a full bag |
| `lucky-twice` | Two extra rolls in one turn, if you go left at the fork. The second pays 5 coins. |
| `lucky-last` | A match of one round. Nothing the wheels stop on can still happen. |
| `event-…` | This Event starts: `express`, `closed`, `toll`, `market`, `lucky`, `trap`, `walkway`, `boost` or `shared`. The next teams are about to meet it. |
| `event-push` | A third Event in the west pushes out the market |
| `event-all` | Four Events at once, which end after rounds 1, 2 and 3 |
| `event-closed-toll` | A closed road with a toll behind it |
| `event-nothing` | A match of one round. The last team's Event can't change anything any more. |
| `market-prices` | Everyone is one step from the market, with a sale, a surcharge, Loyalty Cards and a shop to miss |

The TV shows a yellow **Test** label all match. These matches save in their own folder, `.data-greybox-test`, so your normal match stays where it was. An ordinary game never opens one.

## Your four-phone test

Automated browsers have covered these steps, but nobody has confirmed them on real phones. Tick each one, and note the phone model, system and browser for anything that fails.

**Before you start.** Update to the latest version and reload any TV or phone page that was already open. Use phones of different makes if you can, including an iPhone and an Android phone. Turn on reduced motion on two of the phones. It's under **Accessibility**, then **Motion** on an iPhone, or **Remove animations** on most Android phones.

### Stage 5E checks

About 55 minutes with four phones, and 10 more with two extra players. That is an estimate from the number of steps. You need the laptop on a TV and four phones, two with reduced motion. Choose **10 rounds**, unless the scenario sets its own. The die shows 1 in round 1.

**The wheels**

- [ ] **CO. A first spin** (`wheels`). Play one round without explaining anything. Can everyone say what each wheel or Event did, and to whom? Can they read the list next to the wheel from the couch?
- [ ] **CP. Good luck** (`lucky-jackpot`). The first team should gain 20 coins, and its score should change only after the wheel stops. Did it get a reaction?
- [ ] **CQ. Roll again** (`lucky-twice`). The same player's phone should ask for another roll at once. Go left at the fork. The second **Roll again** should pay 5 coins. Is it clear why?
- [ ] **CR. Not possible** (`lucky-last`). Each wheel should stop on something crossed out, with the reason, and then pay or cost 5 coins. Did people understand it, or feel cheated?
- [ ] **CS. An item in secret** (`lucky-item`, `lucky-full`, `unlucky-item`). Only the team's phones should name the item. With a full bag, the player picks what to leave behind.
- [ ] **CT. Next rolls** (`unlucky-own`, `lucky-partner`, `unlucky-roll`). Play on until the change is used. Did the team remember it?

**Shop prices**

- [ ] **CU. A sale and a surcharge** (`market-prices`). The first team should see three things taken off, and the second 3 coins added. Compare each phone's price with what was really paid. Is it clear where each part of a price comes from?
- [ ] **CV. Leave without buying** (`market-prices`). Buy nothing with the second team. Its **Shop +3** should be gone afterwards.
- [ ] **CW. Not the West shop** (`event-market`). Buy at the market, walk on and pass the West shop. Do people see the difference? Is it quick enough?

**Events**

- [ ] **CX. A new road** (`event-express`). The second team should be offered the turquoise road. Can people find it on the TV without help?
- [ ] **CY. A closed road** (`event-closed`). The second team can't go straight on west. Is it clear that the road over the platform stays open?
- [ ] **CZ. A toll** (`event-toll`). The phone should warn before the player takes that road. The rival should pay up to 3 coins, and the owner should get them. The owner's own pawns pass for free.
- [ ] **DA. A trap** (`event-trap`). The first rival on it should lose up to 4 coins once, and the trap should go.
- [ ] **DB. Lucky stretch** (`event-lucky`). Two Blue spaces should look Lucky and spin the wheel.
- [ ] **DC. On the platform** (`event-walkway`, `event-boost`, `event-shared`). Can people say which pawns were moved, or who got what?
- [ ] **DD. Four at once** (`event-all`). Play three rounds. Can someone who looked away say what is running, whose it is and for how long? Do they notice when one ends?
- [ ] **DE. One too many** (`event-push`). The TV should say that the market had to go.
- [ ] **DF. Nothing left** (`event-nothing`). Is the explanation on the TV clear?

**When something goes wrong**

- [ ] **DG. Restart during a spin** (`lucky-many`). Stop the server while the wheel turns, and start it again without `--fresh`. After **Continue**, the same result should be there, paid once.
- [ ] **DH. Restart with Events** (`event-all`). Do the same. The Events, owners and turns left should be the same.
- [ ] **DI. Lose the player** (`lucky-roll`). Turn on airplane mode before the extra roll. The game should wait, and the host should be able to roll for them.
- [ ] **DJ. Reduced motion** (`lucky-coins`). Phones with it should say the same thing at the same time as the TV.

**With two extra players on the laptop,** set up [as for Stage 5C](#stage-5c-checks).

- [ ] **DK. Everyone pays** (`lucky-rivals`, `unlucky-rivals`). The TV should show who paid what. The amounts should add up.
- [ ] **DL. Time them.** Time a wheel and an Event from landing to the end of the turn. Do they still feel quick the fifth time?

Write down how often each Event came up in a normal match. Steve wants to look at their chances again afterwards (Q393 A).

### Stage 5D checks

About 70 minutes with four phones, and 25 more with two extra players. That is an estimate from the number of steps. Start each scenario with the command above and choose **10 rounds**, unless it sets its own. The die shows 1 in round 1. For the Boss, pick **card 1** and keep it. For the Trickster, take the right-hand road.

**The Boss**

- [ ] **BN. Keep or switch** (`boss-peek`). Pick card 1. The free star should open, and nobody can take it. Does everyone on the couch understand what was picked, what opened and what is still hidden? Did it get a reaction?
- [ ] **BO. A free star** (`boss-gift`). Keep card 1. The first team should have one more star, and the star on the board should stay at the same price.
- [ ] **BP. Price Surge** (`boss-surge`). The star should show 30 coins and four more rounds. The second team buys it for 30. The surge should end at once, and the next star should cost 17.
- [ ] **BQ. Bounty** (`boss-bounty`). The first team should be marked next to the star price and on its own score card. The second team rolls into a Duel against it. If it wins, 10 extra coins should come from the bank. Can people say who is marked, and for how long, without asking?
- [ ] **BR. Survival** (`boss-survival`). Both teams should see whether they got through. Each one that failed should lose 8 coins once, not once for each player. Is it clear that the result was made up?
- [ ] **BS. The other cards** (`boss-shuffle`, `boss-redistribute`, `boss-donation`, `boss-purge`). Play one turn of each. Could everyone say who gained and who lost?

**The auction**

- [ ] **BT. One bid for two** (`auction-coins`). Both phones of a team change the bid. Both should always show the same one, with the name of whoever set it. Watch the TV and the other team's phones: nothing there should move. Were 15 seconds enough to agree?
- [ ] **BU. The reveal** (`auction-coins`). The lowest bid should keep its coins and lose up to 15 as the penalty. The other team should pay its bid once.
- [ ] **BV. Nobody bids** (`auction-ties`). The TV should toss three times. Is it exciting or just long?
- [ ] **BW. Lose one phone, then the whole team** (`auction-half`). Turn on airplane mode on one phone. The clock should run on. Turn it on for the partner too. Now the clock should stop, and the TV should name both. Bring one back, and it should go on. In a second try, press **Go on without them**. Their last bid should count.
- [ ] **BX. Restart** (`auction-item`). Bid on both teams, then stop the server and start it again without `--fresh`. After **Continue**, both bids should be there, and the time within about a second.
- [ ] **BY. A shut shop and slow pawns** (`auction-shop`, `auction-rolls`). Play on for two rounds. The losing team should walk past its next shop once, or roll 3 at most once with each pawn. Did they remember why?

**The Trickster**

- [ ] **BZ. The wheel** (`trick-reverse`, `trick-borrow`, `trick-trade`, `trick-signal`). Can everyone see what happened, and does the team know what will happen on its next roll? Reverse should send the pawn backwards once.
- [ ] **CA. A secret purchase** (`trick-mystery`). The team should pay 5 coins. Only its phones should name the item.
- [ ] **CB. Nothing up its sleeve** (`trick-nothing`). Is the joke on the TV understood and long enough to read?

**Chance.** With two teams there is no last reel, since only one team is left.

- [ ] **CC. Your timing counts** (`chance`). The player says out loud which entry they are aiming for, then presses. The reel should stop on what their phone showed. Repeat with each phone, old and new. Write down how often they hit it. Is it too easy, too hard or unfair on one phone?
- [ ] **CD. TV and phone.** While a reel runs, look at both. If the TV is visibly behind, note by how much, and try its game mode. The phone counts.
- [ ] **CE. Reduced motion** (`chance`). A phone with reduced motion should show the same entries at the same pace. Check that nobody finds it unpleasant.
- [ ] **CF. Pause and restart** (`chance`). Press **Pause** while a reel runs, then go on. It should continue from the same entry. Then stop the server during a reel and start it again. The same reel should run on after **Continue**.
- [ ] **CG. Lose the player** (`chance`). Turn on airplane mode during a reel. Press **Let … answer**, and the teammate stops it. In a second try, bring the first phone back before that.
- [ ] **CH. Nothing to exchange** (`chance-nothing`). The reels should run anyway, and then the TV should say that there is nothing to exchange.
- [ ] **CI. Lasting effects run out** (`lasting`). The Bounty should end after the second turn and the surge after the third, unless someone buys the star. Is the TV still easy to read with all of it on?

**With two extra players on the laptop.** Set up six players [as for Stage 5C](#stage-5c-checks), with both windows next to each other.

- [ ] **CJ. Name someone** (`chance`). After the second reel, anyone of the first team should be able to name who stops the last one. Let someone on a phone be named. Is it clear whose moment it is?
- [ ] **CK. Someone else's trouble** (`chance`). Try to get two teams that didn't land there. The team that landed should neither gain nor lose anything. Do people enjoy that, or feel left out?
- [ ] **CL. Three bids** (`auction-star`). All three bids should open together, the lowest should lose a star or up to 10 coins, and both others should pay.
- [ ] **CM. The rare swap** (`chance-rare`). Look for **Swap all stars** on the second reel and try to hit it. If you do, the two teams should swap all their stars.
- [ ] **CN. Time them.** Time an auction, the Boss without one, the Trickster and Chance from landing to the end of the turn. When did attention drift?

The browser windows check the rules and let one person play several seats. They say nothing about touch, Wi-Fi delay or timing on a phone, so repeat CC on real phones only.

### Stage 5C checks

About 40 minutes with four phones, and 20 more with two extra players. Start each scenario with the command above and choose **10 rounds**. The die always shows 1 in round 1. If a road is asked in a Solo scenario, take the one past the Solo space. A star costs 15, so bets are 2, 4 or 6 coins.

**With four phones**

- [ ] **AV. First bets** (`solo`). The first team chooses **Standard**. Only the other two phones should get buttons. One bets 6 on a win, the other 2 on a loss. The TV shouldn't change when they do. Was ten seconds enough to understand it and choose?
- [ ] **AW. What the partner sees** (`solo`). In the same bet, the second phone should show fewer free coins and more reserved, but not who bet or on what.
- [ ] **AX. The reveal.** After ten seconds, the TV should show both bets, then the result, then the payout. The first team wins, so 6 should return 10 and the 2 should be lost. The betting team goes from 20 to 22 coins. Could everyone follow it from the couch?
- [ ] **AY. Change and cancel** (`solo`, second challenge). Bet, change the side, change the stake, then press **Take my bet back**. Then let the time run out. Nothing should be paid, and the result should follow at once.
- [ ] **AZ. Last second** (`solo`, a fresh start). Try to change a bet just as time runs out. The phone should either show the new bet or say that bets are closed. What the TV then shows has to match the phone.
- [ ] **BA. Three coins for two** (`bet-funds`). Both phones of the second team press 2 at the same moment. Only one bet should be accepted. The other phone should say why, and still offer 1 coin.
- [ ] **BB. Moved rates** (`bet-odds`). The first challenge should pay 1.67× and 2.50×. The second, in its standard version, should pay 1.81× and 2.23×, and the TV should say that earlier results moved it. Does anyone wonder why?
- [ ] **BC. Lose the player** (`solo`). Turn on airplane mode on the phone of the person who plays, while betting is open. The seconds should stop on every screen. Press **Go on without them** on the TV. In the second challenge, turn it off again instead. The time should then go on by itself.
- [ ] **BD. Lose a spectator** (`solo`, a fresh start). Bet, then turn on airplane mode on that phone. The game shouldn't wait. Come back before the time is up, and the bet should be there.
- [ ] **BE. Restart** (`solo`, a fresh start). Bet on both phones, then stop the server. Start it again without `--fresh`. After **Continue**, the bets and rates should be the same, the remaining time within about a second, and each bet should be paid once.
- [ ] **BF. Nobody to bet** (`duel`). With two teams, no betting should open and nothing should wait for it.
- [ ] **BG. Reduced motion.** Compare a phone with reduced motion and one without. Both should open and close betting together.

**With two extra players on the laptop.** Three teams need at least five people. Four phones and two browser windows make six:

1. Start the scenario and join with the four phones first.
2. On the laptop, open the join address from under the QR code in a private window, and join as a fifth player.
3. Open it in a different browser, such as Safari next to Chrome, and join as a sixth. Two private windows of the same browser would share one seat.
4. Place both windows next to each other. Leave the TV page where it is.

- [ ] **BH. A Duel with a watching team** (`duel`). Only the third team should be able to bet. The partners of the two who play should see the rates without buttons. If the watching team is on the laptop, start again with `--fresh` until it is on phones.
- [ ] **BM. Lose both players** (`duel`, a fresh start). While betting is open, turn on airplane mode on the phone of one of the two who play. Press **Go on without them**. Then do the same with the other's phone. The seconds should stop again, and the TV should name only the second player.
- [ ] **BI. Star Challenge** (`bet-star`). Before rolling, use the Star Challenge and pick a rival. The third team should get ten seconds before the result. The item should be gone from the bag, once.
- [ ] **BJ. No coins** (`bet-funds`). On the first challenge, the third team's phones should say that the team has no coins to bet with.
- [ ] **BK. Moved Duel rates** (`bet-duel`). The first Duel's rates should differ from 2.00×. The second one tests Luck, so it should pay 2.00× on both sides.
- [ ] **BL. Time it.** Time a Duel with bets from landing to the end of the turn. Do the people who only watch now have more fun, or does it just take longer?

These windows check the rules, not how a phone feels. Note which results came from real phones.

### Stage 5B checks

Since Stage 5C, `solo` and any Duel with a third team wait ten seconds for bets before the result. Nobody has to bet.

About 50 minutes. Start each scenario with the command above, join on four phones and choose **10 rounds**. `duel-items`, `duel-stars` and `solo-last` set their own length. The die always shows 1 in round 1. If a road is asked in a Solo scenario, take the one past the Solo space. Who wins is fixed, so watch the coins and the screens.

- [ ] **AG. First Duel** (`duel`). Roll. The TV should show both teams and one player each before any phone asks. Can everyone say who plays, and why it started? With four players there is only one rival, so nobody picks.
- [ ] **AH. Raise** (`duel`). The player who landed asks for 15. Only the rival's phone should get the question, with what they would have after winning or losing. Agree. The TV should say the result was simulated, and the teams should have 35 and 5 coins.
- [ ] **AI. No raise** (`duel`). In the second Duel, two against two, the TV should name all four of you. Only one player on each side should ever be asked. Propose a raise and refuse it. The loser should pay only the original amount. Did the partner mind not having a button?
- [ ] **AJ. Debt on someone else's turn** (`duel-credit`). The second team loses 5 and goes from 3 coins to −2. Its phone should offer a bet of up to 5 on credit, with **Use pawn A’s Safety Net if this loses** (or pawn B’s, whichever carries it). Pick a bet of 1: the tick should go away, because 1 coin gets nothing back. No other phone or the TV should mention the net. The first team's player shouldn't be able to go on until this is answered.
- [ ] **AK. Almost at the limit** (`duel-poor`). The first Duel is for steps, because the rival is too poor for coins. On the second team's turn, it owes 8, loses 2 and stops at −10. It gets no bet.
- [ ] **AL. An item** (`duel-items`). Pick **A random item**. The first team wins with full bags, so its phone should show the prize and ask what to throw out. The TV shouldn't name it, unless it is a powerful one. Ask the losing team whether they know what they lost. They should, from their own bag notes.
- [ ] **AM. A star** (`duel-stars`). Pick **A star**. The second team has five seconds to use its Insurance Policy. Use it. The first team should then have 2 stars, and the second should still have its 1. Did five seconds feel like enough?
- [ ] **AN. A lever from afar** (`duel-specials`). Pick the bridge, compare, go back, then pull it. The TV should show the bridge turn and the lever lock.
- [ ] **AO. Swap** (`duel-specials`). The second team wins a swap. Can the player tell from the phone which two pawns would move? Swap them. Nothing should happen for landing there.
- [ ] **AP. Solo, hard** (`solo`). Both screens should show the prize for each version and the 5 coins at risk. Choose **Hard**. The team should go from 20 to 40 coins.
- [ ] **AQ. Two items, full bags** (`solo`). The second team chooses **Hard** and is asked about each item. Throw something out for the first and leave the second.
- [ ] **AR. Last round** (`solo-last`). No hard version. The prizes should be 10 coins each, so both teams end on 14.
- [ ] **AS. Lose a phone** (`duel`). Propose a raise, then turn on airplane mode on the rival's phone before it answers. The TV should wait, name them and let you hand over that one question. The host should have no way to agree. Turn airplane mode off again before the teammate answers. The question should be back on the first phone.
- [ ] **AT. Restart** (`duel`, `duel-items`). Stop the server while a raise is waiting for an answer, and again while a player decides what to throw out. Start it again without `--fresh`. After **Continue**, the same question, amount and coins should be there.
- [ ] **AU. Time it.** Time a Duel for coins from landing to the end of the turn, with a raise. Is it too long for the two people who don't play?

### Stage 5A checks

About 45 minutes. Start each scenario with the command above, join on four phones and choose **10 rounds**. `casino-last` always has one round. Results are made up, so watch the coins and the screens, not the luck.

- [ ] **S. Smallest bet** (`casino`). Roll. Before anyone answers, the TV and the phone should say "at least one bet, of 5 coins or more". The rival phones should only say who is deciding.
- [ ] **T. Three bets** (`casino`). Go in. There should be no **Leave** button for the first bet, and one for the second and third. Bet 5 each time. After every bet the coins should change by what the TV said. After the third the pawn should walk on by itself, with the steps it had left.
- [ ] **U. All in** (`casino`). With the second team, press **All in**. The phone should ask again. **Go back** should change nothing. Try it once more and confirm. A compulsory bet that is the only choice isn't asked twice. How does the teammate feel about it?
- [ ] **V. Few coins** (`casino-low`). The first team should only be able to bet all 3 coins. The second team has none, so its pawn should walk past without a question.
- [ ] **W. Star, three vaults** (`casino-stars`). Choose **Three vaults**, then vault 1. Vault 2 or 3 should open empty. Keep vault 1. The team should go from 2 stars to 4. Bet one more, or leave. The star's price and place on the board shouldn't change.
- [ ] **X. Star, lost at once** (`casino-reveal`). Choose **Three vaults**, then vault 1. Vault 2 should open with the stars in it, and the team should have none left. Does everyone understand why?
- [ ] **Y. Keep the star** (`casino-stars`). Choose **Keep the star**. A coin bet should follow, without a **Leave** button.
- [ ] **Z. Credit** (`casino-credit`). The first team owes 4. Press **Not now**, roll, and take the casino road. The same offer should be back, now without **Not now**. Bet 2 on **Bold**. The team should end on 0 or −6, plus what its space pays. The second team owes 9, so it can only bet 1.
- [ ] **AA. Safety Net** (`safety-net`). Tick **Use pawn … Safety Net if this loses** and bet 15. Only that phone should mention the net until the bet loses. Then 7 coins should come back at once, to 32, and they can be bet.
- [ ] **AB. The teammate's net** (`safety-net`). The second team's net is in the other bag. The player's phone should say who has to pass it over before the bet. Can they find how?
- [ ] **AC. Free ticket** (`free-ticket`). The first team should win 5 coins as its turn starts, and the second should win nothing and lose nothing.
- [ ] **AD. Last turn** (`casino-last`). The first team can use its net. The second passes the South shop, which shouldn't sell one any more.
- [ ] **AE. Lose a phone** (`casino`). Turn on airplane mode during the first bet. The TV should wait. Press **Let … answer** and bet on the teammate's phone. For the second bet the TV should ask you again. Turn airplane mode off, and that bet should be back on the first phone.
- [ ] **AF. Restart** (`casino-stars`). Stop the server after vault 2 or 3 was opened, and start it again without `--fresh`. After **Continue**, the same vaults should be waiting. Keeping vault 1 should still win.

### Stage 4 checks

About 70 minutes. Start each scenario with the command above, join on four phones and choose **10 rounds**. `last-turns` and `last-coin` always have one round.

- [ ] **A. Shop** (`shops`). Roll and stop at the shop. From the couch, can everyone see what's for sale? Buy two items, leave, and check that the pawn walks the steps it had left.
- [ ] **B. Restart in a shop** (`shops`). Buy one item, stop the server and start it again with the same command but without `--fresh`. After **Continue**, the coins, stock and steps should be the same.
- [ ] **C. Full bag** (`bags`). Buy something, look at what you would throw out, then keep your bag. Nothing should have changed. Buy again and replace an item.
- [ ] **D. Teammate says yes or no** (`bags`). Pass an item to the other pawn. Only your teammate's phone should ask. Say no, then try again and say yes. Can both of you explain who decides?
- [ ] **E. Free item** (`free-items`). Roll, use Loaded Dice, choose 3 and pick an item. Rivals should see one more full slot, but not which item.
- [ ] **F. Moving** (`movement`). Use one item before rolling and, on another turn, one after. Try Reverse Gear, Portal and Remote Lever. Is it clear on the TV what happened?
- [ ] **G. Attack and defend** (`attacks`). Attack a pawn A and block it with the Shield. Attack a pawn B and let the time run out. Were five seconds enough? Did the pause feel too long?
- [ ] **H. Stars at stake** (`star-attacks`). Use a Star Challenge and a Heist. Does everyone understand that the result was made up, and what Insurance did? When both teammates are asked to defend, let one press **Let it happen**. The other should still be able to use the Insurance Policy.
- [ ] **I. Later effects** (`delayed`). Bury a Time Capsule, finish the round and watch the older ones pay out. Pull the platform lever.
- [ ] **J. Lose a phone in a shop** (`bags`). Turn on airplane mode while someone is in a shop. The TV should name them and wait. Press **Let … answer** and buy one item on the teammate's phone. The shop should then leave that phone, and the TV should ask you again. Turn airplane mode off. The same shop should be back on the first phone.
- [ ] **K. Lose a phone with a full bag** (`bags`). Before the first roll, the teammate passes an item. Then the player to roll turns on airplane mode. The TV should say they have a team decision, never mention an item, and not offer **Roll for**. Press **Let … answer** and make room on the teammate's phone. **Roll for** should appear now.
- [ ] **L. Come back in time** (`bags`). Repeat step K, but reconnect the first phone before the teammate answers. The question should return to it and leave the teammate's phone.
- [ ] **M. Private passing** (`bags`). Pass an item into a full bag while the other team watches the TV and their phones. Ask them what happened. They shouldn't know.
- [ ] **N. Use a passed item after the roll** (`full-bags`). Roll, let the teammate pass Loaded Dice, throw something out and use it. Then try a turn where you just walk.
- [ ] **O. Secret traps** (`traps`). Before rolling, the first team traps the platform lever, then leaves it alone as it walks past. Ask the other team whether they noticed. They should still be able to choose the same lever, so let them trap it too, then roll and pull it. The TV should show one trap, and the lever should still move. Only the first team's **Your trap waits** note should disappear. In round 2, use a Remote Lever on the platform. Now the second trap should go off.
- [ ] **P. Last turn** (`last-turns`). Look at what the South shop sells. Do players understand why some items are missing?
- [ ] **P2. Last coins** (`last-coin`). Before rolling, use Loaded Dice and choose 6. The first team should find Payday for sale but no Counterfeit Coin, because 10 coins can't pay for both the coin and the star. The second team already carries a Payday, so it should be offered the Counterfeit Coin. Let it buy one, walk to the star and try **half price**.
- [ ] **Q. Restart in the middle.** Stop the server during a teammate's shop decision (`bags`), a full bag (`bags`), a defence (`attacks`) and after two teams have trapped the same lever (`traps`). Start it again without `--fresh`. After **Continue**, everything should be where it was, with the seconds that were left.
- [ ] **R. Play normally.** Start without a scenario and play three rounds, buying what you like. Then play one round without using any items. Time both.

### Stage 3 checks

About 40 minutes. Skip any you have already verified. Steps 1 to 6 and 17 to 20 come from Stage 2.

- [ ] **1. Join.** Scan the QR code on all four phones. Try a name that's already taken. Write down each phone's model, system and browser.
- [ ] **2. Check connections.** Sit where you'll play and press **Check connections** on the TV. Write down the numbers.
- [ ] **3. Set the length.** Type `250` in the custom box. The TV should say what's wrong and block the draw. Type `36`, wait for the summary to show it, then select it and quickly type `36` again. It should still say 36 after a refresh. Then choose **10 rounds**.
- [ ] **4. Draw teams.** Spin once, press **Someone joining or leaving?** and undo the draw. Draw again for everyone. Rename one team from a phone.
- [ ] **5. Restart during a draw.** Undo the draw, start another and spin twice. Stop the server and start it again. The TV should wait for **Continue** with the same two people placed. Finish the draw.
- [ ] **6. Roll for order.** Tap **I'm ready**, then **Roll** on every phone. Can someone new explain who goes first and why?
- [ ] **7. Play three rounds with touch.** From the couch, can everyone read whose turn it is, which pawn moves, where the star is and the scores?
- [ ] **8. Watch every move to its end.** On phones with and without reduced motion, no question or **End turn** button should appear before the TV has shown the pawn arriving. The next player should never start before the last landing has been shown. If the laptop also has reduced motion, try a turn with it on. Pawns then jump from space to space, and everything still waits.
- [ ] **9. Choose roads.** At a fork, does the player know which road is which without help? Is the TV comfortable to follow?
- [ ] **10. Compare a lever.** The orange lever at the bottom left is close to Start. Before answering, ask the player to explain the table: what would change, and how far each pawn is from the star either way. Pull it, and ask the others what changed. Check that the next team can't pull it in the same round.
- [ ] **11. Time the turns.** Time a turn with two or more questions in one roll. Did anyone get bored waiting for the TV?
- [ ] **12. Buy a star.** Check the coins, the new price and that the star moves. If someone passes it, check that the pawn keeps walking.
- [ ] **13. Look around.** Drag and pinch the board on two phones at once. The TV should stay still. Then the active player turns on **Move the TV view too** and drags. The TV should follow, then return to the game a moment after they let go. Drag again during a long move, and just before a pawn stops. Close the board, and end a turn while dragging. The TV should never stay stuck.
- [ ] **14. Restart during each choice.** Stop the server while someone is choosing a road and start it again. After **Continue**, the same question, steps and coins should be waiting. Repeat at a lever and at a star. Repeat while a pawn is moving: after **Continue** nobody should have to wait for the rest of the move.
- [ ] **15. Hand over a road and a lever.** Turn on airplane mode while someone is choosing. The TV should wait. Press **Let … answer** and decide on the teammate's phone. If the same roll brings another question, the TV should ask you again.
- [ ] **16. Come back in time.** Repeat step 15, but reconnect the first phone before the teammate answers. The question should return to it and leave the teammate's phone.
- [ ] **17. Lose a phone before a roll.** Lock the phone of the player whose turn it is and wait for the red warning. Unlock it and check it returns to the same player. Repeat, and press **Roll for** on the TV.
- [ ] **18. Lose a star choice.** At a star, turn on airplane mode, press **Let … answer** and decide on the teammate's phone. At another star, reconnect the first phone before the teammate answers. The choice should return to it.
- [ ] **19. No internet.** Unplug the router's internet cable but keep its Wi-Fi on. Join and play one turn. Watch for phones that switch to mobile data.
- [ ] **20. Motion, optional.** Follow the next section on each phone. A failure here doesn't hold up Stage 5.

Also note how long a round takes, and any moment when people were bored or lost.

## Try a whole match

**You, one phone and seven computer players, from the opening dice to the final standings.** It has its own server and saves, so your other matches stay as they are. Run `npm ci` once first.

```sh
npm run board:play -- --players 8 --bots 7 --rounds 10 --speed fast --port 4201
```

1. Open the TV link from the terminal on the laptop. That link is only for you. If macOS asks about incoming connections, allow it.
2. Scan the code on the screen with your phone. Enter a name and tap a seat. The colour is your team, so this is also how you choose a teammate. Computer players are called **Bot 1**, **Bot 2** and so on, and take the seats that are left.
3. Press **Start** on the laptop, then **I'm ready** on the phone, and roll for turn order. There is no team wheel here, because the seats already make the teams.
4. Play. The laptop shows the results of a round and goes on by itself, or at once with **Start round …**. You never need a second phone.
5. To stop, press Ctrl+C in the terminal. To go on later, use the same command and press **Continue** on the laptop. To start over, add `--fresh`.

| You want | Change |
| --- | --- |
| A friend as teammate or rival | `--bots 6`. Both scan, and seats of the same colour are one team. At four players: `--players 4 --bots 2` |
| Only people | `--bots 0` |
| A team of three at seven or nine players | `--trio` |
| A longer match | `--rounds 40`, up to 100 |
| Computer players that take their time, or none at all | `--speed realistic` or `--speed instant`. Animations, timers and minigames stay as they are |
| Parcel Recall, which is still a draft | `--game parcel-recall`. It comes in every round for everyone, in this test only. The TV lists those rounds before the opening dice, and then says when the next one is |
| The same dice again | `--seed 7`. It repeats exactly only if everybody presses the same at the same moment |
| Two matches at once | Another `--port` for each |

Eight players take about 10 minutes for 10 rounds and 40 minutes for 40, if you press quickly. In ten rounds the whole table buys only about one star, so take 20 or more to see the race. Without `--game`, every round's game has a made-up result, because no minigame is approved yet.

**What to watch for:** how long you wait between your turns, whether you can follow what the others did, which of your decisions felt interesting, and whether you'd play another round. If the TV says that a computer player is stuck, note which step it names.

## Try one minigame

This makes a small practice game with three doors. You need the laptop, one phone and about ten minutes. Nothing here touches your saved matches.

Run this once in the project folder:

```sh
npm ci
```

```sh
npm run game:new -- door-test "Door Test"
```

**1. Alone, with one phone**

```sh
npm run game:play -- door-test --players 4 --bots 3 --port 4101
```

1. Open the TV link from the terminal on the laptop. If macOS asks about incoming connections, allow it.
2. Scan the code on the screen. Enter a name, tap a seat and tap **Join**.
3. Press **Start** on the laptop, then **I'm ready** on the phone.
4. Watch the laptop. It shows a door for one second. Then tap that door on the phone. It should say **✓ Counted**.
5. See who won, and tap **Play again** on the phone. You shouldn't have to scan again.
6. In the middle of a round, lock the phone. The laptop should say within about a second that it waits for you. Unlock it, and the game should count down and go on.
7. Press Ctrl+C in the terminal, run the same command again and press **Continue** on the laptop.

**2. With a second person**

```sh
npm run game:play -- door-test --players 4 --bots 2 --port 4102
```

Both of you scan. Choose **One player from each team** on the laptop. Sit in one team first: you should take turns, and whoever watches gets no buttons.

**3. Inside a match**

```sh
npm run game:play -- door-test --in-match --players 4 --bots 3 --port 4103
```

The board shows for five seconds, then the game comes. After the result, round 2 starts on the board. Play a turn or two.

**What to report:** the phone and browser, which step went wrong and what both screens said. Also say if the game ever stopped although nobody had put a phone away, if a tap felt slow, and if anything was hard to read from the sofa.

When you are done, stop everything with Ctrl+C and remove the practice game:

```sh
rm -r src/minigames/door-test .data-minigame/door-test-*
```

All options are in the [kit guide](game-kit.md#play-it).

## Test motion on a real phone

Phone browsers only share motion with secure (https) pages. The normal link is http, so motion can't work there. For a motion test only:

```sh
npm run greybox -- --https
```

The laptop makes its own certificate, so every browser warns before it opens the page.

- **iPhone:** tap **Show Details**, then **visit this website**.
- **Android:** tap **Advanced**, then **Proceed**.

Join, tap **Try motion** and choose **Allow** if asked. Shake the phone and check that the bar fills. Write down the phone model, system and browser, whether the page opened, whether it asked and whether shaking worked.

It has worked on one physical phone, whose model wasn't recorded. Safari in the iOS 18.1 simulator failed to open the page. Other phones, and several at once, are untested. Don't use this mode for guests. The normal link stays http, and every motion game will have a touch version (Q370 A).

## What the connection labels mean

| Label | Typical reply | Slowest reply | Unanswered |
| --- | --- | --- | --- |
| Good | up to 150 ms | up to 500 ms | none |
| Fair | up to 400 ms | up to 1.5 s | 1 |
| Poor | slower | slower | 2 or more |

The label shows the worst of the three. These limits are guesses until you've tested on real Wi-Fi.
