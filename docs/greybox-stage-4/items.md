# The 30 items · Stage 4 status

Names, prices, shelves and stock come from the approved trial catalogue and haven't changed. The code is in [`items.ts`](../../src/shared/items.ts), [`powers.ts`](../../src/engine/powers.ts) and [`shop.ts`](../../src/engine/shop.ts).

**27 items work in full, 2 work with a made-up contest result, and 1 is held back.**

| Status | Items |
| --- | --- |
| **Temporary result** | Heist Contract (its star theft) and Star Challenge. Everything around the contest is real: who can be targeted, what it costs, how to defend and what changes hands. Only who wins is made up. The TV says "Simulated result. No game was played." |
| **Held back** | Safety Net only works at the casino, which is Stage 5. No shop sells it and no Item space offers it. |

## Where and when

- **Tier** says when an item can first appear: early, middle or late third of the match. Common items are always possible.
- **Kind.** You *use* an active item. A *passive* one works by itself. A *reactive* one answers something.
- **Last chance** is when shops and Item spaces stop offering it, because nobody could still use it (Q254). "Next turn" means the team must have a turn left.

### Common · every shop, no limit

| Item | Price | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- |
| Stride | 4 | Active, before or after the roll | Own roll | +2. | Next turn |
| Second Chance | 5 | Active, after the roll | Own roll | Replaces the die with a fresh one. Bonuses stay. | Next turn |
| Shield | 5 | Reactive | An item attack | Stops Dead Weight, Tripwire, Detour, Bag Snatch, Gust, a rival's Switcheroo, a Heist for coins and a lever trap. Not a star loss. | Any turn left in the match |

### West · Movement

| Item | Price | Tier | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- | --- |
| Brakes | 3 | Early | Active, before or after the roll | Own roll | −1, never below 1. | Next turn |
| Double Dice | 8 | Early | Active, before or after the roll | Own roll | Adds a second die. | Next turn |
| Reverse Gear | 8 | Early | Active, before or after the roll | Own pawn | Walks back along its own recorded path. Where it stops counts, including a star to buy. It passes shops, stars and levers without stopping. | Next turn |
| Pace Setter | 8 | Middle | Active, before or after the roll | Own roll | The die becomes 4. | Next turn |
| Relay Baton | 9 | Middle | Active, before or after the roll | Own other pawn | +4 on its next roll. A Tripwire still caps it at 3. | Two rounds left |
| Portal | 11 | Middle | Active, before or after the roll | Own other pawn's space | Jumps there. No landing effect. A star there can be bought at once. | Next turn |
| Perfect Six | 13 | Late | Active, before or after the roll | Own roll | The die becomes 6. | Next turn |
| Loaded Dice | 15 | Late | Active, before or after the roll | Own roll | Choose 1 to 6. | Next turn |
| Switcheroo | 16 | Late | Active, before or after the roll | Any other pawn | Swaps places with no landing effects. The user can buy a star at once. The other pawn waits for its next turn. A Shield stops a rival's swap. | Next turn |

### East · Interference

| Item | Price | Tier | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- | --- |
| Dead Weight | 5 | Early | Active | Rival pawn | −2 on its next roll, never below 1. | A rival turn after your next |
| Gust | 8 | Early | Active | Rival pawn | Pushes it 2 to 6 steps back along its own path. No landing effect, shop or star. | Next turn |
| Tripwire | 9 | Early | Active | Rival pawn | Its next die is a random 1, 2 or 3, and the total stays capped at 3 after every bonus. | A rival turn after your next |
| Detour | 8 | Middle | Active | Rival pawn | You choose its next fork. It waits as long as it takes to reach one. | A rival turn after your next |
| Sabotaged Lever | 10 | Middle | Active, secret | A lever | The next team to pull it loses up to 5 coins. The lever still moves. | Two rounds left |
| Bag Snatch | 12 | Middle | Active | Rival pawn's bag | Takes one random item, with its age. | Next turn |
| Heist Contract | 15 | Late | Active | Rival team | Takes up to 8 coins, or costs 15 more to try for a star. The fee is never returned. **Star contest is simulated: 17.5% for the defender.** | Next turn |
| Star Signal | 17 | Late | Active | The star | Moves it at least 12 steps away. The price and next star stay the same. | Next turn |
| Star Challenge | 18 | Late | Active | Rival team | Both teams need a star. The loser gives one up. **Contest is simulated: 50/50.** | Next turn |

### South · Economy and support

| Item | Price | Tier | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- | --- |
| Loyalty Card | 3 | Early | Passive | Own next purchase | 4 coins off, never below 0. It leaves the bag and makes room. | Own steps or turns left |
| Rain Boots | 4 | Early | Passive | Own next Red space | It costs nothing. | Own steps or turns left |
| Payday | 7 | Early | Passive | Own next Blue space | 6 more coins, never doubled. | Own steps or turns left |
| Time Capsule | 5 | Middle | Active | Own team | Puts away 5 more coins. Pays 15 four rounds later, of which 10 count as income. | Five rounds left |
| Safety Net | 7 | Middle | Reactive | Casino loss | **Held back until Stage 5.** | |
| Star Compass | 9 | Middle | Active | Own team | Privately shows the next star until the current one is sold. | Next turn |
| Counterfeit Coin | 10 | Late | Reactive | Own star purchase | Half price, rounded up. 25% chance of being caught: pay up to 5 coins and miss the star. | Own steps or turns left |
| Remote Lever | 13 | Late | Active | Any unlocked lever | Pulls it from anywhere, after the usual comparison. Locks it for the round. Sets off a trap. | Next turn |
| Insurance Policy | 14 | Late | Reactive | A star loss | Keeps the star. If a Star Challenge was lost, the bank pays the winner and the star price doesn't change. | Any turn left in the match |

## Rules for all of them

- **One active item a turn**, before rolling or after the roll and before the first step. A shop visit never reopens that window. Passive and reactive items don't count.
- **Roll order (Q251).** Die or replacement, then bonuses and penalties, then a Tripwire's cap. At least 1.
- **Defending.** The target has five seconds once the TV has shown the attack. An attack on a pawn is answered by whoever controls it next, from that pawn's bag. For shared coins or stars, any teammate can answer from either bag, and the first answer counts. With no answer the item is kept and the attack lands.
- **Unusable items** can't be chosen. An item with no legal target doesn't appear among the ones to use.
- **Who sees what**

| Everyone | Your team only |
| --- | --- |
| How many slots are full, what was bought and its price, and any late item gained for free or by theft | What is in your bags, transfers and free choices |
| Items used and their targets, blocks, waiting effects on a pawn | Which lever you trapped, your buried Time Capsules, what the Star Compass shows |

## Conflicts found in the older notes

The latest decision was used each time.

| Older text | Used now |
| --- | --- |
| Round 21 gives different numbers for Time Capsule and Gust. | Four rounds, and 2 to 6 steps, as in Rounds 38 and 39. |
| Solo teams had one-pawn versions of Portal and Relay Baton. | They act on the solo team's other pawn (Q244–249). |
| Heist defence is described only as a 15–20% target. | 17.5% as a labelled placeholder. The real contest must set it. |

**Small known leak.** A lever that is already trapped isn't offered to a second Sabotaged Lever. That team could work out that it is trapped.
