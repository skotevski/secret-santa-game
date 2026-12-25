# Opposing loops and overpasses

[Open the local replay](replay.html) and compare the same turn across boards. In match 1, try 3A at turn 40. With the team split, player 5b has just claimed the second star. With everyone chasing the active star, that same player reaches it on turn 50.

S is the shared start. Every pawn reaches A after two steps. Follow the arrows and choose a direction at letters. Three parallel lines indicate an overpass. The crossing itself costs no extra step and offers no turn. The solid star is active and the outline is the preview.

## 3A · Bent loop

![Bent loop](3a.png)

The outside runs clockwise and the inner path runs the other way. The left side has a single bridge linking H to the western approach. At the right end players can come back through D and F for another pass. In the opening shown, the outside takes 13 steps to the active star and the inside takes 19 to the preview. Taking the outside past both takes 28 steps.

## 3B · Figure eight

![Figure eight](3b.png)

Here the two halves circulate in opposite directions. The long diagonals are the only way to change sides. A sends players towards either the active star in 12 steps from S or the preview in 13. A lucky roll could send a player past the preview before it activates. This version tests how much commitment a fork should demand. Taking the diagonal from A and then trying to get back to the initial active star costs 36 steps from A.

## 3C · Twin bridges

![Twin bridges](3c.png)

The outside makes three excursions along the top. Both ends let players cross back toward the star without making a full circuit. Starting positions are 13 steps from the active star and 24 from the preview. The longest shortest journey on this layout is 49 steps, so reaching a fork quickly can still leave a player far from the new destination.

## Simulated board turns

Averages over 1,000 matches per strategy on each board. Each match follows ten pawns on five teams for 20 rounds, giving 200 turns per match. The same seeds (1 to 1,000) generate the same die rolls and order of star indices on each layout. Each layout has eight possible star stops in different places. Comparisons include the effect of those placements.

| Layout | Spaces | Steps between forks | Forks per pawn, split | Stars per match, split | Stars per match, chase | Occupied spaces after round 10, split* |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3A | 81 | 4–10 | 9.6 | 12.4 | 8.1 | 9.08 |
| 3B | 65 | 3–10 | 10.8 | 14.8 | 9.8 | 8.93 |
| 3C | 92 | 6–10 | 8.5 | 11.2 | 6.7 | 9.17 |

*Mean number of distinct spaces containing at least one pawn at the end of rounds 11–20. The first round averaged 6.46 occupied spaces with split teams and 5.02 with everyone chasing, on every layout. Occupancy cannot measure near neighbours, legibility or whether the game is fun.

On 3A with split teams, 94.9% of other players encountered a fork in their next three turns after a star moved. The corresponding results were 94.8% on 3B and 94.2% on 3C. The check excludes moves in the last three rounds and counts forks when leaving them. Reaching a fork says nothing about how useful it is.

### Assumptions for this comparison

- Teams take consecutive turns with a six-sided die. In split mode each pair chooses the assignment that minimises combined distance to the two stars before the first teammate moves. In chase mode both pursue the active star. Players choose a shortest directed route, using the first listed path in a tie.
- Active stars are free and claimed on arrival, once per turn at most. The preview activates immediately and a new preview is drawn from the other six locations. A player passing a preview early must continue moving and retargets the active star. This early-arrival rule is provisional.
- All spaces are mutually reachable. The simulation checks paths, movement and star timing. Coin costs, items, moving connections, minigames and human decisions are outside this study. Every team uses the same policy in a match, so the results describe collective pacing, not a competitive advantage for one team.
