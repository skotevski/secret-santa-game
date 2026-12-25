# Board rules consistency review

Through Q249 · [Planning history](../board-design.md) · [Glossary](../../GLOSSARY.md) · [Team roles](board.html#rotation) · [Inventory](board.html#shops)

This review separates current decisions from older experiments. The questions at the end remain open. Production code is unchanged.

## Rules that now agree

| Situation | Resolution | Source in the design history |
| --- | --- | --- |
| Team composition | Two pawns, one move per team per round. Default odd group has a solo controller. Only 7 and 9 players can opt for a trio. | Rounds 35–37 |
| Inventory | Three slots on each pawn, including a solo team. Six per team. A trio shares those same two bags as controllers rotate. One active use per turn. Passive and reactive triggers are separate. | Q124–130, Q133–140, Q244 |
| Other-pawn effects | Relay Baton, Portal, Lucky and Unlucky partner effects, Crossed Wires and Borrowed Time target the other pawn. Retire the solo Portal shop jump, self-relay, rival swap and solo redraw. Inventory Purge removes one item per nonempty bag. | Q245 supersedes earlier solo rules |
| Personal attacks | The next controller of the targeted pawn gets the decision outside its turn. A personal defence uses that pawn's bag. A shared coin or star defence resolves once, saving the item if the five-second timer expires. Boss penalties bypass defence. | Q150–157, Q246 |
| Opening order | Two dice per team count. Solo rolls twice. Mark two trio members at random before rolling. All three roll and rank for controller order. Draw internal ties randomly. Tied team totals use a coin toss for two and a random order for more. | Q216, Q218, Q247 |
| Duels | A trio initiating a team Duel sends the current and following controllers. A challenged trio sends its next two in rotation. Any solo involvement forces 1v1. Each uninvolved person can bet independently from the same team wallet. Reservations cannot exceed available funds. | Rounds 16–19, Q248 |
| Nominations | Any member of the first selected team may stop Chance reel three. Any member may represent their team in sudden death. The landing team has no mandatory role in the exchange. Impossible exchanges use an eligible ordinary replacement between the same two teams. | Q209, Q249 |
| Stars | Resolve an exact landing effect once before the purchase check. An ordinary pass skips the landing effect. Buyers may buy successive new stars along one walk. Active Portal and Switcheroo arrivals get immediate offers, displaced or early arrivals wait for that pawn's next turn if the same star remains. Platform rotation does not create an offer. Gust triggers none. | Rounds 8, 22–23, 29 |
| Timers | One round means one turn per team followed by a scheduled minigame. The same pawn returns every two rounds. Stock refreshes every four. Time Capsule pays the team four rounds after use, regardless of controller. Price Surge ends after four full trips or a sale. Local market and route effects last 2 rounds, Lucky and trap 4, toll 6. Two live effects per region. | Q213, Q219–224 |
| Closing rounds | For the final six rounds only base Blue and Red double. At base three, Payday pays 12 on Blue, Rain Boots cancels Red. Eligible casino visits use 12%, 15%, 18% in consecutive pairs of rounds. Star vault win odds do not change. | Q223, Q238–239 |
| Debt | Ordinary losses, including Boss fines, do not create or deepen debt. Duel losses and casino credit can. Trial floor −10. At zero no casino wager. Below zero one credit wager per debt episode while above the floor. Wallet exchanges leave debt with its team. Final scores use signed balances. | Rounds 19, 26, 29, Q227 |
| Finale | Everyone plays the last scheduled game for a trial 50% premium. One full prize and victory per winning team. Only scheduled games count for Minigame Champion. Then secret bonus stars, stars first, actual coins second, and one chosen representative per tied first-place team for sudden death. | Q229–243, Q249 |

## Cases checked

* **Trio turns.** A1, B2, C1, A2, B1, C2. After A moves pawn 1, C defends it and B defends pawn 2. A team Duel initiated on A's turn uses A and B. A challenge after that turn uses B and C. A, B and C remain eligible for nomination. A four-round deposit from A1 matures on B1. Historical references to the same person collecting it only apply to pairs and solos.
* **Space references.** Use layout C, Events at p19, fork C and the rotating platform. The agreed Boss location p37 is east on the outer path. Several later trial descriptions incorrectly call it western. The scripts use p37. Do not move it based on the caption.
* **Last rotation.** If the first team moves in round 40, the other teams still have a turn. Testing only the round number can wrongly cancel a punishment that still has a target. A delayed effect on a particular pawn must check that pawn's remaining moves.
* **Award shortages.** Six categories are available. A nonpositive score does not qualify. If nobody wins a Duel and nobody leaves the casino with a positive aggregate profit, only four categories may be available. Drawing lots between ties cannot fill categories with no achievement.

### Award availability

Each cell counts matches that could not fill the host's request out of 1,000. Every match could grant the default three awards in these trials.

| Teams | 10 rounds, 4 requested | 10 rounds, 5 requested | 40 rounds, 4 requested | 40 rounds, 5 requested |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 158 | 582 | 0 | 73 |
| 3 | 56 | 405 | 0 | 24 |
| 4 | 20 | 248 | 0 | 6 |
| 5 | 18 | 172 | 0 | 3 |

Run `node docs/round-38/review.cjs` inside the design worktree. [Raw counts](results.jsonl) include empty categories in order of High Roller, Casino Ace, Top Earner, Best Round, Minigame Champion and Duelist. Seeds 1–1,000, all pairs, 2–5 teams, 10 or 40 rounds, layout C, p37, 15 starting coins and star price, +2 per purchase, four-step preview, casino detours, double coins for six rounds and a random team win worth 4 per round, 6 in the finale. This is an eligibility test. Active powers, shopping, full encounter consequences, real minigame results and human strategy are absent. Treat the percentages as scenario-specific.

## Open decisions, recommended rules only

| Question | Collision | Recommended resolution |
| --- | --- | --- |
| Q250 | Two controllers can send items. A full recipient bag requires discarding. | Active controller manages the moving pawn. The next controller of the other pawn manages that bag. The recipient decides which item to discard or declines. Solo controls both. Free slots still accept automatically. |
| Q251 | Relay Baton or an item can add movement to a roll restricted to 1–3. | Roll or replace dice first, apply step bonuses and penalties, then enforce the 1–3 restriction last. Minimum one. An unused bonus does not carry over. |
| Q252 | Boss Shuffle and Moving Walkway can place a pawn on a star outside ordinary movement. | For these two mass effects, check at the start of each affected pawn's next turn if it still occupies that same active star. No landing effect, no reservation. Leave active voluntary teleports, swaps and Gust unchanged. |
| Q253 | A second Price Surge can occur before the first expires. Casino and Duel stakes scale with price. | Refresh four rounds without stacking. Double only the star purchase cost. Keep other wagers indexed to the ordinary price. Sale ends the effect and adds the normal increment to the ordinary price. |
| Q254 | An effect that needs a future action can arrive after the last eligible turn. | Check the actual remaining turn order. Apply to eligible targets only. On zero targets, redraw a usable outcome or stake of the same type. Preserve existing explicit conversions, such as the Boss Auction fine, and do not offer unusable voluntary purchases. |
| Q255 | Refunds, returned deposits and balance swaps can inflate earnings awards. | Count actual new income. A 15-coin Time Capsule payout returns a five-coin deposit and earns ten. Its original item price is spending. Exclude refunds. Count only the positive change from each exchange or redistribution. |
| Q256 | Fewer qualifying achievements than requested stars. | Treat the setting as a maximum. Keep replacements and tie draws. Stop when all positive, unused achievements are exhausted. |

## Scope of verification

The new snapshot exercises pawn inventories, solo partner effects, rotating controller rights, awards and scheduling. The board replay still models five pairs. The shop, powers, Chance, auction and wheel use isolated samples. The role preview explains phone authority without networking or device enforcement. The historical studies are preserved for comparison. This review does not freeze economy constants, certify live match duration or design actual minigames.
