# The 30 items · Stage 4 status

Names, prices, shelves and stock come from the approved trial catalogue and haven't changed. The code is in [`items.ts`](../../src/shared/items.ts), [`powers.ts`](../../src/engine/powers.ts) and [`shop.ts`](../../src/engine/shop.ts).

**27 items work in full and 2 work with a made-up contest result. The last one, Safety Net, came with the casino.**

| Status | Items |
| --- | --- |
| **Temporary result** | Heist Contract (its star theft) and Star Challenge. Everything around the contest is real: who can be targeted, what it costs, how to defend and what changes hands. Only who wins is made up. The TV says "Simulated result. No game was played." |
| **Added in Stage 5A** | Safety Net works for casino bets, including a bet on credit after a [Duel](../greybox-stage-5b/encounters.md#debt-and-credit). The [casino reference](../greybox-stage-5a/casino.md#safety-net) covers it. |
| **Changed in Stage 5B** | An Insurance Policy also keeps a star staked in an ordinary Duel. A Shield doesn't stop a Duel. A Star Challenge counts as a Duel won. |
| **Changed in Stage 5C** | A Star Challenge waits ten seconds for [bets](../greybox-stage-5c/betting.md) before its result, if a third team can bet. |

## Where and when

- **Tier** says when an item can first appear: early, middle or late third of the match. Common items are always possible.
- **Kind.** You *use* an active item. A *passive* one works by itself. A *reactive* one answers something.
- **Last chance** is when shops and Item spaces stop offering it, because nobody could still use it (Q254). "Next turn" means the team must have a turn left. "Or this walk" items are explained [below](#the-last-turns).

### Common · every shop, no limit

| Item | Price | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- |
| Stride | 4 | Active, before or after the roll | Own roll | +2. | Next turn |
| Second Chance | 5 | Active, after the roll | Own roll | Replaces the die with a fresh one. Bonuses stay. | Next turn |
| Shield | 5 | Reactive | An item attack | Stops Dead Weight, Tripwire, Detour, Bag Snatch, Gust, a rival's Switcheroo, a Heist for coins and a lever trap. Not a star loss. | [More left to block](#shield) than your team's Shields cover |

### West · Movement

| Item | Price | Tier | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- | --- |
| Brakes | 3 | Early | Active, before or after the roll | Own roll | −1, never below 1. | Next turn |
| Double Dice | 8 | Early | Active, before or after the roll | Own roll | Adds a second die. | Next turn |
| Reverse Gear | 8 | Early | Active, before or after the roll | Own pawn | Walks back along its own recorded path. Where it stops counts, including a star to buy. It passes shops, stars and levers without stopping. | Next turn |
| Pace Setter | 8 | Middle | Active, before or after the roll | Own roll | The die becomes 4. | Next turn |
| Relay Baton | 9 | Middle | Active, before or after the roll | Own other pawn | +4 on its next roll. A Tripwire still caps it at 3. | Two team turns left |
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
| Sabotaged Lever | 10 | Middle | Active, secret | A lever that your team hasn't trapped | The next team to pull it loses up to 5 coins. The lever still moves. [Traps of several teams](#several-traps-on-one-lever-q375-a) wait their turn. | A rival turn after your next |
| Bag Snatch | 12 | Middle | Active | Rival pawn's bag | Takes one random item, with its age. | Next turn |
| Heist Contract | 15 | Late | Active | Rival team | Takes up to 8 coins, or costs 15 more to try for a star. The fee is never returned. **Star contest is simulated: 17.5% for the defender.** | Next turn |
| Star Signal | 17 | Late | Active | The star | Moves it at least 12 steps away. The price and next star stay the same. | Next turn |
| Star Challenge | 18 | Late | Active | Rival team | Both teams need a star. The loser gives one up. **Contest is simulated: 50/50.** | Next turn |

### South · Economy and support

| Item | Price | Tier | Kind | Aimed at | What happens | Last chance |
| --- | --- | --- | --- | --- | --- | --- |
| Loyalty Card | 3 | Early | Passive | Own next purchase | 4 coins off, never below 0. It leaves the bag and makes room. | Next turn, or something else worth buying on this walk |
| Rain Boots | 4 | Early | Passive | Own next Red space | It costs nothing. | Next turn, or a Red space this walk can end on |
| Payday | 7 | Early | Passive | Own next Blue space | 6 more coins, never doubled. | Next turn, or a Blue space this walk can end on |
| Time Capsule | 5 | Middle | Active | Own team | Puts away 5 more coins. Pays 15 four rounds later, of which 10 count as income. | Five rounds left |
| Safety Net | 7 | Middle | Reactive | Casino loss | [Half a casino loss back](../greybox-stage-5a/casino.md#safety-net), rounded down | |
| Star Compass | 9 | Middle | Active | Own team | Privately shows the next star until the current one is sold. | Next turn |
| Counterfeit Coin | 10 | Late | Reactive | Own star purchase | Half price, rounded up. 25% chance of being caught: pay up to 5 coins and miss the star. | Next turn, or the star on this walk with enough coins left |
| Remote Lever | 13 | Late | Active | Any unlocked lever | Pulls it from anywhere, after the usual comparison. Locks it for the round. Sets off a trap. | Next turn |
| Insurance Policy | 14 | Late | Reactive | A star loss | Keeps the star. If a Star Challenge was lost, the bank pays the winner and the star price doesn't change. | [More star attacks left](#insurance-policy) than policies in your team's bags |

## Rules for all of them

- **One active item a turn**, before rolling or after the roll and before the first step. A shop visit never reopens that window. Passive and reactive items don't count.
- **Roll order (Q251).** Die or replacement, then bonuses and penalties, then a Tripwire's cap. At least 1.
- **Stopping after the roll.** The phone stops only if an item could change something. It counts every number a new die could show, and items in the teammate's bag, even when the moving pawn's bag is full.
- **Defending (Q374).** The target always has five seconds once the TV has shown the attack, whether or not it can defend. An attack on a pawn is answered by whoever controls it next, from that pawn's bag. For shared coins or stars, any teammate can answer from either bag, and the first block counts. Letting it happen early is allowed, and a teammate can still block. With no answer the item is kept and the attack lands. An answer at or after five seconds is too late.
- **Unusable items** can't be chosen. An item with no legal target doesn't appear among the ones to use.
- **Who sees what**

| Everyone | Your team only |
| --- | --- |
| How many slots are full, what was bought and its price, and any late item gained for free or by theft | What is in your bags, transfers and free choices |
| Items used and their targets, blocks, waiting effects on a pawn | That you set a trap and on which lever (Q373), your buried Time Capsules, what the Star Compass shows |

## Conflicts found in the older notes

The latest decision was used each time.

| Older text | Used now |
| --- | --- |
| Round 21 gives different numbers for Time Capsule and Gust. | Four rounds, and 2 to 6 steps, as in Rounds 38 and 39. |
| Solo teams had one-pawn versions of Portal and Relay Baton. | They act on the solo team's other pawn (Q244–249). |
| Heist defence is described only as a 15–20% target. | 17.5% as a labelled placeholder. The real contest must set it. |

## The last turns

Round 39 only counted turns, so it could sell something the last walk could never use. The game now also looks at the roads, spaces, shops, star and levers this walk can still reach, and at which rivals still move. It never guesses what anyone will choose, and uses only public information and the team's own.

**Coins are counted as they would really be spent.** The game tries every road, lever and purchase that is left. A Payday, Counterfeit Coin or Loyalty Card on a shelf helps only if the team can also pay for it, in a shop this walk passes, before it is needed. One in either of the team's bags counts, because it can be passed over.

| Item | Round 39 study | Game | Why |
| --- | --- | --- | --- |
| Counterfeit Coin | Any steps left | The star can still be reached, with half its price left after paying for the coin | The two reported cases: no star on the way, and a Payday counted that nobody had paid for |
| Payday | Any steps left | The walk can end on Blue | It only works on landing |
| Rain Boots | Any steps left | The walk can end on Red with a coin left | Without coins there is nothing to save |
| Loyalty Card | Any steps left | Something else worth buying is affordable, here or further on | It needs a second purchase |
| Shield | Any turn left in the match | [More could still need blocking](#shield) than the team's Shields cover | Sold when both pawns had one, one attack was left and no lever was near |
| Insurance Policy | Any turn left in the match | [More star attacks are still legal](#insurance-policy) than the team holds policies | The reported case: sold for 14 while the only rival had 14 coins and no star |
| A second copy | Any steps left | There can be a second chance to use it | One landing uses one Payday |
| Sabotaged Lever | Two rounds left | A rival still moves after the team's next turn | One later rival is enough |
| Reverse Gear | Next turn | Also needs a path to walk back along | A pawn on Start that hasn't moved has none |

These apply only when they matter, which is mostly a team's last turn. Tests compare every other case with the study, which hasn't changed. Another test plays 150 random last turns through the real match, trying every choice, and the shop agrees each time.

The check leans towards selling: it says no only when the rules leave no way at all.

### Shield

Shops and Item spaces offer one only while it could block something that the team's other Shields can't. This holds all match. What counts as something to block:

- **A rival's turn, if it can hold an item by then.** That is one attack. Which items it has is secret, so any item counts.
- **An open lever this walk can still reach,** if a coin is left for a trap to take. Any open lever could be trapped.
- **A lever won in a Duel,** also on a rival's turn. Either pawn's Shield stops its trap. The Duel itself can't be blocked.
- **Both levers on each later turn of the team's own.**

An attack can be on one pawn, which only a Shield in that pawn's own bag stops, or on the coins they share, which either pawn's Shield stops. A lever trap is always about shared coins. So each pawn may need as many Shields as there are attacks before the team's next turn, when Shields can change bags again.

A new Shield goes to the pawn that moves. On the last round, with one attack left and no lever near:

| Moving pawn has | Partner has | Offered? | Why |
| --- | --- | --- | --- |
| 0 | 0 or more | Yes | The moving pawn is open. Its partner's controller could pass a Shield over, but doesn't have to. |
| 1 | 0 | Yes | The partner is open |
| 1 | 1 | No | Both are covered |
| 2 | 0 | No | One of the two can be passed over, just like a new one |

An open lever ahead adds one. A test plays 48 such endings through the real match, with every attack, trap and way to pass Shields over, and the shop agrees each time.

With a later turn left, the team gets the benefit of the doubt. The check doesn't work out whether that later walk could really reach both levers, so it may sell a Shield that turns out not to matter.

### Insurance Policy

Shops and Item spaces offer one only while more attacks on the team's star are still legal than the team holds policies, in both bags together. The team must have a star, or still be able to get one. This holds all match, not only on the last turn. Each later turn counts as one attack if:

- **The rival can hold an item by then.** It has one now, or a whole turn in between to get one. Which items it has is secret, so any item counts.
- **It can pay 15 for a Heist, or own a star for a Star Challenge.** This counts its coins now, 4 for each round's game before that turn, a Time Capsule that pays by then and whatever a whole turn in between could bring. A rival that starts its turn on a star could also buy it at half price first, if it holds two items.
- **Or it is the team's own turn,** and it could lose a Star Challenge it starts itself.
- **Or that turn could end on a Duel space,** in the last third of the match, with a star on another team to play against. See [Duels](../greybox-stage-5b/encounters.md).

Time Capsules aren't a secret here: burying one is announced to everyone. A rival with a whole turn in between gets the benefit of the doubt, so a policy may be sold that turns out not to matter. One that could matter is never held back. Another test plays the last rival turn through the real match in 80 random situations, with every item that matters for a star attack, and the shop agrees each time.

![The South shop on the last turn, with only what can still be used](phone-last-turn.png)

## Several traps on one lever (Q375 A)

- Each team can have one trap waiting on a lever. It can set a new one there once its own has gone off.
- Traps wait in the order they were set. Each pull sets off only the oldest, whether the lever is pulled from its space or with a Remote Lever.
- A Shield stops the trap that went off and leaves the others.
- The lever moves and locks for the round as usual, so one lever sets off at most one trap a round.
- A lever is missing from a team's own list only while that team's trap waits there. Rivals' traps change nothing a player can see.
- The TV says that a lever was trapped when one goes off, but never by whom or whether more are waiting. A team can tell from its own note whether it was theirs.
