# Milestone 1 · Complete

[Findings and Q366](STAGE-7.md) · [Tables](STAGE-7-TABLES.md) · [Original audit](README.md) · [Roadmap](../roadmap.md#1-integrated-simulation-and-balance)

**Accepted against Q338–340.** Q366 B was approved after the study for the first playable test. One match now runs from seeded opening order through the final standings. Q365 B is the only new scoring decision. Stage 6 remains reproducible as version 39.6. Version 39.7 selects B explicitly with `competition.stage7: true` and an empty `competition.lab` for the isolated case. The combined trial adds optional experiments. No greybox, production, minigame prototype or artwork changes are included.

## Coverage and reuse

| Evidence | Deterministic rules to carry forward | Simulation or integration boundary |
| --- | --- | --- |
| [Stage 1](STAGE-1.md) · [Tests](stage1.test.cjs) | Q250 controller and bag rights, shared cash, private holds, edit and release, duplicate protection, debt episodes, Q255 principal and fresh receipts, named random streams | Seeded roster, scripted decisions and a match log stand in for connected devices |
| [Stage 2](STAGE-2.md) · [Tests](stage2.test.cjs) | Q251 roll order and caps, Q252 delayed mass movement offers, Q253 price and four-circuit clock, Q254 remaining turns, board rotations, locks, star activation and landing precedence | Route choice, detours and willingness to buy are policies |
| [Stage 3](STAGE-3.md) · [Tests](stage3.test.cjs) | Stock, bags, item use, defence, transfers, delayed effects, privacy and legal targets | Bot spending and target selection, catalogue probabilities and simulated information use |
| [Stage 4](STAGE-4.md) · [Tests](stage4.test.cjs) | Solo, Duel, Star Challenge, Boss, Trickster, Chance, auction, casino, credit, spectator eligibility, deadlines, reservations and single settlement | Scripted times, contest success probabilities, auction and wagering behaviour |
| [Stage 5](STAGE-5.md) · [Tests](stage5.test.cjs) | Team prize deduplication, finale, standings, Q256 positive supply, unique categories, tie handling, sudden death | Numbered minigames, nominations and simulated winners |
| [Stage 6](STAGE-6.md) · [Tests](stage6.test.cjs) | Transfer reconciliation, debt floor and cancellation checks, isolated betting quotes and clock calculations | Skill profiles, pressure tactics, pace and assumed human engagement |
| [Stage 7](STAGE-7.md) · [Tests](stage7.test.cjs) | Q365 B earnings filter at award calculation only, versioned replay and threshold tests | Team scoring mix, wait priority, history weights, forecast reversal, alternative rounding, timing and +1 trial |

The [original Q250–256 cases](README.md#q250256-acceptance-cases) describe the pre-decision audit. Q365 supersedes Q255 only for casino, credit and free ticket proceeds in Top Earner and Best Round. Keep the raw ledger for reconciliation. Use the two award rankings from [competition.cjs](competition.cjs) for the ceremony. Do not read unfiltered ledger earnings as the final award values.

Extract pure transitions and validators from [foundation](foundation.cjs), [board](board.cjs), [inventory](inventory.cjs), [powers](powers.cjs), [encounters](encounters.cjs), [markets](markets.cjs) and [competition](competition.cjs) with the tests alongside. [Match](match.cjs) still interleaves bot choices with settlement. [Historical helpers](historical.cjs) load the preserved browser study. Replace that dependency with tested standalone rules before production. Keep [policy](policy.cjs), [skill assumptions](trial.cjs), [timing](timing.cjs) and study runners outside the authoritative engine.

## Integrity and reproduction

Node v26.0.0 on codex/board-design. From the worktree root in Bash or zsh, run the following to compare saved outputs without overwriting them. The [Stage 6 commands](STAGE-6-METHODS.md) cover all eight baseline files and their table. All eight reproduced, as did Round 38's eight rows and the seven files below. The complete suite passed 83 tests including nine new cases.

```sh
cd docs/round-39
set -eo pipefail
node --version
node --test stage*.test.cjs
node ../round-38/review.cjs | diff -q ../round-38/results.jsonl -
node seventh.cjs casino | diff -q stage7-casino.jsonl -
node seventh.cjs pricing | diff -q stage7-pricing.jsonl -
node forecast-check.cjs | diff -q stage7-forecast.jsonl -
node integrated.cjs fair | diff -q stage7-fair.jsonl -
node uneven.cjs | diff -q stage7-uneven.jsonl -
node integrated.cjs presets | diff -q stage7-presets.jsonl -
node integrated.cjs mixed | diff -q stage7-mixed.jsonl -
node stage7-tables.cjs | diff -q STAGE-7-TABLES.md -
```

| Study | Inclusive seeds | Match runs | Design |
| --- | --- | ---: | --- |
| Casino | 1901–2000 | 21,600 | 12 layouts × 100 × 3 lengths × 6 policies, three-award Stage 6 rescore and B at 0–5 |
| Pricing | 2001–2100 | 32,400 | 12 × 100 × 9 models × 3 betting policies, 40 rounds |
| Equal skill | 2101–2500 | 24,000 | 12 × 400 × 5 cumulative changes, 40 rounds |
| Presets | 2501–2600 | 7,200 | 12 × 100 × 6 presets, same play timed twice |
| Mixed | 2601–2650 | 28,800 | 12 × 50 × 8 strategy rotations × 3 lengths × 2 arms |
| Held-out forecast | 2701–2800 | 2,400 | 12 × 100 × stable or reversed skills, seven prices scored on the same outcomes |
| Uneven confirmation | 3001–4000 | 12,000 | 9 and 11 with solo or trio × 1,000 × 3 formats, 40 rounds |

Total 128,400 includes repeated controls and excludes extra verification replays and rescoring. Each line is one roster. All lengths use +2 except reduced. The ten, forty and sixty round comparisons share seeds. [Setup](trials.cjs) uses a separate roster draw for the focus and six skill profiles. Every sample checks wallet bounds, released holds, round closure, bag size, scheduled prizes, Duel counts and finale attendance. Representative first seeds round-trip settings and draws through JSON, comparing frames, ledger, pawns, encounter history, predictions and championship. The paired mixed runs check the dice stream. The integrated studies independently reconstruct cash, fresh receipts and Top Earner from postings and check debt onset and credit. The casino study verifies B against Stage 6's separate calculation for every game and compares full frames and ledger on the first seed of each cell. Award caps rescore completed play without strategy adaptation.

The [table generator](stage7-tables.cjs) pools counts and groups paired differences by root seed. Margins are 1.96 sample standard errors across seed averages. No adjustment for multiple comparisons. At 400 independent games per roster a single share near 20% has a rough ±4 point margin. Mixed rotations reuse the same roster and skills. A bettor or casino label can correlate with team count and seat. Threshold shoppers choose when to bet, so comparisons reflect different exposures. Profile returns are descriptive. The forecast comparison holds outcomes fixed and averages within seed for its paired differences.

### Replay a long session

From docs/round-39, replay the longest standard preset in the eleven-person solo sample. The clock is 6,948 seconds, winner index 1. The final argument enables the saved-record replay check.

```sh
node -e "const {sample,candidate}=require('./seventh.cjs'),{setup}=require('./trials.cjs'),{measure,timeline}=require('./timing.cjs'); const r=sample(setup({players:11,trio:false},2540),40,candidate,'balanced',true,true); console.log(r.record.version,measure(timeline(r),11).clock,r.competition.winner,r.book.cash)"
```

The [Stage 6 replay](STAGE-6-METHODS.md) covers repeated all-ins. Check arithmetic and display size before enabling extreme wagers on devices.

## Experiment assumptions

- **Casino.** Normal seeks when short and takes eligible detours. Avoid bypasses voluntary visits. Pass takes detours without seeking. Rescue enters only when short. Large keeps normal routing and uses the largest affordable preset. Chase seeks while cumulative casino and credit stakes are below three ordinary star prices and can make three large bets per visit. Against gives the focus normal play against large bettors. Mixed rotates the six policies across teams. Immediate credit remains independent of physical access.
- **Participation.** The combined [candidate](seventh.cjs) uses more team scoring, automatic priority after two missed rounds with random ties and small performance quotes. A complete representative pool has six nominations and six automatic slots. Partial pools vary. The team-only diagnostic retains representatives. Side weight uses mean simulated ability. The mixed study gives both arms identical starting roles, casino assignments and betting styles, and rotates all eight board strategies through every team.
- **Forecast.** Duel starts at 50%, Solo at 60% or 35% for hard. Each completed result contributes win indicator minus expected share. Overall and category totals are each divided by weighted appearances plus eight. The rating is exp(strength × (1.5 × overall + 2 × category)). Scale the base odds by the ratio of mean lineup ratings. Opponent rating is one in Solo. Light uses strength 0.2 and moderate 0.5. Both ignore luck, require two weighted category results and weight shared games by one third. Six thirds meet the threshold within floating-point tolerance. Immediate removes the minimum. Individual and equalWeight use shared weights zero and one. Original uses Stage 6's stronger estimator. The changing trial inverts non-luck ability after round 20. Only evaluation sees hidden probabilities.
- **Payouts.** Use reciprocal probabilities capped at 3×. Random bettors use ordinary edits. Favourite follows the model's stronger side. Late tries one unit per eligible focus member in the last three milliseconds if a main payout reaches 2.25×. Whole coins round at lock. RandomRound instead takes the floor after adding a uniform draw from its own stream. The optional third outcome remains separate. Fixed opening prices never read the pool. The evidence does not estimate real latency, collusion or strategic changes in effort.
- **Clock.** Use the [Q291 assumptions](STAGE-6-METHODS.md) and [isolated sensitivities](STAGE-6-TABLES.md) from Stage 6. Five minutes for selection, teaching and roll-off, 12 seconds per move plus two for handoff, actual event prompts, 50 seconds per scheduled game and 15 seconds of interruptions every 20 moves. Include ceremony and sudden death. Slow adds five seconds per move, takes the full five-second handoff, adds five to ready-up and 15 to play, and triples interruptions. Exclude joining and voluntary breaks. Required actions and accepted bets are proxies for attention.

## Provisional defaults and review gate

Retain 15 starting coins, 15 first star, +2 rise, shop and item settings, existing casino stakes and payouts, −10 floor and one credit per debt episode. Keep 4/6 scheduled prizes, one payment per winning team, 60/40 participation, 40 rounds and three awards as controls. Apply Q365 B. Keep live prices as the historical control. Use Q366 B for the playable trial. Trial the roster-specific lengths, team mix and automatic wait priority separately from approved rules.

The [greybox requirements](../roadmap.md#2-playable-greybox) call for a playable board and phone session. First rehearse four people in two pairs for ten rounds. Measure actual teaching, turns, handoffs, readiness, play, interruptions and time between individual decisions. Ask players to locate the star, explain casino earnings and awards, describe repeated targeting and identify the locked payout. Track shops passed, rare stock displayed, choices declined, affordability and why players watched or disengaged. Revisit uneven-team scoring with real games. Eleven remains simulation coverage only.

Before inviting friends, exercise authorised phone views, joining, reconnect, spectator versus participant disconnects, pause, restart during a pending choice and exactly-once recovery. Seeded simulation replay cannot establish network reliability, privacy on devices, real skill balance or enjoyment. The [Milestone 2 stages](../roadmap.md#approved-greybox-stages) are approved. Stage 1 can begin. Save fine tuning for observed play.
