# Board design

[Current rules and next steps through Q370](handoff.md) · [Original Stage 1 brief](astra-prompt.md)

[Open the Round 38 browser simulator](round-38/board.html)

## Agreed direction

The main attraction is racing other players to a star. Players should also have reasons to explore and to position themselves for a later opportunity. A first-time player should be able to explain where they are going and why.

| Decision | Design target |
| --- | --- |
| Group | Up to 10 players on up to five teams. Every team alternates two pawns. Odd counts default to pairs and one solo team. Only at seven or nine may the host choose a trio instead of the solo team. |
| Scale | Players encounter one another regularly and can venture into distinct areas. Avoid long stretches of isolation. |
| Readability | From the couch, players can trace the main paths and see how the areas connect in one overview. Zoom can reveal individual spaces. |
| Direction | Start with one-way paths and clear forks. Players follow the path between choices. |
| Decisions | Aim for one meaningful decision per player every two or three turns. Allow plenty of forks across the board while keeping any one journey simple. |
| Cooperation | Give teammates occasional opportunities to help each other. A solo player should still be able to navigate the board independently. |
| Changes | A local connection can change during play. The rest of the board stays familiar. |
| Length | Let the host choose the round count. Aim for around 90 minutes with a two-hour upper target. Default to 40 team rounds pending playtests. |
| Round | One pawn per team moves, then a minigame with variable participation. Each winning team earns one prize and one victory. A trio rotates three players over two pawns. Everyone plays the last minigame for a higher reward. |
| Finale | Secret bonus categories. Default three awards, host range zero to five. Rank by stars then actual coin balance, with sudden death for an exact first-place tie. |
| Order | Add both rolls to rank teams once. Solo players roll twice. The higher roller moves first within a pair, with a random choice on a tie. |
| Coins | The star race comes first, with meaningful spending decisions. Blue and Red have equal nominal amounts. Double their base values in the last six rounds. Resolve a landing effect before checking the price on an exact star landing. |
| Casino | One casino with a one-step detour at J. K connects the eastern approach to G. Entry commits the player to a wager before seeing the game. Keep one game per visit. Raise all three stakes with a slower increase for the minimum. No gambling at zero coins. |
| Pricing | Each team starts with the price of one star. Each purchase raises the price for everyone. Casino wins leave the price and location unchanged. Choose the increase from the match length and let the host override it. |
| Events | Use layout C with triggers on the outer west path, fork C and the platform. Repeats refresh ownership. A third distinct effect replaces the oldest in the region. |

## Implications to test

With the prototype's six-sided die, a pawn travels 70 spaces on average over 20 rounds. That suggests roughly 7 to 10 meaningful decisions per player. If every decision came from a fork, the average distance between choices would be about 7 to 10.5 spaces along a path. Other decisions may take up some of that time. These figures describe a journey, not the total size of the board.

At ten players and 40 rounds there are 200 board turns. Each extra five seconds on every turn adds 16 minutes and 40 seconds to the match.

## Agreed layout direction

Use a roughly balanced, asymmetrical outer circuit with one-way shortcuts and detours. Everyone starts together and reaches a fork in the first few spaces. Give each area a distinct reason to visit and connect it to roughly two or three others. When a star moves, aim to give a player a useful chance to change course within two or three turns.

Keep one active star. Exclude the two sites within six steps of Start from the opening draw only. Hide the next location until a player gets close to the active star, then reveal it to everyone. This gives teams time to explore before they know exactly where to send the second player. Reveal within four directed steps. A pawn on the next site when the star moves may buy at the start of its next turn if that star is still there.

## Round 3 candidates

**S** marks the shared start. Letters mark forks. White circles are ordinary spaces, including places where paths merge. Every marker counts as one space. The filled star is active and the outlined star shows a possible next location. Arrows are one-way. All three layouts put the first fork two steps from the start.

### 1. Parallel shortcuts

![Outer circuit with three shortcuts and two side paths](01-shortcuts.png)

At A, take the left side through B for the active star in 12 total steps from S. Or head up to C and across to D for the preview in 23 total steps. The latter route saves six steps over going via B and the active star's shorter bypass.

The ends offer excursions, while C decides whether to cross the board or circle back through the start. The main weakness is that both routes at B feed into the same stretch. When neither star is on the longer detour, what would make a player take it?

### 2. Shared crossroads

![Multiple entrances feeding a shared central route](02-crossroads.png)

A sends one teammate through G for the active star in 14 steps from S. The other can travel via B and C to reach the preview in 17. Those distances make timing matter. If the second player passes the preview before it activates, they may miss it by a single roll.

The west side offers a longer route around the shared stretch. The east side lets players return to the middle, and the south offers a choice of routes back to the start. A player who has just bought the active star needs 35 steps to reach the preview. That encourages splitting up but could be punishing for a solo player.

### 3. Opposing loops

![Clockwise outer path linked to a counterclockwise inner path](03-counterflow.png)

From S, take the outside via B to reach the active star in 14 steps. The other player can cut in at A, continue through E and exit at F to reach the preview in 21. Following the outside past the active star takes 30 steps to reach the preview.

The outside rewards committing to a direction. The inside offers frequent chances to exit on different sides of the board. The repeated pattern makes the exits easy to learn but gives the four sides less individual character. Try varying one side in the next sketch if this layout wins.

## Route checks

| Candidate | Spaces | Forks | Steps between forks | Average forks passed in 20 turns | Longest shortest route between any two different spaces |
| --- | ---: | ---: | ---: | ---: | ---: |
| Parallel shortcuts | 65 | 5 | 6–10 | 8.7 | 37 |
| Shared crossroads | 83 | 8 | 4–10 | 10.5 | 46 |
| Opposing loops | 77 | 8 | 5–10 | 9.5 | 33 |

Every space can reach every other space on each directed layout. Distances count steps along the arrows. The fork averages come from 10,000 simulated journeys per board with a six-sided die, choosing each outgoing route with equal probability and counting a fork when leaving it. These checks cover movement only. An available fork may do little for a particular star chase, and a low roll can delay a decision beyond three turns.

## Round 4 · Opposing loops and overpasses

Candidate 3 is the starting point. Keep roughly its density, vary the shape and try one or two unmistakable overpasses. Players can change paths at lettered forks only. We will judge density through play before fixing the number of spaces.

[Open the 20-round replay](round-4/replay.html) · [Compare the three variations and simulation results](round-4/layouts.md)

## Round 5 · Moving connections

[Open the interactive simulator](round-5/board.html) · [First lever decision](round-5/lever.png)

Use 3A as the foundation. Retain its density and overpass, with more irregular bends inspired by 3C. The simulator adds a single space between E and G, bringing the total to 82. The west bridge and centre shortcut can each reverse independently. The heavy arrows indicate their current directions. The west bridge carries its fork to the other end when reversed.

**Try the first decision.** Select Pause at levers and Next lever. On turn 3, 2a can cut 2b’s shortest route from 28 to 15 steps. In match 1, with no further pulls, this brings the first preview forward from turn 51 to 15 and the first claim from turn 65 to 32. The first claim goes to 1b. Other teams can benefit even more than the team that pulls the lever. The opening was chosen to demonstrate this effect.

**Experimental rules.** Pull anytime allows free editing. Pause at levers offers a choice at the end of a turn that crossed a lever. Every change persists until another pull. Pawns already on a reversible path keep their spaces and follow its new direction on the next move. Scrubbing keeps the switch history. Editing an earlier turn discards later pulls.

The preview appears when any player comes within six directed steps of the active star. It stays visible until the claim. Three, nine and always visible are comparison options. Before reveal, one pawn per team pursues the star and the other explores less travelled paths. After reveal, the pair divides the targets by combined travel distance. Early arrivals continue moving. The board simulation assumes free stars and at most one claim per turn.

**Route checks.** Every space remains reachable in all four configurations. With the west bridge reversed the longest stretch between forks grows from 10 to 13 steps. The centre switch can introduce a second choice only two steps after the first. Check both extremes before settling on the connections.

## Round 6 · Rotating junction

[Try the junction](round-6/board.html) · [Opening decision](round-6/decision.png)

**Agreed rules.** Pause the moment a pawn reaches a lever, even on the last step. Show the changed connections and the shortest distances to the current star for both teammates. After confirmation, spend the rest of the same roll on the updated board. The paths stay that way until the next pull. Players already on a changed path keep their positions and follow the new route when moving.

**In the greybox.** The deciding phone shows both, as a comparison of leaving and pulling the lever. The distances describe the board at that moment, and neither answer is recommended.

**Experiment.** The 80-space version replaces the centre shortcut with two tracks. Their four ends are spaces and each track costs one step. There is no stopping space inside the junction. The west bridge still reverses for comparison. Lever 1 is on the approach to the junction and lever 2 is on the southwest detour.

| Approach | Initial exit | Exit after a quarter turn |
| --- | --- | --- |
| West | E, south | G, north |
| East | G, north | E, south |

**First roll.** Use Next lever to stop 1a at step four of six. The current star is 23 steps away for 1a and 27 for 1b. Pulling cuts those distances to 8 and 12. Leave it ends the roll at E, while Pull and rotate ends it at G. Try other choice restores that same decision. The first match intentionally illustrates a large swing.

**Pacing.** In 500 matches each with no pulls, 50% random pulls and every lever pulled, players encountered the centre lever 17.0, 17.6 and 17.5 times per 20-round match respectively. The west lever averaged 9.5, 9.7 and 9.9 encounters. The combined sample included 28,536 encounters with movement left and 11,998 on the last step. All four board states allow travel between every pair of spaces. A reversed west bridge can still produce a stretch of 12 steps between forks.

## Round 7 · Moving platform

[Compare both layouts](round-7/board.html) · [Before](round-7/lever.png) · [Preview](round-7/preview.png)

**Agreed rules.** Combine a rotating centre with a reversible bridge. Favour opportunities to help a teammate at a distance while keeping some nearby controls. Each lever can be activated once per round across all teams. Passing up the choice leaves that lever available. At the next round, the levers unlock and the paths retain their positions.

**Layout test.** Lever 1 on the southwest detour operates the centre remotely. Lever 2 is on the approach to the western bridge. Both layouts use these same lever locations and dice. The 80-space junction has stationary entrances. The 84-space platform carries all pawns on six spaces inside the dashed circle, including opponents. It alternates a clockwise quarter turn with a return turn. Riding costs no steps. Stars are off the platform for this test.

**Compare the opening.** Press Next lever and switch layouts at the decision. Player 1a is at the western entrance. Player 1b has rolled six, reached lever 1 on step four and has two steps left. In the larger layout, previewing the pull carries 1a to the north rim. In the smaller layout 1a stays on the western entrance and gains a shorter route. Either way, 1b still walks two spaces.

| Layout | 1a before | 1a after | 1b before | 1b after |
| --- | ---: | ---: | ---: | ---: |
| Small junction | 22 | 7 | 29 | 22 |
| Moving platform | 26 | 7 | 31 | 24 |

Distances count forward steps to the active star at the moment of the decision. The example shows how a large change in distance can come from swapping exits alone. Look for moments where the ride changes who gets to a star first.

**Checks.** All spaces remain mutually reachable in all four configurations on both boards. Across 500 full matches per layout with a 50% chance of taking each available pull, 1,185 of 1,834 platform activations carried at least one pawn. This counts riders on any team. The model uses free stars and simulated choices, so these results describe opportunities, not fairness.

## Round 8 · Clockwise platform and moving stars

[Open the simulator](round-8/board.html) · [First lever](round-8/decision.png) · [Preview the pull](round-8/preview.png)

**Agreed direction.** Keep one six-space platform and the reversible west bridge on the 84-space board. Each pull turns the platform 90° clockwise. The platform carries pawns and star locations, including the next location while it is still hidden. The two track connections repeat after two pulls. Pawns and star locations return to their starting positions after four pulls if no one walks between turns.

**First decision.** In Match 1 select Next lever. Player 1b reaches lever 1 with two steps left. Player 1a rides from west to north as the active star moves from east to south. Pulling shortens 1a’s remaining route from 17 to 14 steps and lengthens 1b’s from 22 to 24. Inspect rotation lets you try four pulls without spending an activation or changing the match.

**Provisional rules.** The test uses eight fixed star locations and two moving ones, one on the rim and one on an interior bend. The two opening targets are deliberately on the platform. The first preview still requires a player within six steps by default. Stars are claimed only by walking onto the active space. A pawn standing on a preview when it becomes active must leave and return under the current test rules.

**Movement checks.** In 1,000 ten-player matches of 20 rounds with a 50% chance of pulling each available lever, 377 of 3,481 platform pulls moved the active star. The opening is a demonstration. The observed rate also depends on target placement and how players choose routes. All four orientations work with either bridge direction.

## Round 9 · First space distribution

[Inspect the board and play a match](round-9/board.html) · [View the distribution](round-9/distribution.png)

**Agreed direction.** Every space has a landing effect. Keep ordinary coin spaces common, give each region an identity and allow occasional substantial setbacks. Players encounter shops between spaces and reach the casino on a dedicated detour. All nine suggested types are under consideration.

**First proposal.** The west offers reliable rewards, the north offers risk and a casino, four of five item spaces are in the east, and events cluster around the central platform. One southern item rewards the longer route home. The two event spaces on the platform move with it. Forks, start and levers pay like blue spaces. Stars can temporarily cover a landing effect.

| Landing effect | Spaces | Average landings per match |
| --- | ---: | ---: |
| Blue | 52 | 136.4 |
| Red | 10 | 16.3 |
| Lucky | 5 | 10.9 |
| Unlucky | 3 | 5.3 |
| Item | 5 | 10.5 |
| Event | 5 | 14.3 |
| Duel | 2 | 3.5 |
| Chance | 2 | 2.9 |

**Destinations.** Two shops average 17.7 visits combined. At fork J, players can spend one extra step on a detour past the casino and a Lucky space. The casino averages 2.4 visits when players take the detour half the time, and 4.8 when they always take it. The bypass adds a fork without adding a landing space.

**Simulation.** The distribution panel shows means over 1,000 matches for each of three detour settings. Ten pawns each take 20 turns on a six-sided die. The star preview distance is six. Each available lever has a 50% chance of being pulled. The simulator starts teams with six coins and pays +3 or takes up to 3 for basic spaces. Other effects and visits are counted. Star claims remain free. This tests encounter frequency, not the economy or the severity of outcomes.

## Round 10 · Basic spaces and rising star prices

[Try the economy simulator](round-10/board.html) · [View the board and numbers](round-10/economy.png)

### Decisions and experiments

Keep the current density, regional specialisation and roughly one special landing in four. Use three shops. Make the casino easier to reach while keeping the detour optional. Reconsider all prototype coin amounts and the order of payment. The price should increase on each purchase, even if the buyer is the same team. The host will be able to choose a shorter or longer match. These decisions are recorded for future game development. All functionality described below lives in this simulator.

The revised board keeps 84 spaces. The third shop is on the southern return near start. One Event moves from the platform to the northeast approach, leaving a single Event on the six rotating spaces. The northern casino now branches off the shared path at J, before C. A second casino can be tested at K on the southern return. Both detours cost one extra step. At 50% detour acceptance, 4.93 of five teams reach the fork on average with one casino and 4.99 with two. Visits increase from 7.01 to 9.37 per 20-round match. The second casino mainly gives repeat opportunities.

### Trial economy

Each team starts with 15 coins. Blue adds 3 and Red takes up to 3 on landing. The first star costs 15 coins. Each purchase adds 2 to the next price, so ten purchases bring the next price to 35. The initial model checks the wallet on contact, before landing effects. Switching to space first applies the landing effect before a purchase only when a player finishes the roll on the active star. This raised the share of affordable visits from 75.8% to 76.7% over 20 rounds. One player can buy at most once per turn. Missing a purchase leaves the price and star in place.

Lucky and Unlucky record landings by default. The optional trial draws 4, 6 or 8 with equal probability and credits or debits the shared wallet. A loss is limited to the team's balance. This raised the average number of purchases from 9.81 to 10.06, with all other settings unchanged.

### Results

Each row uses 500 matches with the same seeds, five pairs, a six-sided die, six-step preview and a 50% chance of pulling an available lever. Teammates split between the current star and exploration or the revealed destination. They always buy when able and do not plan around their balances. The replay lets the viewer choose lever pulls separately. Minigame rewards, shop spending, wagers and other special payouts are excluded. A visit counts when a player reaches the active star and is eligible for a purchase check.

| Rounds | Increase | Purchases per match | Teams ending without a star | Affordable visits in final quarter |
| ---: | ---: | ---: | ---: | ---: |
| 10 | +2 | 4.41 | 34.2% | 79% |
| 15 | +2 | 7.23 | 14.5% | 74% |
| 20 | +1 | 10.73 | 7.6% | 83% |
| 20 | +2 | 9.81 | 6.4% | 66% |
| 20 | +3 | 9.09 | 5.9% | 54% |
| 30 | +2 | 14.55 | 0.9% | 53% |
| 30 | +1 | 16.56 | 1.8% | 76% |
| 40 | +2 | 18.53 | 0.1% | 44% |
| 40 | +1 | 21.89 | 0.3% | 69% |

At 20 rounds with a +2 increase, the median first purchase is in round 3. The share of visits a team can afford falls from 87% to 81%, 76% and 66% across successive five-round periods. With the same prices, changing Blue and Red to ±2 or ±4 gives final-period affordability of 46% or 80% respectively. Test +1 for longer games. Smaller groups and solo teams need separate tests before adopting any of these numbers.

The length selector covers eight examples from 5 to 40 rounds. These are simulator choices, not limits on the future settings. The timing calculator uses measured seconds per player turn and per minigame including transitions. It excludes setup and the finale. Timings are blank until supplied. Record real playtest times before choosing a default.

## Round 11 · Can one casino serve the whole board?

[Compare routes and replay a match](round-11/board.html) · [See the proposed shortcut](round-11/shortcut.png)

### Decisions from Q52–57

Keep the race as the main objective. Spending at a shop or taking a risk can cost a team a star. Start each team with exactly the first price. Keep Blue and Red symmetrical, with a zero balance floor in the trial. On an exact landing, pay the landing effect first. If a team has 18 and lands on a Blue space with a 20-coin star, it can spend 20 of its 21 coins. Passing through with 18 means missing the purchase.

Adjust the increase automatically for match length and let the host override it. The example settings use 15 starting coins, a 15-coin first star, ±3 on basic spaces and +2 per purchase through 20 rounds or +1 above 20. The numbers and threshold are provisional. These choices are in the simulator only.

Use one northern casino. Evaluate how often teams can reach it, particularly while saving for the active star. Gambling should give players a genuine chance of funding a purchase and carry a meaningful downside.

### One optional connection

In a fixed orientation it takes 12 or 19 steps from start to the casino. After taking the detour, the shortest return is 14 or 26 steps. An optional fork K connects an eastern Event to G, giving a 10-step return in every orientation. Taking the detour at J still costs one extra step. The new path can also be used by players going elsewhere. The current layout is still selected on opening.

### Simulated access

Use the two route buttons to switch layouts, and the casino strategy selector to choose how all teams move. Each row uses 500 matches with the same seeds, five pairs, 20 rounds, six-sided dice, a six-step preview, 50% lever pulls, automatic purchases and no other income or spending. Under the default strategy, teams take the detour whenever they pass. If the team starts its pair of turns short, the closer teammate heads for the casino while the other races for the star. The returning share counts teams visiting at least twice, with either pawn.

| Strategy | Current visits per team | With K | Current returning share | With K |
| --- | ---: | ---: | ---: | ---: |
| Take half of detours | 1.41 | 1.52 | 42.7% | 46.9% |
| Visit whenever passing | 2.78 | 3.03 | 90.5% | 91.6% |
| Send nearest if short | 3.03 | 3.74 | 92.0% | 94.9% |
| Send one every round | 4.57 | 7.78 | 100% | 100% |

Under the default strategy, 393 of 1,271 unaffordable visits on the current board followed a chance to bet while short of that same star (30.9%). With K, 472 of 1,182 did (39.9%). A chance means a teammate passed the casino after that star appeared with a positive balance below the price. The median shortfall in both layouts was eight coins. A route devoted to the casino increases the risk of repetitive play. It should be tested against an ordinary star race when wagers have actual effects.

For one even-money win, the most a team could gain is the lesser of the stake limit and its balance at the casino. A five-coin limit could cover 149 of the current board's misses or 171 with K. A ten-coin limit could cover 250 or 303 respectively. These are upper bounds on the recorded paths. No bets were settled, losses incurred or alternative play after a win simulated. The test excludes solo teams, minigame income and shop spending.

## Round 12 · Three bets per visit

[Try the simulator](round-12/board.html) · [Jump to the team replay](round-12/board.html#team-play) · [View turn 181](round-12/team-play.png)

### Decisions from Q58–64

Keep the east shortcut from K to G. Offer preset coin stakes and an all-in option. Allow occasional star wagers. The active player controls the shared funds without a teammate veto. Encourage conversation at the table. Start with up to three voluntary bets per visit and revisit the limit after measuring play time.

Randomly offer games with different risks and a mix of skill and chance. Blackjack and roulette are candidates alongside original games. Aim for odds between fair and a small house advantage. Specific games, stakes, probabilities and star offer rules are still under discussion.

### Trial assumptions

The simulator samples one payout model per visit. Each has a one-third chance. A Blackjack win earns one stake, with 10% of bets tied. A roulette win earns two stakes. A Vault win earns three. A loss costs the stake and a tie consumes one bet. These are trial distributions with no actual cards, wheel or skill inputs. The house edge sets expected loss per coin staked. For profit multiple m and tie probability t, win probability is (1 − t − edge) / (m + 1).

Try a visit opens an independent 17-coin scenario with a 25-coin target. The active player can bet 5, 10, 15 or the entire balance and walk away at any time. In the match simulations, the selected stake is the maximum preset. If the team cannot cover it, take the highest lower preset available, stopping below 5. Only the explicit all-in strategy stakes balances below 5. A star offer replaces the whole visit if accepted. One star is won or lost with equal odds, with no change to the active star or price.

### What happened

Use 500 matched seeds per strategy, five pairs, 20 rounds, the eastern shortcut, a six-sided die and a six-step preview. The nearer teammate heads towards the casino when short. Teams take the detour if passing. Starting balance and first star are 15, the price rises by 2, and basic spaces pay ±3. Default coin stakes are up to 10, with a 2% house edge. Teams decline star offers in this comparison. Lucky and Unlucky, shops and minigames make no coin changes. All numbers below are averages across the whole match. The clock assumes eight seconds per bet, with no extra decision time.

| Betting choice | Bets | Visits moving from short to affordable | Visits moving from affordable to short | Wallet emptied | Stars purchased | Bet time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pass | 0 | 0 | 0 | 0 | 9.74 | 0 |
| One if short | 7.3 | 1.80 | 0 | 0.26 | 9.74 | 58 s |
| Up to three while short | 12.0 | 2.29 | 0 | 0.72 | 9.83 | 96 s |
| Keep trying for three | 51.5 | 2.12 | 2.71 | 1.40 | 8.95 | 412 s |

An affordable balance at departure does not guarantee reaching the star. In the default strategy, 175 of 500 matches had a star purchase that relied on casino winnings. In 161 matches, losses left a team short at a star it could otherwise have bought. These sets overlap. The check follows the same route and prices and compares balances with and without coin bets since that team's last purchase. It does not predict how alternative decisions would change the match.

In match 184, round 19, Team 1 had 33 coins and needed 39. Player 1a lost 10 twice then won 30. Player 1b bought the star from a balance of 43 and lost 3 on Red, leaving 1. The replay link uses the sampled lever decisions.

A 10% offer rate on visits where the team holds a star produced 1.26 offers per match, with 134 matches having none, 184 having one and 182 having at least two. At 5%, 267 matches had none. At 20%, 356 had at least two. This measures opportunity under the default coin behaviour, with all star offers declined.

## Round 13 · Hidden casino games and star comebacks

[Try the simulator](round-13/board.html) · [Practice the 5–3 comeback](round-13/board.html#comeback) · [See both choices](round-13/comeback.png)

### Decisions from Q65–71

The game at J stays hidden until the player commits to the one-step detour. Draw a fresh game on entry. Keep it for up to three coin bets. A new visit may draw the same game. Start with Blackjack, Roulette, Higher or Lower, The Vault and The Pendulum. Revisit their design and add more games later.

Offer increasing coin stakes, a small bet for a player who dislikes the draw, and all-in. A team with zero coins cannot gamble. Keep a casino loan as a possible future idea only.

At an eligible visit, offer a star wager with 10% probability. The player can decline and play for coins normally. If they accept, they stake one star on a single attempt. Winning adds one star at roughly even odds or two at worse odds, chosen by the player. Losing either costs one star. The intention is to leave a trailing team a shot at a late comeback.

### Trial rules

The Practice visit begins at J. Bypassing saves one step and hides the game. The simulator allows leaving after the reveal without betting. A team with coins and at least one star is eligible for a star offer. Every eligible team receives the same chance, including the leader. The default simulated strategy accepts only when at least two stars behind during the last quarter of the match. In that situation it chooses +2. These are simulated player decisions. The other player in a pair never needs to approve.

The default odds are 1/2 for +1 and 1/3 for +2. Both have zero expected change in stars. At 30% for +2 the expected change is −0.10 stars and at 25% it is −0.25. Casino wins leave the active star and purchase price unchanged. The example at round 18 guarantees an offer to a player whose team has 3 stars and 17 coins. The leader has 5 stars and 13 coins. A two-star win ties the star count and gives the first team the lead on coins under the existing ranking rule. No final result is guaranteed while turns remain.

Each game has a 20% chance of appearing. These are simple payout models to study the balance. No actual skill or card play is modelled. For a 2% coin house edge, Blackjack wins 44% with 10% ties, Higher or Lower wins 49%, Roulette and The Pendulum win about 32.7%, and The Vault wins 19.6%. Net win multiples are 1, 1, 2, 2 and 4 respectively. These are proposed test distributions, independent of the star odds.

### Matched tests

500 matches per option. Five pairs play 20 rounds with the eastern shortcut, six-sided dice, a six-step preview and 50% random lever pulls. Teams begin at 15 coins, the first star costs 15 and each purchase adds 2. Basic spaces apply ±3. Teams send the closer player when short, skip the casino when broke, prefer the medium bet and stop when funded or after three bets. Simulated players will use a smaller preset when necessary. Only the explicit all-in strategy risks a balance smaller than the minimum. Lucky and Unlucky, shop spending and minigame rewards are excluded.

| Star price | Small stays at 5 | All three rise |
| --- | --- | --- |
| Below 25 | 5 / 10 / 15 | 5 / 10 / 15 |
| 25–34 | 5 / 15 / 25 | 10 / 15 / 25 |
| 35–44 | 5 / 20 / 35 | 15 / 20 / 35 |
| 45–54 | 5 / 25 / 45 | 20 / 25 / 45 |

The medium and large options rise by 5 and 10 at each subsequent 10-coin threshold. On visits while short, 9.0% of balances were at or below the smallest stake with a constant 5-coin option, compared with 25.7% when all three rose. In the first model teams placed 12.08 bets and bought 9.80 stars per match on average. In the second they placed 7.62 bets and bought 9.77 stars.

Under the default strategy there were 1.234 star offers per match. In 57 of 500 matches, a team at least two stars behind received an offer in rounds 16–20. Across 63 such offers, 20 bets won two stars and 43 lost one. These are wager outcomes and do not establish how often a team won a match. The effect depends on routing, other sources of income and group size.

## Round 14 · Lucky and Unlucky spaces

[Compare the three trials](round-14/board.html) · [Replay the teammate boost](round-14/board.html#boost) · [Try the vaults](round-14/board.html#vaults) · [See all eight spaces](round-14/luck.png)

### Decisions from Q72–77

Entering the casino commits the player to at least one bet. Below the minimum the player stakes the remaining balance. Teams with zero coins bypass. The minimum grows more slowly than the larger stakes, from 5 to 15 when the star price reaches 45–54. Announce the minimum at J before revealing the game. Declining a star offer still requires the first coin bet.

| Star price | Small | Medium | Large |
| --- | ---: | ---: | ---: |
| Below 25 | 5 | 10 | 15 |
| 25–34 | 8 | 15 | 25 |
| 35–44 | 12 | 20 | 35 |
| 45–54 | 15 | 25 | 45 |

The intermediate amounts are provisional. The simulator continues the same increase for higher prices. All-in remains available.

A star wager replaces the coin session. Choose one vault among two for +1 or among three for +2. One holds the prize. A miss costs one star. Winning changes neither the star price nor the active location. The dedicated star vault choice is separate from The Vault coin game.

### Extra vault experiments

Practice mode offers two optional variants. Four vaults yield +3 one quarter of the time and −1 otherwise. Double or nothing lets a player bank a +1 win or risk only the newly won star on a fresh two-vault pick. If always pressing, the net results from entry are −1 half the time, 0 a quarter of the time and +2 a quarter of the time. Each has zero expected change. The second option preserves a decision after a win. Neither variant enters the match simulations.

### Landing trials

The eight spaces are five Lucky and three Unlucky. No effects apply on passing. Select a row in the simulator to change the replay. The two active trials draw three equally likely outcomes per type.

| Trial | Lucky | Unlucky |
| --- | --- | --- |
| Coins | Gain 4, 6 or 8 coins | Lose 4, 6 or 8 coins |
| Coins + movement | Gain 4 or 8 coins, or give the partner +2 next roll | Lose 4 or 8 coins, or take −2 on the landing player's next roll |

The minimum move is one. A roll effect becomes a six-coin gain or loss if the recipient has no turn left or already has a pending effect. Losses stop at zero. Solo team behaviour remains open. In match 6, turn 43, player 2a lands on Lucky and gives 2b two more steps. On turn 44, 2b rolls three and reaches the star on step four of five.

### Results

500 matched seeds per row. Ten players, 20 rounds, shared balances, six-sided dice, a six-step preview and 50% lever pulls. Start with 15 coins and a 15-coin star, add 2 per purchase and apply ±3 on basic spaces. Teams send the closer pawn if short and take the detour with coins. If funded on entry, they make the minimum bet. Otherwise they prefer medium and stop when funded or after three bets. Star vaults are offered on 10% of eligible visits. Simulated players choose +2 only in the final quarter when trailing by at least two. The five coin games use simplified payout models with a 2% house edge. No shop spending or minigame income is included.

| Trial | Lucky / match | Unlucky / match | Net luck coins / match | Rolls modified / match | Stars purchased / match |
| --- | ---: | ---: | ---: | ---: | ---: |
| Count only | 13.15 | 6.48 | 0 | 0 | 9.64 |
| Coins | 12.95 | 6.31 | +42.53 | 0 | 9.95 |
| Coins + movement | 13.02 | 6.30 | +27.69 | 6.17 | 9.95 |

In the mixed trial, the top two teams finished level on stars in 213 matches and one apart in 210 more. Coins break ties. These margins help judge the size of a three-star prize. The sample does not estimate the change in win rate if such a prize is added.

The casino detour accounted for 2,717 of 6,512 Lucky landings (41.7%). A pawn finishing its roll there resolves the bet before the landing. The team finished the casino with zero coins on 222 of these visits and got coins back immediately on 152. The eastern shortcut after C accounted for 1,718 of 3,148 Unlucky landings (54.6%). Placement matters more than the count of spaces alone.

For teams arriving short of the star price, the share with a balance at or below the minimum was 8.5% for a fixed minimum of 5, 19.4% for the proposed progression and 27.3% for increases of 5 each tier. All three comparisons used the same mixed effects and mandatory first wager.

## Round 15 · Wheels, vaults and potential new spaces

[Open the board](round-15/board.html) · [Spin a wheel](round-15/board.html#wheel) · [Try the vaults](round-15/board.html#vaults) · [Preview four space types](round-15/board.html#spaces)

### Agreed in Q78–84

Offer double or nothing once after either a star win or a star loss. A team may lose two stars in total. Open a randomly chosen unselected vault. If it is empty, let the player stay or switch. Lucky and Unlucky use visible wheels, mostly modest outcomes, occasional effects on rivals and a 5% jackpot tier. The space just after the casino is Blue. Keep five Lucky spaces by moving one elsewhere.

### Vault trial

The three-vault reveal is blind. It can expose the prize and end the first attempt in a loss. An empty reveal leaves two equally likely vaults. This preserves a one-in-three chance before the reveal. With only two doors, opening one leaves no alternative, so the two-vault game resolves directly.

The trial offers a fresh 50/50 pick after either outcome if the team has enough stars. It doubles the actual gain or loss, or returns the team to its original score. First losing one means the final change could be −2 or 0. Winning one means +2 or 0. Winning two means +4 or 0. The +4 ceiling is a trial assumption to review. Losing the last star leaves no stake for a second bet. No further attempts. Price and active location remain unchanged throughout.

### Wheels and placement

The trial moves Lucky to the approach to the eastern shop. A landing at the casino exit now gives the ordinary Blue reward even after losing every coin. These weights test the accepted outcome pool. The exact probabilities inside each tier are provisional.

| Share | Lucky | Unlucky |
| ---: | --- | --- |
| 38% | Gain 5 coins | Lose 5 coins |
| 12% | Gain 10 coins | Lose 10 coins |
| 10% | Next roll +2 | Next roll −2 |
| 12% | Gain an item | Lose an item if held |
| 10% | Partner's next roll +3 | Partner's next roll −2 |
| 8% | Shop discount | Shop surcharge |
| 3% | Free roll | Next roll capped at 3 |
| 2% | Take up to 3 coins per rival | Give each rival the same amount up to 3 coins |
| 5% | Gain 20 coins | Lose half the balance, rounded down |

Item effects track a shared count. The shop consumes a pending price modifier on the next visit. There are no item powers or shop prices yet. A free roll is immediate and can trigger another landing. A further free roll becomes five coins. A roll change that cannot apply due to a prior modifier or game end becomes a five-coin gain or loss. Rival transfers conserve the total coin supply.

### New space preview

The user wants a major antagonist encounter, a smaller troublemaker encounter, duels and a solo minigame for coins or items. Boss and Trickster are working names for original roles. Two Duel spaces already exist. This optional preview trades three special spaces for new roles to preserve the size and density of the board. Their effects and minigames remain open.

| Role | Proposed location | Replaces | Mean landings |
| --- | --- | --- | ---: |
| Boss | Southern return near the approach to start | Item | 1.20 |
| Trickster | From G toward the northern shared path | Event | 4.06 |
| Duel | Existing west and east routes | Neither moved | 3.16 combined |
| Solo | Immediately east of E | Event | 1.97 |

The default board retains its five Items and five Events until these proposed placements are approved. The preview has four Items and three Events. Both have 84 spaces. A frequent minor disruption should resolve quickly. The Boss opportunity should feel different from a bad wheel result. A Solo visit could offer a brief choice of rewards. Decide these interactions before implementing any.

### Simulation and verification

Under the Round 14 ten-player, 20-round assumptions with mandatory first bets, two-vault follow-ups whenever eligible, and the new wheels, 500 matches averaged 10.34 Lucky and 6.42 Unlucky landings, 0.87 combined top-tier outcomes and 0.35 rival transfers. The first star costs 15 and the global increment is 2. Teams normally chase stars, send their nearest player to the casino when short and take a two-star offer only in the last quarter while at least two behind. These figures exclude minigame income and shop spending. Preview results estimate frequency only.

## Round 16 · Special encounters

[Compare both layouts](round-16/board.html) · [Draw a Duel](round-16/board.html#duel) · [Solo](round-16/board.html#solo) · [Boss](round-16/board.html#boss) · [Trickster](round-16/board.html#trick) · [Vaults](round-16/board.html#vaults)

### Agreed in Q85–92

The optional final vault pick risks exactly one star. A team needs a remaining star to accept. The final net result after an initial loss is −2 or 0. After winning one it is 0 or +2. After winning two it is +1 or +3. The Round 15 four-star ceiling is retired.

Adopt the three Round 15 swaps and retain both Duel locations. Try a second Solo space. Each encounter triggers on landing. Both layouts have 84 spaces, four Items and three Events.

* Boss usually causes trouble. The pool includes redistributing coins, taking a star, taxing every team half its coins, a survival minigame, shuffling pawns, doubling the star price temporarily and putting a bounty on the leader. A lucky escape gives the landing team a star about 5% of the time.
* Trickster causes smaller disruptions to movement, coins or items. Trial cards include swapping positions, trading items, reversing movement, a mystery purchase, pickpocketing, triggering a lever and moving the active star. Review the two board changes for severity.
* Duel cycles randomly between individual and team play. The initiating player picks from a random shortlist.
* Solo assigns a random challenge with a prize for winning. The player does not select a prize category.

### Trial assumptions

The second Solo space replaces Blue on the northwest path before H (p63). The other is east of E (p50). The simulator shuffles one of each Duel format in pairs. It draws two distinct rival teams, with one random representative per team for an individual Duel. Solo offers 10 coins (50%), one item (40%) or +3 steps next turn (10%). Boss disruptions share the remaining 95% equally. Each Trickster card is equally likely. These are trial details.

[Board screenshot](round-16/board.png) · [Duel example](round-16/duel.png)

### Frequency and time

500 matches per layout using matching seeds, ten players, five pairs and 20 rounds. Round 15 economy settings remain adjustable. An independent random stream supplies the encounter draws. Replacing Blue removes its coin reward, so later purchases and movement can differ. Counts cover all players combined.

| Solo spaces | Solo landings | Teams playing Solo | Matches with Solo | Duels | Boss | Trickster | Rounds with multiple Solo or Duel challenges | Estimated time for all four types |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.97 | 1.70 | 82.2% | 3.16 | 1.20 | 4.06 | 0.69 | 2m 47s |
| 2 | 3.84 | 2.79 | 98.4% | 3.16 | 1.21 | 4.06 | 1.10 | 3m 24s |

The northwest and eastern spaces averaged 1.84 and 2.00 landings respectively. At 20 seconds per Solo, 30 per Duel, 10 per Boss and 5 per Trickster, the difference is about 37 seconds per match. All durations are editable estimates. Include any survival minigame in the Boss average.

With two Solo spaces, 400 of 500 matches had at least two Duels, so both formats appeared in 80% of matches. Of 1,578 Duel landings, 1,196 (75.8%) had at least 10 coins in all three wallets after the landing and any star purchase. In 1,425 (90.3%) the initiator and at least one rival could cover 10. A rigid 10-coin minimum could constrain opponent choice. These are wallet checks only. No stake is settled.

The four new encounters preview draws and opponent selection. Their outcomes do not yet change balances, items or positions. Estimates exclude end-of-round minigame income and shop spending. The simulator still models ten players only. Browser checks covered layout selection, encounters, adjustable timing, wheels, vaults, replay and rotation. Simulated checks across 150,000 turns covered opponent eligibility, Duel format pairs, star changes, coin balances and replay agreement.

## Round 17 · Duel stakes, spectator bets and late star offers

[Board](round-17/board.html) · [Duel](round-17/board.html#duel) · [Solo](round-17/board.html#solo) · [Final three rounds](round-17/board.html#casino)

### Agreed in Q93–101

* Make casino star offers modestly more common in the last three rounds of any match. Keep earlier rounds at 10%. The increase affects the invitation, leaving the vault probabilities unchanged.
* Duels are compulsory. The initiator picks from three randomly drawn rivals, favouring teams ahead, or spins for a random selection. Switch a team Duel to 1v1 if a solo team is involved. Aim for short dedicated challenges mixing skill, strategy and luck.
* The initiator chooses from random stakes. Coin stakes scale with the current star price and more valuable types enter over time. A raise is under consideration.
* Solo rewards start at 50% coins, 40% items and 10% movement. Occasionally offer an optional harder version with higher rewards and a penalty for failure.
* Allow spectator coin bets, particularly during Duels.

### Endgame offer trial

The same 5,000 match seeds per setting, 10 players in pairs, 20 rounds, two Solo spaces, 15 starting coins, star price 15 rising by 2. The default casino strategy accepts only when trailing by at least two stars in the last quarter. Teams must have a star and a positive wallet. Each match averaged about 3.06 eligible visits in the last three rounds. The table counts only those rounds. The interactive controls run 500 matches per setting so the figures vary slightly.

| Chance per eligible visit | Matches with at least one late offer | Late offers per match | Late offers accepted per match |
| ---: | ---: | ---: | ---: |
| 10% | 26.0% | 0.304 | 0.097 |
| 12% | 30.1% | 0.361 | 0.116 |
| 15% | 36.1% | 0.450 | 0.144 |
| 20% | 45.7% | 0.608 | 0.192 |

Try 15% first. This produces a late offer in about one additional match out of ten. The probability of an actual wager also depends on player decisions. The forced practice vault scenario remains available.

### Provisional rules in the interactive examples

Draw up to three different rival teams without replacement. Give teams ahead on stars or the coin tiebreak twice the weight of other teams. For 1v1 draw one representative per rival team. Spin uniformly from the displayed choices once. Choose the rival before revealing the stakes. The nine-player example makes Team 5 a solo team.

Coin options start around one quarter of star price, with a compulsory cap of half the price. Either team's balance can lower those amounts. The challenger can propose one increase of about a quarter of star price up to 75% total. The rival can accept or retain the initial amount. A five-coin bank prize keeps a Duel possible if either team has no coins. An item can appear after the first third (65% if both teams have one), a star in the last third (25% if both have one). No raises on items or stars.

The standard Solo challenge pays 10 coins, one item or three steps on the next roll. In the last round a movement prize becomes coins. A team with at least five coins gets a harder offer on 20% of draws. Accept to double the prize and risk five coins for losing. The standard version has no penalty.

The examples allow one optional three-coin bet per uninvolved team. Both competing teams sit out spectator betting even during 1v1. A correct prediction earns three coins from the bank. A wrong one costs three. The preview lets the designer test either outcome.

### Checks and limits

Across 2,000 simulated matches with a 15% closing rate, 16,802 of 19,269 possible rival pairings (87.2%) allowed a raise on at least one coin option. A star was an option for 1,381 pairings (7.2%). Players see the stakes for their selected rival only. The harder Solo appeared on 1,491 of 7,653 landings. These counts describe availability, not acceptance.

The match simulator applies casino results. It previews Duel, Solo, Boss and Trickster decisions without applying outcomes or spectator bets to the economy. Full matches still use five pairs. Standard minigame income and shop spending remain excluded. Checks covered the three-round boundary on six match lengths, 150,000 replay turns, legal stakes, unique opponents, and solo-team fallback. Browser tests covered both layouts, spinning, raises, spectators, harder Solo, adjustable odds, vaults and replay on desktop, plus the Duel panel at phone width.

[Raise example](round-17/raise.png) · [Spectator examples](round-17/duel.png) · [Closing odds](round-17/casino.png)

## Round 18 · Debt and spectator betting

[Board](round-18/board.html) · [Compare debt rules](round-18/board.html#debt) · [Start broke](round-18/board.html#comeback) · [Duel](round-18/board.html#duel) · [Solo](round-18/board.html#solo) · [Casino](round-18/board.html#casino)

### Agreed in Q102–112

* Eligible casino visits offer a star gamble 10% of the time, rising to 12%, 15% and 18% in the last three rounds. Winning probabilities stay the same.
* Either side may propose a coin raise up to the current star price. The other side may keep the original stake. Use the progression from coins to items to stars, with occasional unusual stakes. A broke team landing on Duel still plays and can win coins or incur debt.
* Each uninvolved team gets one shared, optional bet. Either teammate can place it. Spending stops at the team balance. Scale available amounts with star price. Use dynamic payouts with occasional special bets. Include all Solo challenges. The countdown runs alongside instructions and warns before lock.
* Keep the harder Solo trial at 20% for teams with five coins. Standard wins give 10 coins, one item or +3 movement. Hard wins double the prize. Hard losses cost five coins.

### Provisional debt rules

The trial skips rival teams below five coins. There can be fewer than three options. If all are short the richest rival still plays. The trial uses a compulsory five-coin stake when either team has fewer than five coins. Both must fund any raise. The winner receives the full transfer. Income repays a negative wallet first. Red, Unlucky and rival theft cannot deepen it. Another compulsory Duel can. Negative balances count at face value in the coin tiebreak. The simulator also offers an unprotected comparison.

Credit is off by default. The credit experiments allow one hidden casino coin game for five coins per team per match. The balance must be at least −5 before betting, so losing leaves at worst −10 from that bet. No further bets or star offers on credit. The immediate version follows a Duel loss into debt, without requiring travel. The optional practice prompt is available independently of the replay settings.

### Replay comparison

Each row used the same 3,000 seeds, 20 rounds, ten players, five pairs, two Solo spaces, starting price and balance 15, +2 growth and the stepped offer schedule. Replays select a random shortlisted rival and play the first coin stake with an even chance of winning. The nearest player heads for the casino when short. Teams always take available credit in these trials. Practice choices stay separate. The interactive board uses 500 matches per setting.

| Rival protection | When credit is available | Matches seeing debt | Matches ending in debt | Credit bets | Winning bets |
| --- | --- | ---: | ---: | ---: | ---: |
| None | Never | 308 | 22 | 0 | 0 |
| Below 5 | Never | 167 | 10 | 0 | 0 |
| Below 5 | Casino, negative wallet | 167 | 11 | 24 | 13 |
| Below 5 | Casino, zero or negative | 440 | 30 | 508 | 166 |
| Below 5 | Immediately on Duel debt | 167 | 20 | 170 | 66 |

Of 174 new debt episodes with protection and no credit, 134 cleared by the team's second subsequent player turn and 164 cleared before the match ended. Of 508 casino bets on credit when zero was eligible, 482 started at exactly zero. The immediate version makes the choice much more accessible. Always accepting increased the number of matches ending in debt. The replay model excludes round-end minigame prizes, shop spending and spectator, Solo, Boss and Trickster consequences. These trials measure exposure and recovery under specific play assumptions.

### Spectator practice

Select a bettor, amount and prediction in each uninvolved team's row. The last edit before lock counts. Pass releases reserved funds. The trial scales the minimum to a tenth of the star price rounded to the nearest coin, with 1×, 2× and 3× choices capped at the wallet. The bank seeds each side with twice the minimum. Divide the total pool by the winning side's pool, cap gross payouts at 3× and round to whole coins. A separate occasional prediction for a photo finish or final-second result pays 3× gross. This pricing and the last-edit rule remain open.

The designer may prepare bets and start a 10-second countdown, which warns at three seconds, or lock immediately to test an outcome. Manual results include position swaps as an example unusual stake. Practice uses one browser to represent all phones. Full replays apply coin Duels and credit, without applying practice outcomes.

[Credit example](round-18/comeback.png) · [Countdown warning](round-18/warning.png) · [Phone width](round-18/mobileDuel.png) · [Debt settings](round-18/debt.png)

Verified 150,000 turns for wallet changes, accessible stakes, replay agreement and star rules. Checked the closing rate on six match lengths. Browser checks covered raises, timed and manual locks, hard Solo, special wagers, credit, vaults, rotation and phone width.

## Round 19 · Leaders, credit and independent spectator bets

[Board](round-19/board.html) · [Leader comparison](round-19/board.html#debt) · [Broke leader](round-19/board.html#leader) · [Casino credit](round-19/board.html#comeback) · [Spectators](round-19/board.html#duel)

### Q113–123

* Protect rival teams below five coins. The preferred exception lets the leader face all normal stakes, pending comparison with protection from coin stakes alone. A team landing on Duel still plays. First place uses stars, then coins.
* A negative wallet records debt. Income pays it down automatically. Ordinary penalties cannot create or deepen debt. Test a −10 floor.
* Offer one casino wager on credit per debt episode. The team can take it immediately after entering debt or wait until reaching the casino while still in debt. Choose risk first and reveal a random game within that profile.
* Each uninvolved player may wager independently. Both teammates spend from the shared team wallet. Use final odds at lock. Show each bettor and stake only after the countdown ends.
* Unusual stakes include position swaps, item theft, dice theft, remote lever activation and a casino ticket.

### Trial details

The leader exception applies to all teams tied for first. If every rival is protected, choose the richest rival for a non-coin Duel. Reduce a compulsory five-coin stake to fit the losing team's remaining room above −10. At the floor only non-coin wagers appear. An item, star or unusual stake still requires the applicable inventory or phase. A special stake is available as a fallback. Practice describes their results. Full replays settle coin stakes only.

At zero or above, the credit opportunity expires and the team is eligible again on its next fall into debt. At −10 there is no room to borrow. At −9 through −1, risk up to five coins while respecting the floor. The profiles pay 1× net at 50%, 2× at one third and 4× at 20%. Each has two example game labels. The credit model excludes pushes and house edge. Practice simulates deferral with an immediate jump to a hypothetical casino visit. Replays require a physical visit if the team waits.

Each spectator can edit or cancel their own reservation up to lock. Available funds equal the balance less teammates' reservations. The simulator processes edits in order and rejects spending beyond that amount. A phone selector stands in for independent devices. A real server would have to enforce this ordering, validate each bet and withhold others' bets until lock. No server changes were made.

### Leader comparison

Each configuration uses the same 5,000 match seeds, 20 rounds, ten players in pairs, starting balance and price 15, growth +2, two Solo spaces and the stepped star offer. Replays take immediate even-odds credit, use the first stake and give each side an even chance to win. Targeting picks the leader if shortlisted, otherwise spins. Counts below are matches, except the column for Duel losses.

| Rival choice | Rule below 5 for leaders | Broke leader picked at least once | Leader coin losses in those Duels | Any debt | Debt at finish |
| --- | --- | ---: | ---: | ---: | ---: |
| Spin | All stakes | 149 | 71 | 342 | 34 |
| Spin | Non-coin only | 149 | 0 | 276 | 27 |
| Target leader | All stakes | 404 | 234 | 472 | 45 |
| Target leader | Non-coin only | 404 | 0 | 280 | 34 |

The all-stakes exception increased end-of-match debt by 7 matches out of 5,000 with random choice and by 11 with targeting. Keep it as the default for playtesting. Shop purchases, minigame income, spectator payouts and non-coin effects are absent from full-match balances. This comparison measures debt exposure, not the effect on winning chances. The interactive board uses 500 seeds.

### Shop access before introducing spending

In 500 default matches, the west shop had 3,957 passes, the southern shop 4,114 and the eastern shop 4,481. All 2,500 team appearances visited a shop at least once. 1,902 (76.1%) reached all three. There were also 4,425 Item landings. A common selection plus one speciality per shop would leave basic items accessible without requiring a complete circuit.

[Leader options](round-19/leader.png) · [Private bet](round-19/bets.png) · [Reveal](round-19/reveal.png) · [Credit choice](round-19/credit.png)

Checks covered 150,000 turns, the debt floor, leader eligibility, risk payouts, replay balances, wallet reservations, timed reveal, manual lock, credit deferral and the mobile layout.

## Round 20 · Shops and personal inventories

[Browse shops](round-20/board.html#shops) · [Item space](round-20/board.html#items) · [All 18 candidates](round-20/board.html#catalogue) · [Replay](round-20/board.html)

### Q124–132

Each player owns an inventory and can transfer items to their teammate. A pair carries three items each. Try five slots for a solo player. Allow one active item per turn before or after rolling. Reactive and passive items have separate triggers and do not spend that use.

Use common items and regional specialities. Refresh stock every four rounds and introduce more powerful items later. Try remote phone browsing, with purchases on arrival. Revisit the alternative of revealing stock on arrival only. Item spaces give a choice of three random items. Start with 15–20 candidates.

### Trial assumptions

Players see the same two common options in all three shops, plus two local options. The western shop focuses on movement, eastern on interference, southern on support. Stock is fixed for each four-round batch. In a 20-round game new regional tiers open in rounds 9 and 17. Short configurations may have fewer batches. The free three-item draw uses the current third of the match and weights inexpensive items more heavily. No duplicate choices in one draw.

The separate example uses 22 shared coins and a 15-coin star. Test a visit by selecting a shop and simulating arrival. Try a purchase, transfer, die change, reactive event or free item. The catalogue also equips free samples. A full inventory offers replacement or cancellation. Either teammate can send items remotely to a free slot in this trial. Use is allowed after the roll until movement starts. Starter items, one purchase per trial turn, transfer windows, replacement rules, prices and effects are proposals. The example models item timing without moving pawns. Rival actions and the remote lever show effect previews.

### Candidate catalogue

| Stock | Item | Type | Coins | Proposed effect |
| --- | --- | --- | ---: | --- |
| Common | Stride | Active | 4 | Add 2 to this roll. |
| Common | Second Chance | Active | 5 | Replace the die result with a fresh roll. |
| Common | Shield | Reactive | 5 | Cancel an incoming item attack. |
| West | Brakes | Active | 3 | Subtract 1 from this roll, minimum 1. |
| West | Double Dice | Active | 8 | Add a second six-sided die. |
| West | Pace Setter | Active | 8 | Set the die to exactly 4. |
| West | Relay Baton | Active | 9 | Give your teammate +4 on their next turn. Solo keeps it for next turn. |
| West | Perfect Six | Active | 13 | Set the die to exactly 6. |
| East | Dead Weight | Active | 5 | Subtract 2 from a rival’s next roll, minimum 1. |
| East | Pickpocket | Active | 7 | Take up to 4 coins from a rival team. |
| East | Detour | Active | 8 | Choose a rival’s next fork for them. |
| East | Tripwire | Active | 9 | Cap a rival’s next roll at 3. |
| East | Bag Snatch | Active | 12 | Take one random item from a rival. |
| South | Rain Boots | Passive | 4 | Ignore the next Red space you land on. |
| South | Loyalty Card | Passive | 3 | Take 4 coins off your next purchase. |
| South | Safety Net | Reactive | 7 | Refund half a casino coin loss, rounded down. |
| South | Payday | Passive | 7 | Earn 6 extra coins on your next Blue space. |
| South | Remote Lever | Active | 13 | Trigger an available lever. It locks for the round. |

### Economy check

500 matched seeds, ten players and 20 rounds under the Round 19 defaults. Per match, 25.104 shop passes, 8.85 Item landings and 0.266 Item landings with a full bag. The replay chooses a free item at random and passes if full. It tracks individual inventories, including Lucky and Unlucky item changes. Full matches exclude purchases, spending on items, transfers, item usage and minigame income. The full-bag count is a baseline with no consumption or purchases.

Across 12,552 shop visits, 9,431 started with enough coins for the star. At those visits spending four coins would have put the team below the star price 5.4% of the time. Spending eight would have done so 14.4% of the time and spending twelve 26.7%. These are wallet checks at the time of passing. They do not predict subsequent missed stars.

[Shop example](round-20/shop.png) · [Phone width](round-20/mobile.png) · [Free draw](round-20/item.png) · [Catalogue](round-20/catalogue.png)

Checks covered stock consistency across eight match lengths, distinct draws, 150,000 replay turns, a purchase, teammate transfer, both active windows, reactive defence, replacement, solo capacity and phone width. The production game remains unchanged.

## Round 21 · Expanded item catalogue

[New and revised items](round-21/board.html#new) · [All 30](round-21/board.html#catalogue) · [Test powers](round-21/board.html#powers) · [Knockback](round-21/board.html#gust) · [Shops](round-21/board.html#shops)

### Q133–140

During either teammate's turn they may transfer items, including after the roll. A free slot allows immediate receipt. A full bag requires the recipient to agree to discard an item or decline. On receiving a new item with a full bag, pass, replace one, or transfer an existing item. Ordinary active use closes when walking starts. Leave room for explicitly marked exceptions.

No purchase limit per visit. A player can buy, transfer and continue buying until out of funds, capacity or stock. Prices stay fixed. Common stock is unlimited, regional stock limited. Increase access to expensive items later. Expand the catalogue and test position swaps, knockback, stealing coins or stars, moving the star, stealing an item, calling a Duel and limiting a rival's next roll.

### Trial catalogue

The 18-item draft expands to 30. Heist Contract takes Pickpocket's slot, Bag Snatch already covers item theft and Tripwire now draws equally from 1, 2 and 3. All eight adventurous proposals from Round 20 are included. Names, numbers, timing and targeting are trials.

| Shop | Earliest tier | Item | Type | Price | Candidate effect |
| --- | --- | --- | --- | ---: | --- |
| Common | Early | Stride | Active | 4 | Add 2 to this roll. |
| Common | Early | Second Chance | Active | 5 | Replace the die result with a fresh roll. |
| Common | Early | Shield | Reactive | 5 | Cancel an incoming item attack. |
| West | Early | Brakes | Active | 3 | Subtract 1 from this roll, minimum 1. |
| West | Early | Double Dice | Active | 8 | Add a second six-sided die. |
| West | Early | Reverse Gear | Active | 8 | Retrace your path for this roll. |
| West | Middle | Pace Setter | Active | 8 | Set the die to exactly 4. |
| West | Middle | Relay Baton | Active | 9 | Give your teammate +4 on their next turn. Solo keeps it for next turn. |
| West | Middle | Portal | Active | 11 | Join your teammate. A solo player can jump to a shop approach. |
| West | Late | Perfect Six | Active | 13 | Set the die to exactly 6. |
| West | Late | Loaded Dice | Active | 15 | Choose any result from 1 to 6. |
| West | Late | Switcheroo | Active | 16 | Exchange places with any other player. Neither landing triggers. |
| East | Early | Dead Weight | Active | 5 | Subtract 2 from a rival’s next roll, minimum 1. |
| East | Early | Tripwire | Active | 9 | Replace a rival’s next roll with a random 1, 2 or 3. |
| East | Early | Gust | Active | 8 | Push one rival back 2–5 steps along their own trail. |
| East | Middle | Detour | Active | 8 | Choose a rival’s next fork for them. |
| East | Middle | Bag Snatch | Active | 12 | Take one random item from a rival. |
| East | Middle | Sabotaged Lever | Active | 10 | Trap a lever. The next player to pull it loses 5 coins. |
| East | Late | Heist Contract | Active | 15 | Steal up to 8 coins or pay 15 extra coins to steal a star. |
| East | Late | Star Signal | Active | 17 | Move the active star to a different site. Keep its price and the next star. |
| East | Late | Star Challenge | Active | 18 | Choose a rival for a compulsory one-star Duel. Both teams must have a star. |
| South | Early | Rain Boots | Passive | 4 | Ignore the next Red space you land on. |
| South | Early | Loyalty Card | Passive | 3 | Take 4 coins off your next purchase. |
| South | Early | Payday | Passive | 7 | Earn 6 extra coins on your next Blue space. |
| South | Middle | Safety Net | Reactive | 7 | Refund half a casino coin loss, rounded down. |
| South | Middle | Star Compass | Active | 9 | Privately reveal where the next star will appear. |
| South | Middle | Time Capsule | Active | 5 | Deposit 5 more team coins. Collect 15 after three rounds. |
| South | Late | Remote Lever | Active | 13 | Trigger an available lever. It locks for the round. |
| South | Late | Counterfeit Coin | Reactive | 10 | Try to buy a star for half price. If caught, pay a fine and miss the star. |
| South | Late | Insurance Policy | Reactive | 14 | Prevent the theft of one star or a one-star Duel loss. |

Each four-round batch selects two common items and three regional options per shop. Regional items have two copies per shop per batch, or one for late-tier items. The shop example shares remaining stock across both players and tracks each batch separately. No wallet or stock changes occur until an overflow decision succeeds. The trial counts a shop visit as movement. During it players may still transfer, receive and buy. Remote browsing is free. Changing team size resets the example.

### Interaction examples

Using Switcheroo exchanges pawns with any other player. Portal joins the teammate. Gust retraces 2–5 spaces along a rival's trail. No landing, passing or star effects from forced movement in the trial. Reverse Gear uses a recorded trail and resolves the final space. The sample board uses fixed starting pawns and trails with the real directional graph in its starting orientation. Distance labels count shortest forward routes to the active star. The preview uses single actions only. Rival resources, game outcomes, triggered items, star costs and lever disruption are illustrative.

Star Signal relocates only the active star. The trial keeps its price and avoids the queued site. Heist Contract costs 15 in the shop plus 15 to steal a star. Star Challenge starts an individual one-star Duel. Both teams need a star. The preview lets the designer select a winner. A solo Portal goes to a shop approach, and a solo Relay Baton targets the next turn.

### Availability and movement checks

500 default matches at ten players and 20 rounds. On average 23.72 distinct items appeared across visited shop shelves and free draws in a match. Full replays display stock and choose free items but exclude shop purchases, stock depletion, transfers and activated powers. Across 500 matches, Switcheroo appeared in visited stock or draws in 183, Star Signal in 224 and Star Challenge in 245. These count exposure rather than acquisition.

At each of 100,000 turn starts, compare the moving pawn's shortest forward route with the nearest rival's. The median difference was 8 steps. A swap would have saved at least 10 steps in 44,837 cases. That is a positional comparison regardless of price, item ownership, defence or which team could buy the star.

For Gust, test every distance from 2 to 5 against the nearest rival when the last five steps were known and valid on the current board. Discard trails on platform rotation. Of 327,552 counterfactual pushes, 325,220 increased the target's star distance, 2,143 reduced it and 189 left it unchanged. The median increase was 3 steps. Going backwards can reopen a useful fork.

[Power example](round-21/gust.png) · [Transfer consent](round-21/consent.png) · [Shop](round-21/shop.png) · [Catalogue](round-21/catalogue.png) · [Phone width](round-21/mobile.png)

Checks covered 150,000 replay turns, distinct draws, restock boundaries, multiple purchases, selling out, approval and refusal with a full bag, mid-movement limits, Loaded Dice, the power examples and phone width. The production game is unchanged.

## Round 22 · Star arrivals, defence and information

[Switcheroo](round-22/board.html#powers) · [Portal](round-22/board.html#portal) · [Gust](round-22/board.html#gust) · [Defend a star](round-22/board.html#heist) · [Star Signal](round-22/board.html#signal) · [Rare draws](round-22/board.html#rare) · [Shops and TV](round-22/board.html#shops)

### Q141–149

* Switcheroo may target anyone else. Teleportation and swaps allow star purchases. Skip ordinary landing effects. Gust uses a uniform 2–6 die and retraces the rival's trail without triggering visits or purchases.
* Opponents can see inventory counts. Players can remember purchases and brief announcements of powerful items. Current holdings stay private to the team.
* A star theft gives the target a difficult defensive challenge. Star Challenge can call any rival team that has a star, provided both teams can stake one.
* Star Signal moves the active star far from its old location. Retain the existing price and next site.
* Defensive items have specific coverage and a timed decision. Rare items can appear on Item spaces in the final third, with higher weights for trailing teams.

### Examples and assumptions

The arrival preview offers the purchase to either pawn that arrives on the star, including the player displaced out of turn. The preview charges the arriving team and increments the price once. Stationary riders on a rotating platform still need to leave and return. The question of a second purchase during the subsequent walk remains open.

Star Signal chooses a site at least 12 forward steps from the old site in both directions and excludes the queued site. Across all 4 platform rotations, 2 bridge directions, 10 active sites and 9 different queued sites, 1–7 legal destinations remained. This protects separation between sites. It does not guarantee a site far from every pawn.

The Heist Contract example spends 15 coins before defence. The defender must stop the marker three times. The success windows are 348 ms, about 223 ms and 140 ms. A single miss ends the attempt. The preview tests timing locally. No measured success rate is available. Shield covers movement attacks and theft of items or coins. Insurance covers star losses. The examples allow five seconds to respond and save the item on timeout. Insurance after a failed heist blocks the theft and the fee stays spent. Following a Duel, the example pays the winner from the bank if the loser uses Insurance. These settlement details are provisional.

The shop demo shows the buyer and purchase, or a rare acquisition, for six seconds. A private transfer does not announce an item. TV only shows the current counts once the announcement clears. The replay shows counts and acquisition messages on the relevant turn. These are local design views. Actual server payloads and phone privacy have not been changed.

### Rare draws

Each setting uses the same 3,000 ten-player, 20-round match seeds. Item spaces draw three distinct choices. The trial compares teams at least two stars behind the current leader to everyone else, with a higher weight on individual rare options. It does not change the number of choices. The last third starts in round 15 for a 20-round match. These numbers count Item landings that offered at least one rare item, including full bags. They do not count item use or measure changes in win rate.

| Weight for teams 2+ stars behind | Rare offers for those teams | Other teams |
| --- | ---: | ---: |
| 1× | 940 / 3,235 (29.1%) | 1,656 / 5,770 (28.7%) |
| 1.5× | 1,294 / 3,235 (40.0%) | 1,656 / 5,770 (28.7%) |
| 2× | 1,563 / 3,235 (48.3%) | 1,656 / 5,770 (28.7%) |

Use 1.5× for the trial. The board runs 500 matches per layout, so displayed rates vary. The boost only affects free Item spaces. Shelf stock and Lucky awards retain their own selection rules.

### Arrival opportunities

Across 200,000 turn starts in 1,000 default matches, another pawn occupied the active star on 9,318 occasions. In 5,928 of those, the moving team could afford the star. A teammate occupied the star on 1,077 occasions. The active pawn itself stood on the star at 1,397 turn starts. These are opportunities before accounting for inventory or defence. The full replay does not use powers, buy items or settle spectator payouts.

[Arrival](round-22/purchase.png) · [Heist trial](round-22/game.png) · [Phone defence](round-22/mobile.png) · [Shared TV](round-22/tv.png)

Checks included 150,000 replay turns, both arrival directions, declining a purchase, timed defence, heist success and failure paths, shop transfers and phone width. Production game unchanged.

## Round 23 · Boss and Trickster encounters

[Boss](round-23/board.html#boss) · [Tax](round-23/board.html#tax) · [Price surge](round-23/board.html#surge) · [Pay or split](round-23/board.html#split) · [Trickster](round-23/board.html#trick) · [Mixed bags](round-23/board.html#bags) · [Crossed wires](round-23/board.html#wires) · [Switcheroo](round-23/board.html#powers)

### Q150–157

* Portal and Switcheroo give the active player an immediate purchase opportunity. A displaced player waits until the start of their next turn. Offer the purchase before rolling only if they still occupy the same active star. Skip ordinary landing effects.
* Every new star reached during a turn is available at the current price. Each purchase immediately raises the shared price and moves the star. Continue any remaining movement.
* Aim for a 15–20% chance of defending a star against Heist Contract through the eventual minigame. Leave the timing example alone until the board and core rules are ready. No success rate has been measured.
* Only the target can use protection against personal attacks on position, movement or inventory. Either teammate with the right protection can respond to shared coin or star losses. Resolve once. For now allow five seconds, saving the item on timeout.
* When Insurance Policy covers a Duel loss, the loser keeps their star and the bank gives the winner a star. This does not raise the asking price. A blocked theft gives the attacker nothing and the fee stays spent.
* Show shop purchases briefly. Announce powerful acquisitions from other sources too. The current list is Perfect Six, Loaded Dice, Switcheroo, Heist Contract, Star Signal, Star Challenge, Remote Lever, Counterfeit Coin and Insurance Policy. Transfers remain private. Keep the 1.5× rare draw trial for trailing teams.
* Review Boss and Trickster next, then Event and Chance. Connect the economy and revisit the layout after the rules are settled.

### Comparing encounters

Each effect uses the same state as the selected landing. Change the effect or its options to compare outcomes, then try another landing with the same effect. Original draw restores the card drawn on that visit. During a replay, View draw opens the current visit. The table shows both players' items combined and the shorter of their two routes to the star. Teams able to buy counts wallets with sufficient coins regardless of position.

The random draw retains seven equally weighted disruptions per role, with a separate 5% chance of a star gift on Boss. All numbers and choices below are proposals. Previewing an effect leaves the replay unchanged. Delayed effects show the proposed rule only.

| Boss | Trial |
| --- | --- |
| Redistribution | Pool positive coins. Divide evenly, giving spare coins to the lowest-ranked teams first. Existing debts reduce the new shares. |
| Star robbery | Take one star. Compare taking up to 10 coins with letting a starless team escape. |
| Heavy tax | Compare half, a quarter and half capped at 10 per team. Round down. |
| Survival | Try different losers at up to 8 coins per losing team. Defer the minigame. |
| Shuffle | Shuffle all pawns or exchange partners. Skip ordinary effects. |
| Price surge | Double the price or add 10 or 5 until a purchase or the end of the next round, whichever comes first. Resume the normal price progression. |
| Bounty | Mark the leader or joint leaders for two rounds. Test a bank bonus of 10 coins for a Duel win against a marked team. |
| Pay or split | Optional new idea. The landing team pays 10 coins or both partners lose two steps on their next rolls, minimum one. |

| Trickster | Trial |
| --- | --- |
| Trade places | Swap with a random rival. |
| Mixed bags | Trade one random item each. If a bag is empty, compare a 3-coin penalty, swapping whole bags and drawing another effect. |
| Reverse | Retrace the next roll. Resolve only the last space. Redraw on the final round. |
| Mystery purchase | Pay 5 coins for a common item. Redraw if the bag is full or the team cannot pay. |
| Pickpocket | Give a random rival team up to 4 coins. |
| Lever pull | Activate one available lever and lock it for this round. Redraw if neither is available. |
| Star shuffle | Apply the Star Signal distance rule. Keep the price and queued site. |
| Crossed wires | Optional new idea. Swap with your partner. |
| Loose change | Optional new idea. Drop up to 4 coins. The partner can recover them by passing a shop by the end of the next round. |

### Simulation checks

3,000 seeded matches using the two-Solo layout, five pairs, 20 rounds, starting wallets and star price of 15, and +2 per purchase. Use the six-step preview and send the nearer partner to the casino when short. The interactive page samples 500 matches per layout. Results vary with settings and sample size.

| Space | Visits | Average per match | Matches with a visit | Matches with a repeat visit by the same team |
| --- | ---: | ---: | ---: | ---: |
| Boss | 3,562 | 1.19 | 68.5% | 6.5% |
| Trickster | 12,684 | 4.23 | 97.5% | 66.4% |

At 911 Boss landings (25.6%), the landing team had no star. Applying each tax separately to all 3,562 snapshots would remove an average of 97.1 coins across five teams for half, 47.3 for a quarter and 43.4 for the capped half. Doubling the asking price would cut the average number of teams able to buy from 3.47 to 1.68. In 655 of 3,534 cases with at least one funded team, doubling would leave nobody able to pay immediately.

The landing player had no items on 9,223 Trickster visits (72.7%). A further obstacle to swapping is an empty rival bag. The landing team had fewer than 5 coins on 832 visits. Both levers were locked on 66. Inventories reflect free draws. Shop spending, item use, round-end minigame income and the consequences of Boss and Trickster encounters remain outside these replays. These comparisons measure immediate exposure. They cannot predict final results.

Across 600,000 turns, the replays recorded 29,486 star purchases. On 205 turns a player reached another star after a purchase. On 97 turns they could buy more than one.

[Tax comparison](round-23/boss.png) · [Empty inventory](round-23/bags.png) · [Phone preview](round-23/mobile.png) · [Delayed purchase](round-23/waiting.png)

## Round 24 · Face-down Boss cards and Trickster odds

[Pick a card](round-24/board.html#boss) · [Price Surge](round-24/board.html#surge) · [Forced Donation](round-24/board.html#donation) · [Inventory Purge](round-24/board.html#purge) · [Boss Auction](round-24/board.html#auction) · [Trickster](round-24/board.html#trick) · [Mixed Bags](round-24/board.html#bags) · [Crossed Wires](round-24/board.html#wires) · [Borrowed Time](round-24/board.html#time)

### Decisions from Q158–168

* Move the single Boss to a busier route. Keep the other space counts and the directional graph. Try the first space after H on the route to the western star site. The alternative leads toward the western shop.
* Deal a random subset of hidden outcomes in random order. The landing player picks one, sees one unchosen card and can keep or switch. Retain the 5% star gift. Give each of the ten punishments the same chance. No defensive item can block Boss.
* Retain Redistribution, Star Robbery, Heavy Tax, Survival, Shuffle, Price Surge and Bounty. Add Forced Donation, Inventory Purge and Boss Auction. Heavy Tax takes half of every positive balance, rounded down. Star Robbery takes one star or up to 10 coins if starless.
* Price Surge doubles the asking price until a sale or three full turns pass. The preview starts counting on the next player's turn. Confirm whether a full turn means one player's turn or a trip around the table. A sale raises the original price by the usual increment. Expiry alone leaves the original price unchanged.
* Trickster draws 15% beneficial, 45% disruptive and 40% situational effects. Make lever pulls and star relocation rarer. Include Crossed Wires and Borrowed Time. Mixed Bags exchanges one random item each. Someone with an empty bag can receive an item for free.

### Trials awaiting decisions

Three cards by default, with four and five available. For N cards, include one gift with probability N × 5%, fill the remaining positions with distinct random punishments, then shuffle. Reveal a uniformly random unchosen card, even if it is the gift. The remaining hidden cards are equally likely to be good or bad. Reveal the entire hand after lock-in. Each punishment has a 9.5% chance before the reveal. A fresh deal resets the odds.

The preview keeps the earlier Survival, Bounty, Shuffle and Redistribution options. The Forced Donation trial compares 10 coins, a quarter of the richest wallet and half the gap between wallets. Break ties randomly. The Inventory Purge trial compares one lost item per player with one per team. Empty bags are safe. Previews track item counts.

The Boss Auction example accepts one secret bid from the landing team up to its available balance. Four example rivals bid from zero through the lesser of their available balance or 15. All pay their bids. One randomly chosen lowest bidder loses one star or up to 10 additional coins. Rebid to compare with the same simulated rivals. This is an example for deciding payment, penalties and ties.

| Trickster category | Trial weights per landing |
| --- | --- |
| Beneficial · 15% | Spare Change +4 coins (8%), Tailwind +3 steps (7%) |
| Disruptive · 45% | Reverse (15%), Mystery Purchase (15%), Pickpocket (15%) |
| Situational · 40% | Trade Places (8%), Mixed Bags (9%), Lever Pull (4%), Star Shuffle (2%), Crossed Wires (9%), Borrowed Time (8%) |

The individual weights are provisional. The trial picks a rival with an item if the landing player has none. If no trade is possible the preview flags a redraw. Crossed Wires swaps partners. For a swap, the active player can buy now and a displaced player checks on their next turn. Borrowed Time moves up to three steps from the landing player's next roll to the partner's following roll. Leave at least one step. Try rolling 1, 2 and 5. Decide how to handle unavailable effects, near-end rolls and solo teams.

### Location comparison

3,000 identical seeds per location, ten players in pairs, twenty rounds, six-step star preview, starting price and wallets of 15, +2 per sale, two Solo spaces. Only one Boss at a time. The old location becomes Blue when moving Boss to a Blue space.

| Boss location | Visits | Visits per match | Matches with Boss | Matches with a repeat visit by one team |
| --- | ---: | ---: | ---: | ---: |
| South p43 · original | 3,561 | 1.19 | 68.5% | 6.3% |
| West p64 · after H | 5,177 | 1.73 | 79.3% | 19.3% |
| East p52 · before f | 5,578 | 1.86 | 82.7% | 19.3% |

The west location offers a visible fork decision immediately before Boss. The simulation does not deliberately avoid Boss. Here 2,240 visits occurred with no star on the landing team. Every inventory was empty on 897 visits. At least one wallet was empty or negative on 228 visits. There were 12,772 Trickster visits, or 4.26 per match. The browser samples 500 matches per layout. The updated Boss draw uses its own random stream, so previous rounds' Duel draws can differ.

### How long should Price Surge last?

Test each of the same 4,379 western Boss landings with at least 30 player turns remaining. Force a surge immediately after landing in one replay and leave the other unchanged. Stop the surge at the first purchase. The table counts visits with at least one star check or sale in each time window. Checkpoints up to the first sale share the same doubled-price replay. The clock still runs when players choose other routes.

| Next player turns | Reach star during surge | Sale at ordinary price | Sale at double price |
| ---: | ---: | ---: | ---: |
| 1 | 6.8% | 6.1% | 2.9% |
| 2 | 12.8% | 11.7% | 5.9% |
| 3 | 19.0% | 17.2% | 9.0% |
| 10 | 58.6% | 53.6% | 32.8% |
| 20 | 79.1% | 75.1% | 54.4% |
| 30 | 89.7% | 87.5% | 71.7% |

A three-turn window often expires before anyone tests the price. A ten-turn window gives everyone one opportunity to move in this game size. The simulator uses the displayed price for routing and casino stakes. Its surge preview replays the selected landing with and without the price change. All other Boss and Trickster consequences remain isolated. Full replays omit shop spending, item use, round-end minigame income and spectator payouts. The values describe these scenarios, without estimating human decisions or match duration.

[Card reveal](round-24/reveal.png) · [Five cards on a phone](round-24/reveal5.png) · [Auction](round-24/auction.png) · [Surge](round-24/surge.png) · [Trickster](round-24/trick.png)

Checked 150,000 replay turns, 200,000 deals per hand size, both keep and switch, all effect selectors, auction bids, replay access and all three locations. The production game is unchanged.

## Round 25 · Can players avoid Boss?

[Compare six locations](round-25/board.html#routes) · [Boss cards](round-25/board.html#boss) · [Price Surge](round-25/board.html#surge) · [Forced Donation](round-25/board.html#donation) · [Boss Auction](round-25/board.html#auction) · [Trickster wheel](round-25/board.html#trick)

### Q169–181

* Deal three, four or five distinct cards at random. The random reveal can show the star gift. A free star remains a 5% result. Every punishment has the same chance.
* Use two full rounds for Price Surge unless the next star sells sooner. Count two trips around the table starting with the player after the landing player. At ten players that is 20 moves. Double the current price. Resume ordinary progression from its pre-surge value.
* Forced Donation spins for 20–50% of the richest wallet, paid to the poorest. The trial gives each integer percentage the same probability, rounds down and chooses randomly among tied wallets. Inventory Purge removes one random item from every occupied bag.
* Both partners may change one secret team bid. Allow zero even when broke. The losing team keeps its bid and receives a hidden punishment. Everyone else pays the amount they bid, including any teams that survived a tie for last.
* Trickster uses a wheel. Increase the lever to 6% and star relocation to 4%. Borrowed Time gives exactly the movement lost, up to three steps while leaving one. Solo players have alternate effects. Redraw unavailable results within their category.

### Route test

Round 24 made no deliberate effort to avoid Boss. Compare 3,000 matched seeds per location and policy, five pairs and 20 rounds, two Solo spaces, six-step star preview, 15 starting coins, price 15 rising by 2. The casino runner is the closer teammate when short. Only the Boss and a Blue space change places. Each cell shows Boss visits per match.

| Location | Ignore Boss | Detour up to three steps | Take any safe exit |
| --- | ---: | ---: | ---: |
| West after H · p64 | 1.73 | 1.55 | 0.92 |
| East inner · p52 | 1.86 | 1.77 | 0.67 |
| South original · p43 | 1.19 | 1.17 | 0.82 |
| West before shop · p21 | 2.20 | 2.10 | 1.60 |
| East outer · p37 | 2.23 | 2.20 | 1.98 |
| South before Start · p44 | 2.33 | 2.13 | 1.51 |

At each ordinary fork, check whether the preferred exit forces a Boss landing using the remaining known steps and current connections. Seek another exit only in that case. A detour costs the additional shortest distance to the current target. Explorers without a target take any safe exit. Preserve casino-entry and lever policies. Players cannot predict later lever changes, extra rolls or future turns. These are sensitivity tests. Human willingness to take detours is unknown. The interactive page also runs 500 matches per layout using current settings.

The bridge direction determines whether H is a fork. In the original west test, 3,210 of 5,177 landings came from H when it had just one exit. With unrestricted avoidance, a player at H with one step remaining took the other exit on all 2,362 occasions it was open. The remaining 2,753 landings all occurred with that exit closed. Earlier choices change later traffic.

**Trial placement** · Use p37 on the eastern perimeter, one space beyond the eastern star site, with the three-step detour rule. A player approaching from C or F has to commit several spaces earlier. This is slightly busier than the 1.5–2 target under moderate avoidance. Even when always avoiding Boss, 85.6% of matches saw an encounter. The west shop approach is a compromise if retaining some ability to dodge is preferable.

### Two or three rounds

The same 5,440 p37 landings with at least 30 moves remaining were replayed with both durations. At 20 moves, 4,175 had reached a star and 2,821 had purchased it at double price. At 30 moves, 4,857 had reached it and 3,812 had paid double. For the 2,619 cases still active after two rounds, the third round saw a sale in 1,240 cases when the normal price returned, versus 991 if the surge continued. Two rounds give most encounters a chance to affect the race and restore ordinary pricing sooner. Replays treat the asking price as the basis for routing and casino stakes.

### Encounter trials

The local auction example switches between two phone views of one bid. A 15-second trial countdown locks the latest value. Competitors bid no more than 15 or their available coins. Try a tie sets two zero bids. Each tied team flips a coin. Heads escape and tails remain. Repeat if all match, until one team remains. The example secretly selects one of four penalties with equal odds. Lose up to 5 coins, half the balance, an item or a star. Missing items and stars cost up to 5 and 10 coins respectively. These amounts and the penalty pool await approval.

| Trickster group | Trial wheel sectors |
| --- | --- |
| Beneficial · 15% | Spare Change 8%, Tailwind 7% |
| Disruptive · 45% | Reverse 15%, Mystery Purchase 15%, Pickpocket 15% |
| Situational · 40% | Trade Places 7%, Mixed Bags 8%, Lever Pull 6%, Star Shuffle 4%, Crossed Wires 8%, Borrowed Time 7% |

Redraw with proportional weights among eligible effects in the same category. If every disruptive effect is impossible, the trial moves the pawn back two spaces on an incoming path. For a solo player, Crossed Wires uses a rival and Borrowed Time banks steps for the following roll. The solo toggle is an isolated example within a paired replay. The auction, item counts and wheel are previews. Shop spending, activated items, encounter consequences and round-end prizes are still outside the route simulations.

### Next design questions

The eastern trial recorded 30,483 Event landings and 8,995 Chance landings. Of the Events, 15,394 occurred at K, 9,277 on the moving platform and 5,812 on the west path. Aim for a fast local decision on Event. Chance currently means an interaction between teams. Its participants and stakes remain open.

[Locations](round-25/routes.png) · [Auction](round-25/auction.png) · [Coin flips](round-25/tie.png) · [Donation](round-25/donation.png) · [Wheel](round-25/trick.png) · [Phone](round-25/phone.png) · [Price Surge](round-25/surge.png)

Checked 150,000 replay turns, 20,000 auction settlements, all donation percentages, card odds, category eligibility and browser interactions including the timer and wheel. The production game remains unchanged.

## Round 26 · Local Events and Chance reels

[Event at K](round-26/board.html#event) · [West](round-26/board.html#west) · [Platform](round-26/board.html#hub) · [Chance](round-26/board.html#chance) · [Force the rare swap](round-26/board.html#swap) · [Auction fines](round-26/board.html#fine) · [Trickster](round-26/board.html#trick) · [Resume notes](RESUME.md)

### Decisions from Q182–190

* Keep the Boss on the eastern outer path at p37. Keep the possibility of escaping an auction punishment entirely. Try removing the fixed 5-coin punishment and adding an unusual result.
* Solo Crossed Wires swaps positions with a rival. Exclude Borrowed Time for solo players. Draw another available situational effect instead.
* Each Event space has a small local pool. Landing triggers an effect automatically. The simulator's controls let the designer test the alternatives.
* Mix two Chance formats. One requires the landing team to participate. The other draws two distinct teams freely. The landing player stops the first two reels. The first selected team stops the last. Include one-star transfers and explore an extremely rare exchange of all stars.

### Debt and the Boss Auction

Round 19 settled that ordinary penalties cannot create or deepen debt. Compulsory Duel losses and a casino wager on credit can take a team below zero. The current floor for those is −10. The auction has no agreed debt exception. The team that loses the auction keeps its bid and takes only the penalty. A team with 4 coins pays 4 on a 15-coin fine. A team at −3 pays nothing and stays at −3.

Trial weights are 25% for a 15-coin fine, 20% for half the wallet, 15% each for an item or a star, 10% each for restricting both next rolls to 1–3 or skipping the team's next shop, and 5% for no punishment. Missing items cost up to 15, missing stars up to 10. The last round converts unavailable future actions to a fine of up to 15. The shop restriction and these replacement penalties are proposals. Using synthetic bids from zero through the lesser of 15 and the available wallet at every Boss landing, 2,238 of 6,612 sampled losers had under 15 coins. The auction will be less frequent than this stress test.

### Event candidates

One of three effects per location with equal trial odds. The graph and colour changes are temporary. Regional actions are immediate or affect the next roll. No decision is required to activate the Event. Purchases at the temporary shop remain optional.

| Location | Effect | Trial |
| --- | --- | --- |
| Eastern fork K | Express route | Add a one-step exit to C while retaining both usual exits. |
| Eastern fork K | Gate closed | Close the direct path to G. The star route through the platform stays open. |
| Eastern fork K | Toll gate | Rivals pay the landing team up to 3 coins per crossing from K to G. |
| West path | Market day | Open a shop at H. Allow one item per pass at 3 coins off, with a 1-coin minimum. |
| West path | Lucky stretch | Temporarily convert H and p64 from Blue to Lucky. |
| West path | Path trap | Automatically place a trap on p64. The first rival passing loses up to 4 coins. |
| Rotating platform | Moving walkway | Move each rider one step forward. Skip ordinary visits and landing effects. |
| Rotating platform | Platform boost | Give each rider +2 on their own next roll. |
| Rotating platform | Shared prize | Split 12 bank coins among represented teams with any remainder going to the landing team. |

The same 13,404 K visits and 5,249 west visits with at least two rounds remaining were inspected over both windows. Each percentage counts visits followed by at least one relevant action in the unchanged replay.

| Opportunity | One round | Two rounds |
| --- | ---: | ---: |
| Direct K → G crossing | 75.0% | 85.4% |
| Rival crosses the toll route | 42.0% | 67.3% |
| Player reaches the shop at H | 91.0% | 100% |
| Player lands on H or p64 | 51.6% | 65.4% |
| Rival would trigger the trap | 40.6% | 64.5% |

At 5,298 of 8,392 comparable platform visits there was another rider. Closing K → G preserves reachability between all 84 spaces in each of the four connection states. The proposed shortcut to C shortened the immediate route to the star on only 1,763 of the 13,404 K visits. The same test with H saved steps on 4,675 visits (34.9%) and E saved steps on 5,481 (40.9%). Use the shortcut selector to compare all three. These are immediate distance checks, independent of later movement. Another landing at K occurred within one round in 28.0% of cases and within two in 48.5%. Passing traffic is a proxy. Players could reroute if these effects were active.

### Chance candidates

The trial chooses the involvement format with a fair coin. In the guaranteed format the landing team can be on either side. In the open format it can still be selected. This gives the landing team 70% involvement with five teams. The three stop actions reveal predetermined random outcomes. Timing provides suspense without a skill component.

| Second reel | Trial weight |
| --- | ---: |
| Give up to 10 coins | 30% |
| Give half the positive balance, rounded down | 20% |
| Exchange spendable coins while retaining debt | 15% |
| Give one item | 14.9% |
| Exchange both players' bags | 10% |
| Give one star | 10% |
| Exchange all stars, including zero | 0.1% |

From 8,995 Chance visits, the landing team participated 6,303 times. There were 875 single-star draws and 498 actual single-star transfers. Missing stars, empty bags and full recipients converted 1,103 draws to a payment of up to 10 coins. No new debt or change to the asking price. Empty bags can trade in a full exchange. Items are counts in the simulator. A full star exchange appeared 10 times and would have changed totals 6 times. At 0.1% a visit, the observed visit distribution implies about one match in 334 sees the full-swap reel. The forced-swap button bypasses normal odds and selects an unequal pair for inspection.

### Scope and verification

3,000 seeds with ten players, 20 rounds, two Solo spaces, Boss on p37 and a three-step detour allowance. Other settings match Round 25. The page samples 500 matches per layout and previews effects on individual landing snapshots. The full economy still excludes Event and Chance consequences, shop purchases, active powers, most other encounters and round-end minigame income. No game-server, art or production minigame changes.

Checked all nine local effects on 30,483 landings and all seven exchanges on 8,995 landings for conservation, legal bag sizes and debt protection. Also checked 150,000 replay turns, 20,000 auction settlements, all three reel stops, rare swap, fine examples, solo eligibility and desktop and phone-width panels.

[Eastern fork](round-26/east.png) · [Platform](round-26/hub.png) · [West](round-26/west.png) · [Reels](round-26/chance.png) · [Rare exchange](round-26/swap.png) · [Phone](round-26/phone.png) · [Auction](round-26/fine.png)

## Round 27 · Event spacing and timed Chance

[Compare layouts](round-27/board.html#spacing) · [Local Events](round-27/board.html#event) · [Stop the reels](round-27/board.html#chance) · [Force a rare exchange](round-27/board.html#swap) · [Reproduce the numbers](round-27/check.cjs)

### Answers through Q198

Keep all seven hidden Boss Auction possibilities, including missing the team's next shop. Keep the nine Events from Round 26. Landing triggers one of the three effects for that location automatically. Express route now connects K to E. Route changes and the temporary market last a round. Test two rounds for the longer effects, with three for those that need it. Two effects may run in the same region. The third displaces the oldest.

The landing player times the first two Chance reels. The first selected team times the third. If the selected exchange is impossible, redraw a legal exchange between the same teams. Leave everything alone if there is none. A full exchange of stars can include a team with zero stars. Retain the 0.1% rarity target.

### Are the Events too close?

Yes. In the current layout, K → the star site → the platform can lead to another Event in two steps. The other exit leads from K through G and the lever to the west Event in three. Even in the best orientation, two Events are within three directed steps. Only the space where a pawn finishes triggers an Event.

| Layout | Closest pair across orientations | Landings per game | Games with a consecutive pair | Games visiting all three |
| --- | ---: | ---: | ---: | ---: |
| [A · Current](round-27/mapA.png) | 2–3 steps | 10.16 | 905 / 3,000 (30.2%) | 79.5% |
| [B · Move west](round-27/mapB.png) | 2–11 | 10.74 | 425 / 3,000 (14.2%) | 87.5% |
| [C · Move west and use fork C](round-27/mapC.png) | 5–11 | 10.96 | 368 / 3,000 (12.3%) | 87.7% |
| [D · Move west and use fork F](round-27/mapD.png) | 6–13 | 8.15 | 127 / 3,000 (4.2%) | 80.0% |

A consecutive pair means the same player landed on different Event sites on two of their own successive turns. Each game counts once. Looking at individual Event landings with a following turn, this happened 1,082 times in 28,789 visits in A (3.76%) and 418 in 31,342 in C (1.33%). The distance range is the nearest directed pair in each of four platform rotations and two bridge directions, holding the board still for each measurement.

**Recommendation for discussion · C.** Most of the reduction comes from moving the west Event alone. C also removes the two-step gap in every orientation and keeps the board lively. D distributes traffic more evenly across the three locations, but loses nearly three Event landings per game compared with C. The replay opens on A until a layout is chosen. Select a row, rotate the platform or reverse the bridge, then use the button below the table to try that placement in the replay.

All layouts retain 84 spaces, three Events and the rotating platform Event. A uses p62 on the west and K (p58) on the east. B moves the west Event to p19, after the southwest star site and before Lucky. C and D also move the eastern trigger to C or F. Each vacated space becomes Blue. The east effects still change K, three steps down the inside path from C. The moved west market opens at b, the Lucky stretch covers b and p21 and the trap sits at p21. The regular shop stays open. The moved Lucky stretch can create three consecutive Lucky spaces with p20. This is temporary. C is three steps from the eastern Chance space.

C averaged 5.34 eastern, 3.10 platform and 2.52 western landings per game. D averaged 2.51, 3.11 and 2.54 respectively. C trades some immediacy for separation. Its eastern trigger can send players down either branch, so the effect at K may help someone else. With three rounds available, the replay showed at least one departure from K in the next ten turns after 9,625 of 13,240 eastern visits in C (73%), compared with every such visit in A.

### Duration and overlap

The trial gives each location two slots. An identical draw refreshes the duration and assigns ownership to the new visitor. This counts as the newest effect. The oldest leaves on a third distinct draw. Traps disappear on the first rival passing. A closed gate prevents tolls while their clock keeps running. Platform awards and movement are immediate, and a roll boost follows its riders. These do not occupy regional slots.

| Layout C opportunity before expiry or replacement | Two rounds | Three rounds |
| --- | ---: | ---: |
| Rival crosses an open toll route | 6,429 / 13,240 (48.6%) | 7,906 / 13,240 (59.7%) |
| Rival reaches the trap | 4,682 / 6,939 (67.5%) | 5,102 / 6,939 (73.5%) |
| Someone lands on the Lucky stretch | 4,611 / 6,939 (66.5%) | 4,853 / 6,939 (69.9%) |

For each eligible visit with at least 30 later turns, try each effect against the same following routes. End that instance at refresh or replacement. These are opportunities, so an empty rival wallet still counts as a crossing. The simulator initially gives the toll three rounds and the two western effects two. Under that proposal, 348 of 23,580 temporary draws (1.5%) displaced an older distinct effect, and 2,940 (12.5%) refreshed one. Test the alternative lengths in the local Event preview.

### Chance timing trial

Each press locks the visible entry. Practice, standard and fast update every 460, 235 and 145 ms respectively. Half of ordinary spins guarantee involvement of the landing team. For the others, any two different teams qualify. If the guarantee fixes the second team after reel one, the last reel offers a timed redraw of the exchange when another valid ordinary exchange exists. This is an open design question.

The exchange reel cycles through 20 ordinary entries. A single full-star entry is added to the loop on 0.1% of ordinary spins. Players can then aim for it. That is a 0.1% offer rate, with a lower completion rate unless every opportunity is taken. Keeping the entry in every loop would let practiced players target it on demand. The test button bypasses rarity. Impossible exchanges use the Round 26 ordinary weights among legal results and cannot introduce a full-star swap. Former random-stop estimates no longer predict player choices. Timing is local to the browser. Phone latency and player skill remain unmeasured.

### Scope and verification

Run `node docs/round-27/check.cjs` from the design worktree. Each layout uses seeds 1–3,000, ten players in five pairs, 20 rounds, two Solo spaces, Boss on p37, three steps of Boss avoidance and the same movement and economy settings. The replay recomputes changed Blue rewards. The comparison uses fixed settings. The adjustable panel samples 500 games. Event and Chance consequences stay in the previews. The simulated players do not reroute for these effects. Purchases at shops, active powers, most encounters and round-end minigame income still await integration.

Verified all 32 layout and connection combinations in Chromium, desktop and phone widths, the local Event controls, three reel stops, forced swaps and 150,000 replay turns. Tested 62,734 exchanges on C for conservation, inventory limits and debt protection. [Phone](round-27/mapphone.png) · [Applied layout](round-27/board.png) · [Gate](round-27/east.png) · [West](round-27/west.png) · [Chance](round-27/chance.png)

## Round 28 · Chance redraw and the next star

[Last reel example](round-28/board.html#redraw) · [Practice a rare spin](round-28/board.html#rare) · [Compare swap odds](round-28/board.html#odds) · [Early arrival](round-28/board.html#arrival) · [Compare layouts](round-28/board.html#spacing)

### Answers through Q203

Layout C is the default, including after resetting settings. Keep the west Event on p19, the eastern Event on fork C affecting K, and the third on the platform. Routes and market last one round, the toll lasts three, and the trap and Lucky stretch last two. If an active effect repeats, the new visitor’s team takes ownership and the clock restarts. It becomes the newest of the two slots. A third distinct effect displaces the oldest. These are local previews, with the same limitations as Round 27.

Keep the full-star swap as a rare entry that must be timed. The user is open to a higher appearance rate. The new trial uses 0.5%. Q203 is provisional. In a guaranteed spin, the landing team has to be one of the two teams involved. If the landing team comes up first, the last reel can select a rival as usual. If a rival comes up first, the pair is already fixed. Give that rival a chance to change the exchange once.

In the [worked example](round-28/redraw.png), Team 1 landed and chose Team 3 on reel one and Give 10 coins on reel two. Team 3 controls reel three. [Keep](round-28/keep.png) pays Team 1 ten coins. [Redraw](round-28/replace.png) immediately resolves another eligible ordinary exchange between the same teams. A redraw can be worse. There is no second redraw. If no alternative exists, the reel only shows Keep. The example uses sample balances. New spin restores the original landing state.

### How rare is a full-star swap?

The 3,000 layout C games contained 8,962 Chance landings. There were 173 games with none. For each game's visit count n and per-visit rate p, average 1 − (1 − p)ⁿ across games. For the timing illustration, use p divided by three. The player stop rate is hypothetical. A successful stop can still be redrawn or exchange equal totals.

| Offer per Chance landing | Matches with an offer | Matches with a successful stop if players hit one in three |
| --- | ---: | ---: |
| 0.1% | 1 in 335 | 1 in 1,005 |
| 0.25% | 1 in 134 | 1 in 402 |
| 0.5% | 1 in 67 | 1 in 201 |
| 1% | 1 in 34 | 1 in 101 |

The simulator currently lets the reels loop until stopped. A patient player could watch a lap and learn the order. Consider a two-lap window. Practice mode bypasses rarity. The actual player success rate, latency and response window still need playtesting.

### Star preview and early arrivals

Keep a single active star. Compare reveal distances on layout C using 3,000 matched seeds per setting with ten players and 20 rounds. A completed race runs from activation to purchase. A preview is immediate if it is visible when the race starts or by the end of that activation turn. A full round of warning means the preview was available at the start of at least ten turns up to and including the purchase. An unseen preview never appeared before the turn that bought the star. A preview revealed and consumed during the same purchase turn gives no full turn of warning.

| Reveal within | Purchases per match | Immediate | Full round of warning | Unseen before purchase turn |
| --- | ---: | ---: | ---: | ---: |
| 3 steps | 9.24 | 41.7% | 51.4% | 10.8% |
| 4 steps | 9.48 | 50.7% | 58.5% | 4.5% |
| 5 steps | 9.70 | 58.6% | 62.8% | 1.3% |
| 6 steps | 9.78 | 66.0% | 64.4% | 0.06% |
| 9 steps | 9.91 | 78.3% | 64.1% | 0% |
| Always | 9.98 | 100% | 63.3% | 0% |

Four steps preserves some exploration while giving time to coordinate. Six remains the general default pending a decision. The [four-step example](round-28/arrival.png) uses match 1 with no lever pulls. On turn 86, 3b buys the southwest star and it moves to the eastern edge, where 4a is already standing. Team 4 can afford 23 coins and moves next. The replay currently makes 4a roll away. In 1,533 of 3,000 four-step games, at least one pawn already occupied a newly active star and could still afford it at the start of their next turn before another purchase. At six steps this happened in 1,577 games. These are opportunities under existing routes. Offering a purchase could change all subsequent outcomes.

An offer at the start of the pawn’s next turn would match the displaced-player rule from Q150–157. No reservation, no extra landing effect and no early sale. The proposed exception applies only if the active star actually moves onto the pawn. Simply rotating a rider and a star together would not generate another offer.

### Verification

Run `node docs/round-28/check.cjs` for the histogram and 62,734 exchange checks and `node docs/round-28/preview.cjs` for the six reveal settings. Same rules as Round 27. These simulations still omit active shop and power use, Event and Chance settlement in future turns, most other encounters and minigame income. The browser trials are local and do not measure Wi-Fi timing. [Phone example](round-28/phone.png) · [Odds controls](round-28/odds.png)

## Round 29 · Chance, early arrivals and opening order

[Team 3’s turn](round-29/board.html#handoff) · [Full Chance spin](round-29/board.html#chance) · [Swap odds](round-29/board.html#odds) · [Buy or pass](round-29/board.html#arrival) · [Compare turn orders](round-29/board.html#order)

### Clarification and Q204–208

The earlier discussion included a mix of guaranteed and unrestricted Chance spins. Round 26 used a 50/50 split for testing. That extra draw sometimes fixed the landing team as the second team and led to the provisional Keep or Redraw rule. The user described an open final reel. Try that flow throughout Round 29 and confirm Q209 before treating the earlier mix as retired. [Round 28 example](round-28/board.html#redraw) remains available.

1. The landing player times reel one to pick a team and reel two to pick an exchange.
2. The first selected team nominates a member. Only then does reel three begin. It cycles through every other team. No deadline applies to any reel.
3. In the [example](round-29/handoff.png), Team 1 locks Team 3 and Give 10 coins. Team 3 nominates 3a or 3b. Stopping on Team 4 sends 10 coins from Team 3 to Team 4. [Team 1 keeps its balance](round-29/paid.png). Team 1 is also a legal recipient. The same-team exclusion applies to the two selected teams.
4. If the chosen exchange is impossible, redraw an eligible ordinary exchange between the same teams. If none exists, leave both alone. This fallback is independent of the earlier optional redraw.

The full-star exchange has a 1% chance of appearing on any ordinary spin. It still takes a timed stop. Based on 8,951 Chance landings in 3,000 games, the offer should appear in roughly one match in 34. Unlimited timing means actual selection depends on skill and patience. Practice and test examples bypass the ordinary odds.

### Positioning and star purchases

Four directed steps is now the default preview threshold. If a star becomes active under a pawn, offer a purchase before its next roll if the same star remains. Every subsequent purchase clears previous eligibility. Turning the platform carries both riders and stars and creates no additional offer. An early purchase consumes no movement, repeats no landing effect and raises the price before further purchases. A player may pass. With multiple occupants the trial uses normal turn order. Other teams are free to reach the star first.

In [match 1](round-29/arrival.png), 3b buys on turn 86. Choose Buy or Pass above the board. With 31 coins and a price of 23, 4a can [buy before moving](round-29/bought.png) or keep all 31 coins. The replay uses the same die either way. Changing a decision recomputes later play. Automatic playback accepts affordable offers.

Compared 3,000 identical seeds per policy using layout C, a four-step reveal, 20 rounds, ten players and consecutive teammates. The old rule produced 28,433 purchases (9.48 per match). The new rule produced 29,278 (9.76 per match). Of 2,769 pre-roll opportunities, 2,097 were affordable. At least one pre-roll purchase occurred in 1,533 games (51.1%). On 22 turns the pawn also bought another star during the walk. The extra purchases alter later prices and race outcomes.

### Opening order experiment

Select Partners together or Partners apart in the replay. Together uses 1a, 1b, 2a, 2b and so on. Apart uses 1a through 5a, then 1b through 5b. Both hold the order fixed for the match. Team numbers in these tests describe starting positions.

| Opening star buyer | Team 1 | Team 2 | Team 3 | Team 4 | Team 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Together | 996 | 695 | 532 | 445 | 332 |
| Apart | 967 | 725 | 543 | 430 | 335 |

Playing apart leaves the opening gap largely intact. With partners together, the first team won outright in 634 games and the fifth in 560. With partners apart those figures were 664 and 505. Rank by stars then coins. Exact ties were left unresolved. These incomplete economy results do not settle competitive balance.

With consecutive teammates, two of the ten opening sites were five or six steps from Start. In those 600 games, 500 stars sold during round one. Team 1 took 267 opening stars and Team 5 took 42. In the other 2,400 games, no first star sold during round one. Team 1 took 729 and Team 5 took 290. Distances describe the opening connections. Excluding the two near sites for the first star is a proposal. All sites remain enabled.

### Verification and scope

Run `node docs/round-29/check.cjs` for star eligibility, price, 50 pass comparisons, 62,657 exchange checks and the Chance histogram. Run `node docs/round-29/order.cjs` for turn order and starting distances. Browser tests covered nomination, both example recipients, timed stops, forced and practice swaps, default settings, both purchase branches and changing turn order. [Phone width](round-29/phone.png) · [Turn order](round-29/order.png)

The standalone simulator models nomination on one screen. It does not enforce phone permissions. The full replay includes early purchases. Chance and local Event settlements still use isolated previews. Shop spending, active powers, most encounters, odd groups and minigame income remain outside these match estimates.

## Round 30 · Team turns and minigames

[Compare round lengths](round-30/board.html#pace) · [Watch the fixed order](round-30/board.html#order) · [Chance example](round-30/board.html#handoff) · [Early arrival](round-30/board.html#arrival) · [Reproduce the comparisons](round-30/check.cjs)

### Answers through Q212

* Q209 use the open Chance format every time. The first selected team nominates a player to stop on any other team. The landing team can be involved. The preliminary draw and voluntary exchange redraw are retired. Impossible exchanges still redraw automatically for the same teams.
* Q210 lean towards spacing teammates apart. The user wants to compare the wait between turns, chances to coordinate and whether to give everyone a minigame after each team moves. Neither the round definition nor the number of rounds is final.
* Q211 roll at the beginning and keep that order for the entire match. The trial gives everyone one ten-sided roll. The higher roll sets the team's place and identifies the first teammate to move. Equal rolls break randomly. The solo schedule gives the solo player two rolls for parity. The die and tie procedure are provisional.
* Q212 remove the two sites within six steps of Start from the opening draw. These are t2 and bendW, at five and six steps. Both are eligible for the preview and later purchases. The opening star is sampled from the remaining eight locations.

### What counts as a round?

In the team-round proposal each team moves one pawn, everyone plays a minigame, then partners alternate for the next round. The solo player takes the team's turn each time. Even match lengths give partners equal numbers of turns. At ten players B and C give the same sequence of actions and different round numbers. With a solo player, B gives that player one turn in the two groups combined while C gives them a turn in each.

| Schedule at ten players | Board turns | Turns per player | Minigames | Estimated total |
| --- | ---: | ---: | ---: | ---: |
| A · 20 rounds, one game after all ten | 200 | 20 | 20 | 72 min |
| B · 20 rounds, games at halfway and at the end | 200 | 20 | 40 | 87 min |
| C · 40 rounds, one move per team then a game | 200 | 20 | 40 | 87 min |
| D · 30 rounds, one move per team then a game | 150 | 15 | 30 | 65 min |
| E · 20 rounds, one move per team then a game | 100 | 10 | 20 | 43 min |

The proposed first playtest is D. The original full replays still default to 20 complete trips through the ten pawns. Use Compare rounds, select a row, then Watch board turns to apply the length and schedule. The replay highlights minigame boundaries. Existing mechanics such as price scaling, lever locks, shop refresh, effect durations and the casino's final three rounds keep their old ten-turn clocks while comparing schedules. The preview does not play or pay out minigames.

At 15 seconds per regular board turn and 45 seconds per minigame including transitions, the two 200-turn alternatives differ by exactly 15 minutes. The duration model adds the existing per-bet and encounter allowances. Per match these average 183, 288 and 397 seconds at 100, 150 and 200 turns respectively. The mean stretch of board play between minigames is about 85 seconds for D and 170 seconds for A. This measures time between shared games. With 200 turns and 40 minigames, the wait between a given player's pawn moves actually increases compared with A. The benefit depends on including everyone in the extra minigames.

All timing inputs are illustrative. Turn times should include choices, shopping and other actions outside the separately timed casino, Boss, Trickster, Solo and Duel visits. No setup or finale. Projections for smaller groups scale the ten-player encounter estimate by board turns. Solo play and smaller groups are schedule previews only. The full replay uses five pairs.

### Turn order, star race and levers

The random opening roll fixes the order for the whole match. At ten players the first five moves come from different teams and their partners follow in the same order. Consecutive partners remain available through the replay selector. The model uses each pawn’s actual place to schedule teammate roll modifiers.

For each of 10, 15 and 20 turns per pawn, sample 3,000 seeds with layout C, four-step reveal, the new opening rules, alternating partners, 15 starting coins, star price 15 increasing by 2 and the previous casino policy. Average star purchases were 4.20, 7.03 and 9.60. At the 20-turn length the first team in the order bought the first star in 933 games and the last team in 375. Across actual team identities the counts ranged from 574 to 624. Random ordering spreads the advantage across matches and leaves a starting-position advantage within each match. No opening star sold within ten turns in the sample.

For each lever pull that had a following teammate turn, count any further pull of the same lever before that teammate began moving. With ten-turn resets this happened 206 times out of 17,641 (1.17%). With five-turn resets it happened 617 times out of 18,492 (3.34%). Pulling was a 50% random decision at eligible levers. The experiment tests persistence. It cannot predict strategic interference, confirm the pull helped, or account for another lever changing the path.

Verified fixed player order, starting exclusions, star price progression, the Chance visit histogram and duration data with `node docs/round-30/check.cjs`. Browser checks covered the five schedules, 4–10 player previews, updated estimates, replay markers, Chance nomination, casino settings and the relocated early-arrival example. The practice payout description now has a distinct identifier so opening it preserves the odds selector.

[Schedule](round-30/pace.png) · [Rolls](round-30/rolls.png) · [Nine players](round-30/mobile.png) · [Board replay](round-30/replay.png)

## Round 31 · Five turns per round and summed opening rolls

[Plan match length](round-31/board.html#pace) · [Opening tie example](round-31/board.html#rolls) · [Replay](round-31/board.html#order) · [Market timing](round-31/board.html#market) · [Shop](round-31/board.html#shops) · [Price Surge](round-31/board.html#surge) · [Simulation checks](round-31/check.cjs)

### Answers through Q216

* Q213 each team moves one pawn, then a minigame ends the round. Partners alternate. The solo player moves every round. With ten players this gives five turns per round, and a particular pawn returns after ten turns.
* Q214 participation and team composition vary with the minigame. Future ideas include everyone playing, one player per team, free-for-all, temporary alliances across teams and one versus four. Defer specific games and selection rules. The simulator shows a generic minigame marker.
* Q215 aim for roughly 90 minutes, with two hours at the upper end. Keep the length configurable. Try 40 team rounds as a first default pending Q217.
* Q216 add both opening rolls to rank teams, highest total first. A solo rolls twice. The higher partner moves first and an equal pair rolls no more dice. Randomly choose the first partner in that case. The order persists for the match. The test uses two ten-sided dice and an independent random draw between tied team totals. Confirm that last tiebreak separately.

### Opening order

In match 15, Team 4 leads with 9 + 7. Both members of Team 3 roll 4 and player 3b wins the internal draw. Teams 1 and 5 tie on 7. The trial places Team 1 first by lot. These are independent decisions. Of 3,000 five-team openings, 1,576 (52.5%) contained at least one tie between team totals. Among the 15,000 pairs, 1,493 (10.0%) had matching partner rolls. Solo players in the schedule preview occupy the same position in both rounds.

### Match length

| Rounds | Moves per paired player | Board turns | 15 s turns, 45 s games | 20 s turns, 60 s games |
| --- | ---: | ---: | ---: | ---: |
| 32 | 16 | 160 | 74 min | 95 min |
| 36 | 18 | 180 | 83 min | 107 min |
| 40 | 20 | 200 | 92 min | 118 min |
| 44 | 22 | 220 | 100 min | 129 min |
| 48 | 24 | 240 | 109 min | 141 min |

The simulator compares 3,000 seeds per length. It adds five minutes for setup and the finale, plus 8 seconds per casino bet, 20 per Solo encounter, 30 per Duel, 10 per Boss and 5 per Trickster. Other choices and shops are part of basic turn time. Minigame time includes instructions and transitions. Input times are illustrative. Only encounter frequency varies within each estimate. The slower 40-round scenario ran past two hours in 307 of 3,000 trials. At 36 rounds none exceeded two hours in that model. At 44 rounds all did. With real players, long deliberation or delays could change these results substantially.

The replay uses whole team rounds for the turn counter, minigame markers, lever resets, shop turns, challenge counts, game thirds and casino closing offers. It checks whether the affected player has a future move before awarding a roll modifier. The individual pawn interval remains ten turns. The schedule previews 4–10 players, with timing allowances scaled by turns. Movement and economy simulations still use five pairs. The minigames themselves, their income, active item usage and full encounter settlement remain deferred.

### Which timers need changing?

Under the previous definition, one round meant ten turns. The new definition halves that duration with five teams. Compare each effect on the same replay with one or two new rounds for each old round. Test every candidate at each eligible visit in 3,000 forty-round matches. Exclude visits with less than 30 turns left. Respect replacement, refresh and gate closure. An opportunity means the relevant player would pass, land or take a particular route if they followed the original replay. Nobody is deliberately rerouting and a toll crossing does not guarantee a payment.

| Opportunity | Old number of rounds | Old number of turns |
| --- | ---: | ---: |
| Market pass | 1 round · 25.5% | 2 rounds · 85.5% |
| Departure from K during express route | 1 round · 34.3% | 2 rounds · 65.7% |
| Detour required by closure | 1 round · 20.0% | 2 rounds · 42.9% |
| Lucky stretch landing | 2 rounds · 54.0% | 4 rounds · 67.2% |
| Rival hits trap | 2 rounds · 48.1% | 4 rounds · 68.4% |
| Rival passes open toll | 3 rounds · 41.1% | 6 rounds · 58.1% |

Based on 7,613 western and 12,722 eastern visits. The trial preserves elapsed turns for these local Events, with a switch for the shorter durations. Levers reset once per team round. Price Surge currently compares two and four rounds, ending on the first purchase. Shop stock cycles every four team rounds. Time Capsule pays after three team rounds. The casino bonus is still 12%, 15% and 18% in the final three rounds. Automatic price increases remain +2 up to 200 board turns and +1 above that length, with a host override. The opening draw and clock changes are integrated into the current replay. Timer settings that need a decision appear in the checkpoint.

### Reproduction and checks

Run `node docs/round-31/check.cjs` in the design worktree. Confirmed per-team turn order, solo schedules, star-price progression, lever availability, casino closing rates, timing estimates, the Chance histogram and local traffic. Chromium checks covered 4–10 player schedules, five length options, replay boundaries, before-roll purchases, partner nomination, the shop and the Event switch. [Opening rolls](round-31/opening.png) · [Time planner](round-31/pace.png) · [Nine-player phone preview](round-31/phone.png) · [Market](round-31/market.png) · [Replay](round-31/replay.png)

## Round 32 · Opening ties and closing rounds

[Coin toss](round-32/board.html#toss) · [Match clock](round-32/board.html#pace) · [Casino](round-32/board.html#casino) · [Price Surge](round-32/board.html#surge)

### Decisions through Q223

* Q217 use 40 team rounds as the host-adjustable trial default. Each team moves once per round. A pair alternates, a solo player moves every round. At ten players that gives 200 moves and 40 minigame slots.
* Q218 resolve each tied total separately. Exactly two teams flip a coin with a team on each face. Draw three or more teams in random order without a special visual. This leaves the partner order intact. The preview replays the original toss. In match 15 Team 1 beats Team 5 for priority within their tie on 7.
* Q219 keep the previous number of moves for regional Events. Market and route changes last two team rounds, Lucky and trap four, toll six. The shorter schedule remains available for comparison.
* Q220 the two-round answer assumed the original duration was preserved. It halves the number of moves. Leave both trials available pending Q224.
* Q221 refresh shop stock every four team rounds.
* Q222 Time Capsule pays 15 coins four team rounds after its extra five-coin deposit. A round 1 deposit pays in round 5, when the same partner plays again.
* Q223 use six closing rounds. The chance of a star wager offer per eligible casino visit rises from 10% to 12%, 15% and 18% for two rounds each. Each partner gets one move per tier. A visitor needs a star and at least one coin. Vault odds stay unchanged.

### Matched comparisons

Replay seeds 1–3,000 with five pairs, 40 rounds, the eastern Boss at p37 and layout C. Count each visitor or team once per closing window. Include visitors who cannot get a star offer in the reach figures. The casino-seeking variant prioritises the detour during the boost, subject to route and entry constraints.

| Routing and window | Players visiting | Teams visiting | Teams with an eligible visit | Matches with an offer | All five teams visit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary, 3 rounds | 15.5% | 29.5% | 27.1% | 19.4% | 0.5% |
| Ordinary, 6 rounds | 30.3% | 53.7% | 49.1% | 35.4% | 7.3% |
| Seek casino, 3 rounds | 20.2% | 37.6% | 34.3% | 24.9% | 1.2% |
| Seek casino, 6 rounds | 47.3% | 73.5% | 65.3% | 49.8% | 26.0% |

For each of 6,042 Boss landings with at least 20 moves left, replay a forced Price Surge independently from that point. The first purchase ends the effect. The percentages below count landings where at least one opportunity or purchase occurs within the window. They do not estimate how often the Boss draws Price Surge.

| Duration | Reach star | Buy at doubled price | Buy with ordinary pricing |
| --- | ---: | ---: | ---: |
| 2 team rounds, 10 moves | 48.3% | 27.0% | 43.3% |
| 4 team rounds, 20 moves | 75.5% | 50.6% | 70.6% |

### Finale baseline

Of the 3,000 ordinary six-round-boost matches, the top two tied on stars in 1,192 and finished one star apart in 1,388. Only 17 still tied after comparing coins. These are preliminary final board standings. Minigame income, active item use, full encounter settlement and any end awards are absent. Solo schedules are previewed separately.

### Checks

Run `node docs/round-32/check.cjs` for five lengths and opening schedules for 4–10 players. Run `node docs/round-32/compare.cjs` for the matched trials. Of 3,000 openings, 1,286 needed one flip and 163 needed two. Chromium checks covered both, reduced motion, the paired and solo schedules, Time Capsule payout, casino windows, the shop and arrival examples. [Toss](round-32/toss.png) · [Casino](round-32/casino.png) · [Clock](round-32/pace.png) · [Phone](round-32/phone.png)

## Round 33 · Bonus stars and final standings

[Try the finale](round-33/board.html#awards) · [Four-round Price Surge](round-33/board.html#surge) · [Example](round-33/awards.png) · [Shared award](round-33/share.png) · [Phone](round-33/phone.png)

### Decisions through Q228

* Q224 Price Surge doubles the price for up to four team rounds, ending on the first purchase. At five teams this allows 20 moves. After a sale the usual increase applies to the original price. The Boss comparison opens on four and still allows two for reference.
* Q225 trial three bonus stars by default. The host can change the number. Selection, category list, tie handling and repeat winners remain proposals. The preview allows zero to three.
* Q226 after settling prizes, rank by stars then team coins. All teams exactly tied for first play sudden death to decide the winner. The preview flags that playoff. The game itself is deferred.
* Q227 count negative balances at actual value. Five stars and −2 beats five stars and −8. Both beat four stars with any balance.
* Q228 keep the last scheduled minigame, include every player and pay a modest premium. No additional round. The preview lets one hypothetical winning team earn 8, 10 or 12 coins to illustrate normal, +25% and +50%. Neither the baseline nor the multiplier is settled. Ordinary minigame income remains absent.

### Comparing award rules

Use the same 3,000 seeded five-pair matches at 40 rounds as Round 32. Each experiment scores the same completed match with zero through three categories, taking the first eligible entries of one seeded shuffle. One star per award. A team can win repeatedly. Draw one winner among tied leaders per category. The counterfactual excludes every minigame payout, including the final one. It isolates the effect of adding awards to the existing simulation. Teams do not change their play to pursue awards.

| Awards | Sole pre-award leader falls out of first, out of 2,983 | Matches with a repeat winner, out of 3,000 | Exact final ties, out of 3,000 |
| --- | ---: | ---: | ---: |
| 0 | 0 | 0 | 17 |
| 1 | 811 (27.2%) | 0 | 19 |
| 2 | 1,039 (34.8%) | 621 | 17 |
| 3 | 1,173 (39.3%) | 1,586 | 13 |

The denominator excludes games with no sole leader before awards. A former leader who reaches sudden death still counts as in first. In match 1 Team 3 led on coins, 67 to Team 4’s 9, with two stars each. Team 3 wins Marathon and Team 4 wins High Roller and Tough Breaks, giving Team 4 a 4–3 win.

| Trial category | Team measurement | Tied positive leaders in 3,000 games |
| --- | --- | ---: |
| Explorer | Distinct landing space IDs across both pawns | 706 |
| High Roller | Coins wagered at the casino, including credit bets | 104 |
| Tough Breaks | Red and Unlucky landings | 808 |
| Duelist | Duels won as challenger or opponent | 1,137 |
| Marathon | Steps walked | 160 |
| Switch Operator | Lever pulls | 1,235 |

Skip categories with no positive result, including 127 games without a Duel winner. Among three selected awards, at least one tied in 1,670 matches (55.7%). Awarding everyone tied would distribute 2,909 extra stars across those matches, averaging 3.97 total per match across all 3,000. Replacing tied categories with the next unique result ran short in 50 matches with this six-category pool. A larger pool or a fallback would help. These findings depend on this pool and the current routing, wagers and lever decisions. They do not establish the balance of a future pool with shops, active items or minigames.

Run `node docs/round-33/awards.cjs` for the matched trial and debt/tie assertions. Run `node docs/round-33/check.cjs` for the previous schedule and simulation checks. Browser checks exercised count, category ties, payouts, shuffling, match changes, phone width and both Surge durations. The awards preview simulates the selected seed using sample choices, a four-step preview and the usual casino routing. It does not use manual replay edits.

## Round 34 · Secret awards and double coins

[Interactive finale](round-34/board.html#awards) · [Board replay](round-34/board.html) · [Hidden awards](round-34/hidden.png) · [Five reveals](round-34/awards.png) · [Phone](round-34/phone.png) · [Counts](round-34/results.jsonl)

### Decisions through Q234

* Q229 select across groups. Trial three bonus stars by default, host configurable. Investigate four and five. The original groups need updating to reflect the shorter list.
* Q230 preferred categories are High Roller (most coins wagered), Minigame Champion (most wins), Top Earner (coins earned from any source) and Duelist (most duels won). Rank teams, combining partners. The earlier exploration categories are outside this shortlist.
* Q231 keep groups and actual categories secret until the ceremony. The design preview has inspection controls for testing.
* Q232 teams may earn multiple awards without a cap.
* Q233 skip empty achievements. Replace tied categories from eligible alternatives. If none remain, draw among tied leaders. Repeated wins by a team are fine. Repeating a category is excluded in this trial.
* Q234 trial a 50% higher prize for the last scheduled minigame. Everyone plays before awards and the final result contributes to award totals.
* New request to double ordinary coin gains and penalties late in the match. The prototype compares off, five and six team rounds. Six is the trial setting. The casino boost remains independent. The host's Blue and Red value is doubled, usually +6 and up to −6. The balance floor for ordinary penalties is unchanged. Exact star landings resolve the space once before purchase.

### Comparing award counts

Replay seeds 1–3,000 with five pairs, 40 team rounds, layout C, eastern Boss at p37, six double-coin rounds and the six-round casino window. Assign one uniformly drawn winning team per minigame on a separate seeded sequence. Feed prizes into the shared wallet immediately. This is an illustrative income scenario. It does not model skill, mixed groups, multiple winners or actual minigame rules. The regular board replay still uses markers. Unresolved encounters and active items remain incomplete.

In the preferred four pool, the groups are wagers, income and competition. The six-category trial adds Casino Ace (largest positive net casino profit) to wagers and Best Round (highest gross income in one team round) to income. Competition contains Minigame Champion and Duelist. Try one unique qualifying result per group before drawing extras from unused categories, prioritising unique winners ahead of fallback draws. Skip categories with no positive value. Fewer awards can result if the pool runs out. These extra awards and groups are proposals.

Top Earner counts positive transactions including casino winnings above the returned stake, credit wins, team prizes, transfers from rivals, duel wins and positive space payouts. Starting money and returned stakes are excluded. Losses, purchases and debt repayments do not reduce the running tally. Count final prizes before the ceremony. This trial applies to transactions modeled so far.

| Trial six, normal prize 8 and final prize 12 | Sole leader displaced | One team earns 3+ awards | At least one fallback draw |
| --- | ---: | ---: | ---: |
| Three | 1,042 / 2,991 (34.8%) | 303 / 3,000 (10.1%) | 15 / 3,000 (0.5%) |
| Four | 1,099 / 2,991 (36.7%) | 936 / 3,000 (31.2%) | 124 / 3,000 (4.1%) |
| Five | 1,207 / 2,991 (40.4%) | 1,634 / 3,000 (54.5%) | 619 / 3,000 (20.6%) |

A sole leader is measured after the last minigame using stars then coins. Entering sudden death still counts as retaining first. Four of the 3,000 matches could only fill four of five awards. With only the preferred four, requesting four needed a draw in 1,688 cases and ran out in 99. Requesting three needed a draw in 384 and always filled. With prizes of 4 and 6, a team took at least three of five awards in 1,750 cases (58.3%). With no prizes, that figure was 1,704 (56.8%). The same win markers were used in the zero-income trial. Similar income and casino categories can favour the same team.

### Closing window

Use the same 3,000 matches per window with 8 and 12 prizes. Compare purchases during the final six rounds in every variant, even when the coin boost is shorter. Measure the lead before bonus stars. Do not credit every change in the wallet to a landing, since spending and routes can also change.

| Double coin rounds | Players landing on a boosted space | Final six rounds, purchases per match | Mean final team coins | Original sole leader displaced vs off |
| --- | ---: | ---: | ---: | ---: |
| Off | 0 | 1.90 | 98.0 | — |
| Five | 95.6% | 1.92 | 106.8 | 51 / 2,992 |
| Six | 98.1% | 1.93 | 108.5 | 78 / 2,992 |

Five rounds give the two partners three and two turns respectively. Six give each three. The match ending does not change with this setting. With the smaller 4 and 6 prizes, moving from off to six increased average final team coins from 70.2 to 80.5. The much higher balances with 8 and 12 make it important to revisit the absolute prize in integrated testing.

### Reproduction

Run `node docs/round-34/awards.cjs 8` and repeat with 4 and 0. Counts in results.jsonl follow that order. Assertions cover landing windows, transaction accounting, debt ranking, award totals and the last prize. Run `node docs/round-34/check.cjs` for historical checks with double coins off. The board settings and awards lab have separate duration controls. The latter starts from the board duration, uses sample choices, radius four and casino routing two. Chromium checks covered hidden and sequential reveals, the two pools, five awards, payouts, phone width and the clock changing at turn 171.

## Round 35 · Award settings and solo teams

[Compare solo teams](round-35/board.html#solo-teams) · [Bonus ceremony](round-35/board.html#awards) · [Board](round-35/board.html) · [Desktop](round-35/teams.png) · [Phone](round-35/phone.png)

### Decisions through Q239

* Q235 default to three bonus stars. The host may choose zero through five. This is a requested count. The trial can fall short if too few achievements qualify, an edge case for the consistency review.
* Q236 use all six categories for now. Wagers include High Roller and Casino Ace. Earnings include Top Earner and Best Round. Competition includes Minigame Champion and Duelist. Keep the categories secret and allow multiple wins per team. Choose one eligible result per group first at three awards, then fill from unused achievements at higher counts. Replace ties, drawing among tied leaders only when out of eligible replacements.
* Q237 count positive earnings from all sources. A 20-coin stake returning 40 adds 20 to Top Earner. Opening balances and returned stakes are excluded. Later losses and purchases never erase earnings.
* Q238 double coins in the final six team rounds. No host override for that window. At 40 rounds the first boosted round is 35. The casino window is a separate rule.
* Q239 only the Blue and Red base values double. With the usual base of three, Payday gives 6 + 6 = 12 on a late Blue. Rain Boots cancels the entire Red penalty. Normal penalties stop at zero.

### Solo team study, pending Q240

The current rule gives one pawn all 40 team moves. The two-pawn alternative keeps one player, one phone and one move per team round. It alternates two pawns for 20 moves each. Each pawn uses a six-sided die, as in a pair. The short-die alternative uses one pawn rolling 1–5. No change to production or player-count limits. The odd roster uses the existing opening procedure with two solo dice. Duels involving the solo player remain individual in all trials.

| Players | Teams | Equal share | One pawn, 1–6 | One pawn, 1–5 | Two alternating pawns, 1–6 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3 | 2 | 50% | 81.7% | 73.9% | 51.3% |
| 5 | 3 | 33.3% | 67.1% | 57.7% | 34.1% |
| 7 | 4 | 25% | 56.8% | 45.7% | 25.6% |
| 9 | 5 | 20% | 48.2% | 37.0% | 18.8% |

Each cell shows the solo share of first after three bonus stars, with casino routing enabled. Split credit among exact ties as an estimate of sudden death. For nine people the solo player averages 140.18 steps and an opposing pair 140.95 combined. One pawn keeps making progress every round. It gets 3.80 purchase checks per match versus 2.38 per pair, despite fewer successful before-roll purchases (0.04 versus 0.18). Alternating two pawns gets 2.35 checks. The advantage was visible before awards too (48.0% versus 18.7%). With nine people and no casino detours, one pawn versus two took 50.8% versus 18.4% when chasing and 38.7% versus 21.4% when splitting targets.

These are controlled routing experiments. Both pawns of a simulated solo team follow the same policy as a pair. No difference in human coordination, controller burden or skill is modeled. Active items, shop spending, complete encounter consequences and spectator bets are still missing. Two-pawn data cannot settle the detailed rules for inventories, transfers or teammate effects. The single-pawn trial redirects partner roll modifiers to self. The two-pawn trial targets the other pawn. These are assumptions. Historical one-pawn shop and event previews remain available.

### Reproduction

From the worktree run `node docs/round-35/solo.cjs 3000 one`, then repeat with `two` and `short`. The outputs correspond to [one pawn](round-35/results.jsonl), [two pawns](round-35/two.jsonl) and [short die](round-35/short.jsonl). The interactive comparison embeds those results for offline use. A fourth argument restricts the group size. The full board replay continues to use five pairs.

Each row uses seeds 1–3,000 with 40 rounds, four-step preview, Eastern Boss at p37, layout C, default prices and the last six rounds doubled. One uniform team prize of four coins after each round, six after the last. Three awards. One run sends everyone to the active star, one lets pairs split/explore, and the third adds casino detours. The short die runs only the third policy. Across the 28 configurations the same seed aligns dice draws, opening order, lever choices and simulated minigame winners. Routes and later encounters can diverge.

Checks assert roster, 40 turns per team, 20 per paired pawn, solo Duel format, movement bounds and legal recipients. Round 34 clock and award counts were reproduced with `node docs/round-35/check.cjs` and `node docs/round-35/awards.cjs 8`. Chromium tests covered all odd group sizes and routing selectors, before and after awards, phone width, the five-award setting, the three-player schedule and item triggers in rounds 34 and 35.

## Round 36 · Can three people share a team?

[Compare trios](round-36/board.html#trio) · [Solo alternatives](round-36/board.html#solo-teams) · [Desktop](round-36/trio.png) · [Phone](round-36/phone.png) · [Results](round-36/results.jsonl)

### Decisions through Q243

* Q240 remains open. The user proposed having the extra player join a pair. The two-pawn solo option and the trio alternatives below are candidates.
* Q241 each winning team receives a single full prize and one win credit, even when both players win. Several teams may qualify in one game.
* Q242 Minigame Champion counts only scheduled minigames, including the all-player finale. Duels, Solo challenges and casino games give no credit toward it.
* Q243 in sudden death with a solo finalist, each tied team chooses one representative. The solo player represents their team. This happens after the scheduled finale and awards.

### Trio alternatives

Keep one board turn per team in each round. With a trio, the person taking the turn cycles A, B, C. In a 40-round game they get 14, 13 and 13 turns. In a pair each person gets 20. Three people sharing two alternating pawns take the first six turns as A1, B2, C1, A2, B1, C2. With personal pawns the sequence is A1, B2, C3 twice. Both options give the trio two turns each in the last six rounds. A single trio cannot form a competitive three-player match.

| Players | Trio lineup | Moves over 40 rounds | Equal share | Three personal pawns | Two shared pawns |
| --- | --- | ---: | ---: | ---: | ---: |
| 5 | 3 + 2 | 80 | 50% | 36.7% | 51.3% |
| 7 | 3 + 2 + 2 | 120 | 33.3% | 23.0% | 34.1% |
| 9 | 3 + 2 + 2 + 2 | 160 | 25% | 17.1% | 25.6% |

The table uses the split-plus-casino policy with uniform team minigame wins. A solo team instead adds 40 moves and one more rival for each team. With only two teams the Duel has one possible opponent and no spectator teams. Chance always involves both teams.

For nine players, the trio makes 2.04 star checks with three pawns and 2.56 with two. Both travel about 141 total steps. Across the other two routing policies with equal minigame chances, three pawns took 15.5–19.3% of first place and two shared pawns 25.9–26.0%. The shared two-pawn team follows the same automated movement rules as a pair. This tests the board effect of equal turns per pawn. Human control costs and any coordination advantage are unknown.

A separate stress test awards every scheduled game to a random individual, paying that person's team once. With nine players this gives the trio a 3/9 chance per game and each pair 2/9. The two-pawn trio then takes 37.7% of first place and the three-pawn trio 27.5%. Actual mixes of minigames remain open. A single prize per team prevents duplicate payouts without guaranteeing equal odds.

### Method and checks

Run `node docs/round-36/trio.cjs 3000` in the design worktree. Results are embedded in the page for offline comparison. Each of 24 scenarios uses seeds 1–3,000, five, seven or nine people, 40 rounds, three awards, a four-coin prize rising to six at the finale, double coins for six rounds, layout C and the eastern Boss at p37. Score first place after awards by stars then coins. Exact ties split first-place credit as an estimate. Team order uses two d10 per team. The team of three moves its first two pawns in opening die order followed by its third, when present. Under split routing the first two split targets, with the third chasing the current star. Casino routing considers all available pawns once per cycle. The third person's identity and the shared-pawn control schedule do not affect automated decisions. Solo challenge availability uses the pawn interval. Partner roll effects go to the next pawn. Duels involving trios use individual trials. These are experimental assumptions.

Checks cover pawn turns, team order, eligible rival teams and recipients, one win per simulated minigame, prize size and final standings. The main replay still uses five pairs. `node docs/round-36/check.cjs` and `node docs/round-36/awards.cjs 8` reproduce Round 35 results. Browser checks covered all size, routing and scoring combinations, mobile width, solo comparison, five awards and closing item triggers. Active item use, shopping, spectator betting, some encounters and real minigames are absent from the trials.

## Round 37 · Two pawns per team

[Default solo preview](round-37/board.html#teams) · [Host selects trio](round-37/board.html#rotation) · [Solo example](round-37/solo.png) · [Trio example](round-37/trio.png) · [Phone](round-37/phone.png)

### Decision Q240 F

Every team alternates two pawns, moving one pawn on one team turn each round. Default odd groups use pairs and one solo player who controls both pawns from one phone. Only at seven or nine players can the host instead put the extra player on a pair. A trio rotates three controllers independently of the two pawns. Over six rounds, the turns are A1, B2, C1, A2, B1, C2, where 1 is the first pawn to move. Pairs keep their own pawns. No extra dice, board turns, minigames or initial resources for a larger team.

| People | Default | Host alternative | Total board turns in 40 rounds |
| --- | --- | --- | --- |
| 3 | 2 + 1 | None | 80 |
| 4 | 2 + 2 | None | 80 |
| 5 | 2 + 2 + 1 | None | 120 |
| 6 | 2 + 2 + 2 | None | 120 |
| 7 | 2 + 2 + 2 + 1 | 2 + 2 + 3 | 160 or 120 |
| 8 | 2 + 2 + 2 + 2 | None | 160 |
| 9 | 2 + 2 + 2 + 2 + 1 | 2 + 2 + 2 + 3 | 200 or 160 |
| 10 | 2 + 2 + 2 + 2 + 2 | None | 200 |

For a 40-round match each pawn moves 20 times. A solo player acts 40 times, a pair 20 each, a trio 14/13/13. Each member of a trio gets two turns during double coins. The last six rounds include three moves per pawn regardless of controller count.

### Preview assumptions and scope

The team settings preview adjusts the roster, schedule, opening totals, turns per controller and time estimates. Solo players roll twice. In the trio preview only, mark two players before rolling, count those two dice toward the team total and rank all three rolls for personal order. Break personal ties randomly. This is a proposal awaiting Q247. Reuse the fixed order throughout. Player numbers in the preview stand for phones. Pawn labels use the team number and a letter.

The previous one-pawn solo and three-pawn trio trials are historical comparisons only. The main board replay remains five pairs. Old item and encounter examples retain the earlier one-pawn assumptions pending Q244–249. The production game has not changed.

### Checks

Run `node docs/round-37/check.cjs`. The roster checks exercise player counts 3–10, both host requests, 100 opening seeds and five lengths. They check membership, scoring totals, equal pawn turns, controller distribution and the trio cycle. Historical replay checks reproduced the previous counts. Desktop and phone-width Chromium checks verified option visibility, reset to default on group change, turn counts, selecting a move, opening details, the two-team toss and horizontal fit.

## Round 38 · Consistency review

[Review and open cases](round-38/consistency.md) · [Phone roles](round-38/board.html#rotation) · [Pawn bags](round-38/board.html#shops) · [Crossed Wires](round-38/board.html#wires) · [Borrowed Time](round-38/board.html#time)

### Decisions Q244–249

* Three inventory slots per pawn. Both pawns can send and receive items on their team’s turn. Six slots per team.
* All teammate board effects target the other pawn. This replaces the one-pawn solo exceptions for Portal, Relay Baton, Lucky, Unlucky, Crossed Wires and Borrowed Time.
* The next controller defends a pawn against personal attacks outside its turn. Shared coin and star protections still resolve once.
* Before the trio rolls, randomly designate two dice for the team total. All three roll and rank for personal order, with random tie resolution.
* In team Duels the trio fields its next two controllers, including the current one when initiating. Solo involvement still forces 1v1.
* Chance allows any member of the selected team to stop the last reel. In sudden death every tied team nominates one representative from its members.

The consistency review records seven remaining interactions. The 8,000-match eligibility test found no shortage at the default three bonus stars. Five exceeded available achievements in 73 of 1,000 two-team 40-round trials and 582 of 1,000 two-team 10-round trials. See [trial counts](round-38/results.jsonl) and assumptions in the review. Corrected the location label for the p37 trials in Rounds 32 and 34–36. Earlier western trials remain unchanged.

Run `node docs/round-38/review.cjs` and `node docs/round-38/check.cjs`. The latter reproduced Round 37 results. Chromium checks covered six rotation steps, mobile width, all three controller counts, transfers, Relay Baton, Portal and both Trickster teammate effects. [Roles](round-38/roles.png) · [Phone](round-38/phone.png) · [Inventory](round-38/bags.png)

### Review closed · Q250–256

The user accepted A on all seven questions. This supersedes the open status in the preserved [Round 38 review](round-38/consistency.md). See [handoff and examples](handoff.md#consistency) for the rules to test next.

* Q250 The moving pawn’s controller manages its bag. The other pawn’s next controller manages that bag. Free slots auto-accept. For a full bag the recipient replaces an item or declines. Solo controls both.
* Q251 Resolve dice and replacements, then modifiers, then any 1–3 cap. Minimum one. Discard excess.
* Q252 Boss Shuffle and Moving Walkway defer buying until each affected pawn’s next turn, including the active pawn. Require the same active star, with no reservation or landing effect.
* Q253 Refresh Price Surge for four full rounds. Never stack it. Double the purchase cost alone and index other wagers to ordinary price. A sale ends Surge and increments ordinary price once.
* Q254 Check the actual turns left for each target. Apply where usable, otherwise use a specific fallback or redraw a legal outcome of the same kind. Suppress unusable voluntary purchases.
* Q255 Both income awards count new income only. Exclude starting funds, returned stakes, deposits and refunds. Only positive net receipts count on swaps and redistributions. Later spending never erases earnings.
* Q256 Award up to the configured number. Keep tie replacement and tie draws. Stop when no unused positive achievement remains.

The board interview is complete. The Round 38 simulator predates these answers. Q257–364 established the [development roadmap](roadmap.md).

## Round 39 · Integrated simulation and balance

**Milestone 1 complete.** The [seven stages](round-39/README.md) brought the board, wallets, items, encounters, scheduled games and ceremony into one simulation. See the [completion report](round-39/MILESTONE-1.md) for rule coverage and [Stage 7](round-39/STAGE-7.md) for the comparisons. Stage 6 remains the historical baseline.

- **Q365 B · Separate casino earnings.** Casino, casino credit and free casino ticket proceeds change the wallet but contribute nothing to Top Earner or Best Round. Keep High Roller, Casino Ace and all six categories. Spectator profits still count under Q255. At 40 rounds and three awards, chasing wagers dropped from 477 wins to 339 in 1,200 matched games. Normal play went from 355 to 354. Short games remain sensitive to the ceremony.
- **Q366 B · Set spectator odds at opening.** Start with contest difficulty and apply a small adjustment for completed public results in this match. Ignore luck, discount shared outcomes and wait for comparable evidence. Keep rates unchanged through private edits and cancellation. Lock closes betting and reveals wagers together. Use the [light trial settings](handoff.md#casino-debt-and-side-contests). The simulated late bettor earned 1.2% per coin staked against 16.4% with live pricing. Prediction gains were small and reversed when ability changed. Check comprehension and actual contest difficulty with people.

**Carry into the greybox.** Keep current economy settings. Trial more team scoring within the 60/40 participation mix and prioritise people who waited longest in automatic selections. Test ten rounds with two pairs. Check star purchases, awards and time between decisions. Eleven-player results cover both arrangements in simulation only. The [seven stages](roadmap.md#approved-greybox-stages) are approved. Stage 1 implementation is reviewed separately.

## Greybox Stage 2 · Missing players and phone motion

- **Q367 B · Roll for them.** When the host stops waiting for a disconnected player's turn, the host rolls and the pawn moves as usual.
- **Q368 · Teammate or wait.** At a star choice, the host can let a teammate answer or keep waiting. The game never decides by itself. Permission covers that one decision.
- **Q369 A · Roll for them.** The host can roll a missing player's opening die.
- **Q370 A · Keep http joining.** Phone motion needs a secure page, so it works only in the optional `--https` test mode for now. Every motion game needs a comparable touch version. [Decide again before Stage 6](roadmap.md#motion-decision-before-stage-6).

## Greybox Stage 3 · Missing players at a road or lever

- **Q371 B · Teammate or wait.** The match waits by default. The host can let a connected teammate answer that one road or lever decision, and never answers it themselves. If the player returns first, the decision is theirs again. The next decision in the same roll needs a new permission. Solo players are waited for. Shops, items and other later choices weren't covered until Q372.

## Greybox Stage 4 · Shops and powers

No prices, stock, chances or limits changed. The [item table](greybox-stage-4/items.md) lists every rule as built, and where older notes disagreed.

- **Q372 B · Teammate or wait, for the other decisions too.** For a missing player's shop, free item, full bag, item after the roll or other decision without a time limit, the match waits by default. The host can let a connected teammate answer that one decision, and never answers it. Each purchase needs a new permission. A connected bag owner is never overruled (Q250). In a pair, the sender may make room in the missing teammate's bag. If the player returns first, the decision is theirs again. Solo players are waited for.
- **Q373 A · A trapped lever stays secret until it goes off.** Setting a trap isn't announced in any way. Only the team that set it knows.
- **Q374 A · Every attack gives the target five seconds.** The pause is the same whether or not the target can defend, so it never gives that away. The target can let the attack happen early.
- **Q375 A · Several teams can trap the same lever.** The traps wait in the order they were set, and each pull sets off only the oldest. A Shield uses up only that one. A team can have one trap waiting on a lever. Rivals' traps never change which levers a team can choose, so owners, places and how many are waiting stay secret. Not chosen: B the new trap replaces the old one, C the new trap does nothing, D a refund, which would reveal the trap.
- **Q254, applied more exactly.** Shops and Item spaces also look at what the last walk can still reach, what the team can still pay for on it and which rivals still move. The [item table](greybox-stage-4/items.md#the-last-turns) lists the differences from Round 39.

## Stage 5A · Q376 and Q377

- **Q376 A · A Safety Net pays at once.** Coins from a refund arrive as soon as the net is used, so the team can bet them again in the same visit, and an all-in loss doesn't have to end it. Not chosen: B the refund arrives as the visit ends. That matches the Round 39 simulation, which therefore had slightly less casino play than the game now allows.

- **Q377 A · A Safety Net is decided with the bet.** The player privately ticks it before betting, and it pays only if the bet loses. The review of Stage 5A found that stopping after a loss, which only happened with a net in the team, gave the net away. The stake is known beforehand, so deciding early costs the player nothing. A teammate's net has to be passed over before the bet. Not chosen: B every team stops after every loss, which adds a press to many visits. C the net is always used on the first loss, which takes the choice away. D hide it only when another bet follows, which leaves part of the leak.

## Stage 5B · Q378 to Q380

- **Q378 A · One player speaks for each side of a Duel.** For the moving team, that is the player who landed. For the rival, it is whoever takes its next turn in a team Duel, and the person who plays in one against one. The speaker proposes and answers raises, uses the prize and decides on credit after a loss. The partner can talk but not press. A missing speaker is waited for, or covered by a teammate if the host allows it (Q372 B). Not chosen: B either partner answers first, which lets one commit shared coins while the other is talking. C both must agree, which adds waiting and a rule for disagreements.
- **Q379 A · A Duel for an item takes a random one,** like Bag Snatch. The loser's other items stay secret. It goes into a free slot of the winner's by itself. With full bags, the winner throws an item out for it or leaves it with the loser (Q250). A Shield doesn't stop it. Not chosen: B the winner picks, which shows a rival up to six secret items. C the loser picks, which would nearly always be the weakest.
- **Q380 A · A team that isn't moving can use a Safety Net from either bag** when it bets on credit after losing a Duel. It is chosen privately with the bet, as in Q377. The moving team keeps its rule: only the moving pawn's bag. The Round 39 study never used a net off turn. Not chosen: B only the next pawn's bag, where a net in the other bag is useless. C not at all.

**Settled as engineering, from approved rules.** Whoever landed picks both the rival and the stake. There is one raise proposal in a Duel, and whoever landed may make it first. Credit is offered on the spot only to a team that has just fallen into debt. The random item is drawn evenly from everything the loser carries, where the study picked a bag first. The [reference](greybox-stage-5b/encounters.md) has the rest.

**After the first review.** Q378 A doesn't reach into bags. When a prize needs room, whoever decides for that bag throws something out or leaves it (Q250). In a trio that can be someone other than the person who played.

**Placeholders, not decisions.** The Heist defence uses 17.5%, Duels and the Star Challenge 50%, a standard Solo challenge 60% and a hard one 35%, as in Round 39, until their contests exist.

## Earlier sketches

![Three directional layouts](board-layouts.png)

The first discussion favoured the cut-throughs in C combined with the optional detours in A.

## Stage 5C · Q381 and Q382

- **Q381 A · Temporary skills.** The odds of Q366 B need to know which skill a contest tests, and no real game exists yet. Until Stage 6, every contest and round game gets one of the Round 39 study's five labels: Reflex, Memory, Observation, Communication or Luck. Both screens call them temporary. Round games count as earlier results too. Real labels replace them in Stage 6. Not chosen: B group results by kind of contest, such as Duel or Solo. That needs no labels, but it is a different model from the one that was studied.
- **Q382 A · A teammate sees only the coins that are left** while betting is open: free and reserved, never the other's pick. That explains why a stake is no longer on offer. Not chosen: B show everything live, which invites one player to steer the other. C show nothing, which leaves a refused bet unexplained.

**Settled as engineering, from approved rules.** One to three units for each person, limited by what the wallet has free. The cap applies before rounding. A missing player stops the time until they return or the host goes on (Q330 A). Going on covers only the missing players the TV named, and ends when they are back. A missing spectator stops nothing. A bet leaves everything that others can see alone, including the clock and the version number. No betting opens if no watching team has a coin. The ten seconds don't end early. Bets are paid before the contest is. The [reference](greybox-stage-5c/betting.md) has the rest.

**Left out.** The study's occasional special bet that pays 3×. Refunds for a contest that is called off, because none can be yet (Q336 D, Stage 6).

## Stage 5D · Q383 to Q389

- **Q383 A · Survival costs up to 8 coins each.** Every team gets through or fails on its own, with 50% each while the result is made up. A team that fails pays up to 8 coins once, whatever its size, and never goes into debt. All of them may succeed or fail. **Look at the real difficulty again when Stage 6 makes it playable.** Not chosen: B up to 5 each, which may feel like nothing happened. C exactly one team loses up to 15, which is close to the Boss Auction.
- **Q384 A · A bounty pays 10 coins for every win.** The bank pays them for each Duel or Star Challenge won against a marked team, for two full circuits from the next turn. The leader, or everyone tied in front, is marked at the start and stays marked. Marked teams can't collect from each other. Each win pays once, into the winning team's wallet, as new income. A new bounty replaces the old one, with new marks and a new time. The TV keeps the marked teams and the time left in sight. Not chosen: B only the first win pays. C four circuits, a long time for one card.
- **Q385 A · A Mystery Purchase is a common item.** Stride, Second Chance or Shield, equally likely among those the pawn can still use. It costs the full 5 coins, and only if the purchase can be completed: enough coins, room in the bag and a later chance to use it. Otherwise the wheel turns again within its group. Not chosen: B anything that Item spaces offer, which turns a disruptive outcome into a gift. C common and early shop items, on average worth more than 5.
- **Q386 A · Nothing possible, nothing happens.** The Trickster never changes to another group or a stand-in penalty. The shares within a group stay in proportion. The TV explains it with a short joke. Not chosen: B back two spaces, as in the study. C an outcome from another group, which could reward bad luck.
- **Q387 A · Reels run at 235 ms for each entry** and stop on exactly the one that shows when the player presses. The delay of the Wi-Fi doesn't count. A practised player will often hit what they aim for. Not chosen: B 145 ms, harder to read. C a random 0 to 2 entries more after the press, which takes control away.
- **Q388 A · The auction clock stops only for an empty team.** If a team has nobody connected, time stands still. The host can wait or go on, and then that team's last bid stands, or 0. One sleeping phone doesn't stop it. Not chosen: B stop for any missing player. C never stop.
- **Q389 C · Secret items stay secret when they change hands.** Everyone sees when an exchange is replaced. With two to four rounds left only a Time Capsule is useless, so looking into the bags would have told the room about it. Give an item, Swap bags and Mixed Bags therefore go only by public things: how many items there are, the room for them and who has another turn. Something useless may change hands. **This limits Q254 for forced exchanges of items that exist already.** Q254 stays as it is for shops, new rewards, Mystery Purchases, auction penalties and everything else. Not chosen: A look into the bags only when the receiving team has at most one turn left. B always look.

**Settled as engineering, from approved rules**

- Price Surge and Bounty aren't dealt when they can't matter any more. Every other punishment always can be.
- Auction penalties become coins also when no shop can be reached, a cap can't cost a step or nobody moves any more. They go only by what everyone can see.
- A press on a reel from the other side of a pause is refused, because another entry was showing then.
- Swapping all stars between teams with the same number is impossible, so another exchange is drawn. The draw follows the reel's own shares.
- The auction always runs its full 15 seconds, because ending early would show that everyone had bid.
- The Trickster's Reverse goes on along random arrows where the pawn's own path ends. Reverse Gear stops there.
- Nobody can pass items while a reel runs, so that a press never misses.
- None of the new spaces opens spectator betting.

The [reference](greybox-stage-5d/spaces.md) has the rest.

## Stage 5E · Q390 to Q398

Steve authorised a stage of its own for the last 11 spaces. The nine Events, how long they last, two at a time in a region, owners and refreshes were already approved (Q182–206, Q219). These were not:

- **Q390 A · The study's wheels.** The shares and amounts of Rounds 15 and 39 stay as they were. Roll again works once in a turn. A second one pays 5 coins. Not chosen: B more variety with fewer plain coins. C 8 and 15 coins instead of 5 and 10. **The wheel on screen must show the real shares.**
- **Q391 A · 5 coins instead.** When a wheel stops on something that can't happen, Lucky pays 5 coins and Unlucky takes up to 5, never into debt. The screens say so and why. Not chosen: B spin again, as at the Trickster. C nothing happens.
- **Q392 A · Shop prices for one visit.** Everything costs 3 coins less, or 3 more, at the team's next shop. It never adds up with another of its kind, opposite ones cancel, and it is only used up when the team really gets to shop. Not chosen: B only the next purchase. C 5 coins.
- **Q393 A · The study's Events.** Equal chances in each region, a toll of up to 3, a trap of up to 4, 3 coins off at the market, +2 for riders and 12 coins shared. Closed roads have to be clear, always leave a way round, and show in every route preview. **Look at the chances again after physical playtests.** Not chosen: B bigger tolls and traps. C fewer closed roads.
- **Q394 A · The market sells the West shop's shelf.** The same stock, one item for each pass, 3 coins off, at least 1 coin. It has to be quick, and look different from the West shop two steps on. Not chosen: B the shelf of a faraway shop. C only common items.
- **Q395 A · An Event that can't matter is drawn again** among the region's others that still can. If there are none, nothing happens and the TV says why. No coins instead. Not chosen: B 5 coins to that team.
- **Q396 A · Price changes add up:** the wheel's, the Loyalty Card's and the market's. Never below 0 coins, or 1 at the market. Not chosen: B only the best discount counts.
- **Q397 A · The wheel's price change works at the market too,** and is used up there if the team gets to buy. Not chosen: B it waits for a real shop.
- **Q398 A · The market counts as the next shop** for a team that has to miss one. Not chosen: B only real shops count.

**Steve's notes on Q396 to Q398**

- Work out the sum of all price changes first. Only then the lowest price applies.
- A Loyalty Card is never used up when it saves nothing.
- Show the final price and the real saving before anyone buys.
- A Boss penalty that makes a team miss a shop or market uses up only the penalty. Sales, surcharges and Loyalty Cards stay.
- A team that gets to shop but buys nothing has used up its price change.

**Settled as engineering, from approved rules.** Steve can still change any of them.

- The wheel spins by itself, as at the Trickster. Nobody presses anything.
- The same price change again, while one is waiting, is impossible under Q392 A. So it pays or costs 5 coins under Q391 A.
- An extra roll is a plain die. Bonuses, caps, Tripwires and items wait for the next ordinary roll.
- Shield, Insurance Policy and Rain Boots don't protect from the wheels, the toll or the trap.
- Coins from Lucky, tolls and the shared prize count as income for the awards (Q255).
- Walking backwards, a Gust, swaps, a Portal and the walkway don't pay a toll, spring the trap or visit the market.
- Detour picks among the roads open at that moment. With only one, it waits for the next fork.
- Losing half of 0 or 1 coins costs nothing and counts as possible.
- A free item from Lucky is drawn without the boost for teams that are behind, as in the study.
- What an impossible result says never tells what is in a bag.
- A press on **Roll** says which roll it is for, the ordinary one or the extra one. A late press for the first never uses up the second.
- Whether a shop or an Event can still matter is worked out from every way the next roll can go, as long as nothing before it can interfere. Otherwise the answer is rather yes.

The [reference](greybox-stage-5e/wheels-and-events.md) has the rest.

**Open.** Nothing in this stage.

## Stage 6A · Q399 to Q403

The [motion brief](plans/pre-stage-6-motion.md#decision-for-steve--q399) and the [Stage 6A plan](plans/stage-6a-minigame-architecture.md#questions-for-steve) have the examples, alternatives and objections.

**Decided by Steve**

- **Q399 A · Touch first, motion tested separately.** Friends scan today's link and play by touch. Browsers give no motion on that link. A link without warnings would need a domain, certificates and a change to the home network, before a single motion game has proved fair. Motion stays in the plan (Q306 C). A secure link waits until one game works fairly both ways. *Risk:* motion may keep slipping, and games made for touch may never feel right when tilted.

- **Q402 A · Tied winners share one win in the odds.** Steve approved it with the round engine. With N sides of which K win, each winner counts 1/K − 1/N and each loser −1/N. Four people who play for themselves: one winner gets +0.75, two winners +0.25 each, and the others −0.25. If all four tie, everyone gets 0, but it counts as played. A round without a winner says nothing about anybody. This adds to Q366 B, whose other rules stay, and never changes a prize. *Risk:* a tied win moves the odds less than it felt.

**Decided by Astra under Steve's delegation.** Steve hasn't confirmed these and can overrule each one. The round engine uses them now.

- **Q400 A · If nobody scores, nobody wins.** No coins, and the match goes on. Each game says itself when this applies.
- **Q401 A · A missing player keeps what they did.** If the host goes on without them, they miss the rest of the game but keep their score so far.
- **Q403 A · A game that breaks twice can end without a result.** The host can do this only after two recorded failures in the same round with a restart in between. It pays and counts nothing.

**Open.** Nothing in this stage.

## Board test with computer players

No product question came up, so there is no new number. The rules, prices, odds and prizes are untouched.

**Settled as engineering.** Steve can still change any of them.

- **It uses the test server of `game:play`,** with its own saves, and can't be reached from an ordinary match.
- **Tapping a seat replaces the wheel,** so that people can choose to sit together or apart. Getting ready, the opening dice and every turn stay.
- **A draft comes only if the command names it,** and then in every round for everyone, including the last. The TV says so and lists the rounds. *Alternative:* only one such round. That would hide the finale and make the wait for it longer.
- **Who plays for a team stays the ordinary draw,** so the test shows how often a person really gets to play.
- **Computer players are one balanced opponent** that goes for stars and takes chances only when behind. *Alternative:* levels or characters. The plan leaves those for later.
- **Three speeds change only how long they think.** Animations, timers and minigames stay as people will know them.
- **A saved match with other settings stops the command** instead of being put aside. *Alternative:* open a new match, as the ordinary server does. In a long test that could look as if the match were lost.

[How it works](board-playtest.md) has the rest.

The next unused number is Q404.
