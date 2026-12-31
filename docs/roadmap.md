# A game night with friends

**Approved through Q403 · Milestone 1 complete.** The first release remains a laptop-hosted game for 3–10 friends. The [Milestone 2 stages](#approved-greybox-stages) are approved. Stages 1 to 5E are merged, with physical testing of Stages 3 to 5E outstanding. Of Stage 6A, the [minigame kit](handoff.md#stage-6a--minigame-kit--merged) the [round engine](handoff.md#stage-6a--round-engine--merged), the [screens and `game:play`](handoff.md#stage-6a--minigame-screens-and-gameplay--merged) and a first draft game are merged. The [board test with computer players](handoff.md#board-test-with-computer-players--built-awaiting-review) awaits independent review.

**The aim** — Make the race for one active star easy to follow from the couch. Give teammates reasons to plan together, take risks and laugh about the consequences. A team that falls behind should still have a reason to care. Aim for 90 minutes from team selection to results, with two hours at the upper end.

| Order | What unlocks the next step |
| --- | --- |
| 1 · Integrated simulation · **Complete** | [Round 39 evidence](round-39/MILESTONE-1.md). Reproducible evidence on interacting rules, fairness, pace and provisional defaults. |
| 2 · Playable greybox | A whole match on the laptop, TV and phones with 3–5 playable prototype minigames and working recovery. |
| 2A · First friends’ test | Four people in two pairs finish a shortened match. Review what held their attention and fix the biggest problems. |
| 3 · Minigames and encounters | Contributors can add games independently. Aim for 30 polished scheduled games, with all temporary contest results replaced. |
| 4 · Artwork and presentation | Validate a representative sample from the couch, then apply the approved direction across the game. |
| 5 · Release polish | Run the full-length four-player session on the near-finished game. Check all legal rosters automatically and stress-test beyond ten connections. |

[Milestones and checks](#development-roadmap) · [Party-ready decisions](#party-ready-scope) · [Optional improvements](#optional-improvements-and-exclusions) · [Approved stages](#approved-greybox-stages)

## What a successful night feels like

| Decision | Why it matters | What to look for at the first friends’ playtest |
| --- | --- | --- |
| Q257 D · Shared fun comes first | Friends should care who wins, make clever plays together and laugh about ridiculous turns of fortune. When those goals conflict, prioritise everyone enjoying the evening. | Ask players from different teams which moment they would retell. Listen for a plan they made together, a risk that got the room reacting and stories from people who lost. |
| Q258 B · The main event with breathing room | People should be able to talk or grab a drink between big moments and pick up the race again easily. Quiet stretches can be welcome. | After a conversation, can someone spot the active star, say whose move it is and recognise when they are needed? Record missed prompts and requests for a recap separately from relaxed conversation. |
| Q259 D · A reason to care from last place | A trailing team should have credible comeback opportunities, ways to influence rivals and smaller victories worth celebrating. Protect the value of an earned lead. | With about 25 minutes left, ask the trailing team what they are playing for and what they could still change. After the result, ask both leaders and challengers which decisions mattered and whether the finish felt earned. |

These observations are proposed ways to test the vision. The decisions leave the board rules intact.

## What we already know

- **The room** — 3–10 friends on the same Wi-Fi, many playing for the first time. One laptop runs the game, one TV shows the shared action and each person uses a phone.
- **The race** — Anyone on the couch should be able to point to the one active star and explain a route to it. Teams collect stars over the match. Two alternating pawns and a shared wallet give teammates reasons to plan together and take risks. A round gives each team one turn, then ends with a scheduled minigame.
- **The evening** — Aim for about 90 minutes, with two hours at the upper end. The 40-round default is a trial. At five teams that means 200 moves and 40 scheduled games. Five extra seconds per move adds 16 minutes 40 seconds. The [earlier timing study](handoff.md#findings-worth-preserving) estimated 92 or 118 minutes depending on assumed pace. Neither estimate measures first-time players.

Use the [planning handoff](handoff.md), [glossary](../GLOSSARY.md) and [board decisions](board-design.md) for rules. Keep earlier studies intact. Bring a settled rule back to Steve only if a new conflict needs a decision.

## Starting point

| Evidence | What it establishes |
| --- | --- |
| [Laptop server](../src/server/room.ts) and [engine](../src/engine/game.ts) | The server runs a complete short game, checks whose turn it is, restores seats and replays a saved room after a restart. The 12-space loop gives each person a move every round. The current [settings](../src/shared/config.ts) allow 1–10 rounds, default three. |
| [Shared TV](../src/client/HostApp.tsx) and [phones](../src/client/PhoneApp.tsx) | Friends can join by QR, form teams, roll for order, move, buy or pass on a star, play two placeholder minigames and see standings. The TV has animations, audio and host controls. Phones can inspect the board and the active player can steer the TV view. Items are an empty tab. |
| [Browser match](../e2e/full-match.spec.ts), [reconnect checks](../e2e/recovery.spec.ts) and [restart checks](../tests/persistence.test.ts) | Existing coverage includes ten browser seats with altered timings, interrupted turns and restored timers. The earlier review at 0cfdbb6 found obstructed host controls, small TV text and team cards covering the board at 720p. Real devices, phone sleep, couch viewing and a full evening still need testing. |
| [Round 38](round-38/consistency.md) | The 84-space board, controller rotation, shops, encounters, bets and awards have been explored in separate previews or partial simulations. They do not yet run together as a networked match. The last seven decisions postdate this experiment. |

## Development roadmap

**Q337 D · Agreed order.** Integrated simulation → playable greybox → first friends’ playtest as soon as a full match works → minigames and encounters → artwork and presentation → broader testing and release polish. Allow small early technical or creative experiments when they resolve a specific risk. Carry accessibility, recovery, networking and performance through development. This sequence applies after roadmap review.

### 1. Integrated simulation and balance

**Complete · Round 39.** All seven stages are accepted. The [completion report](round-39/MILESTONE-1.md) maps the rules and replay checks. [Stage 7](round-39/STAGE-7.md) compared 128,400 simulated matches across 12 layouts. Both eleven-player arrangements remain simulation cases. The approved release range is unchanged.

**Q338 C · Coverage.** Settle every agreed board rule and interaction in one match state. Model unresolved skill contests with clearly labelled probabilities. Keep the distinction between decisions, opportunities and successful outcomes visible in the results.

**Q339 C · Reuse.** Aim to share deterministic rules with the eventual multiplayer engine. Keep bot strategies, analysis and experiment controls separate. Preserve the historical experiments and document which rules are reusable.

**Q340 D · Completion checks**

- Reproduce a historical baseline. Map each settled rule to coverage and verify Q250–256. Replay the same settings, seed and inputs to the same outcome. Check independent random sequences, controller rights, wallet reservations, timers and single settlement.
- Compare strategies across 3–10 players, both legal configurations for seven and nine, and short, default and long matches. Report first-place share by seat and roster, affordability, debt recovery, comebacks, encounter access and any repeatable exploit. Include sample sizes, uncertainty and replayable outliers.
- Estimate duration and idle time using the Q291 window. Show sensitivity to turn length, five-second handoffs, interruptions, ready-up and minigame duration. Identify what human testing must measure.
- Deliver reproducible commands, findings, provisional defaults and a list of unresolved risks for the greybox. Bring any conflict with settled rules to Steve. Save fine tuning for observed play.

**Outcome.** Selective shopping and saving both competed well. Keep the current economy for human testing. Short matches remain sensitive to awards and uneven teams still need observation. Preserve Stage 6 as the comparison.

- **Q365 B · Casino earnings.** Exclude casino, credit and free casino ticket proceeds from Top Earner and Best Round. Keep wallet settlement, both casino awards and spectator profits under the [current rules](handoff.md#finale).
- **Q366 B · Spectator odds.** For the first playable test, fix odds at opening using difficulty and a small adjustment for prior public performance. Keep the existing private editing window. [Pricing details](handoff.md#casino-debt-and-side-contests).

### 2. Playable greybox

**Priority and dependencies** — First playable match after milestone 1. Use its tested rules, provisional defaults and risk findings. Prepare the prototype minigames alongside the board so the friends’ session can follow immediately.

- **Q341 C · Complete board rules.** Play from joining through standings, including shops, powers, encounters, awards and sudden death. Allow temporary representations for unfinished skill challenges. Keep the real choices, stakes and consequences.
- **Q342 D · Two uses for minigames.** Allow automated results to speed development checks. Give friends 3–5 simple, playable prototypes representing different skills and participation formats. Leave Tap Frenzy and Number Guess untouched. Record which contests still use temporary outcomes.
- **Q343 B · Readable prototype.** Use a clear schematic board, distinct pawns, basic movement animation and camera tracking, and functional phones. Check from the couch that newcomers can identify the active star and follow a route. Save finished artwork for milestone 4.
- **Q344 A · Required before inviting friends.** QR joining, the manual team wheel, real phone controllers, automatic reconnects, host pause and resume, seeded crash recovery, basic connection monitoring and minigame interruption handling.
- **Can wait until after the first test** — Replacement phone transfers, late spectators, cellular evaluation, one-click launch, personalised profiles and avatars. Use temporary identities. These deferrals apply to the greybox only.

**Developer tools · Q355 first increment** — Use a starter template, short guide and standalone testing for the 3–5 prototypes. Let their different formats inform the shared controls and testing tools in milestone 3. The [template, generator and standalone tester](minigame-kit.md) exist.

**Completion checks** — Finish a match on the laptop, TV and real phones without editing state by hand. Check that phones show only authorised information and agree with the TV on public results. Exercise each Q344 requirement in a rehearsal. Disconnect a spectator and then a participant during a live contest. Verify only the latter pauses play. Restart the server during a pending decision and confirm the host sees a paused recovery with the same pending choice and no duplicate settlement.

**Early device checks** — Compare connection health before and during play. Try motion input on real iPhones and Android phones with the actual join flow. Record permission prompts and behaviour when access is declined or unavailable. Under Q370 A, use `--https` for the motion part.

**Open** — Which prototypes best test the range of controls and participation? Which temporary encounter outcomes might distort the first session’s timing?

### 2A. First friends’ playtest

**Priority and dependencies** — Run as soon as the Q341–344 greybox is playable. Do not wait for the full catalogue or finished art.

- **Q358 supersedes Q345 · Four people only.** Plan all human sessions with two complete pairs. Include first-timers where possible. The game still supports 3–10 people.
- **Q346 D, scheduled by Q363 B · Short session first.** Play a shortened match through the finale. Start with ten rounds for four people in two pairs, replacing the earlier 20–25 round planning estimate. Flag games with no star purchase and ask whether awards outweighed board decisions. Check the flow and flag distortion from repeating 3–5 prototypes. Reserve the full recommended-length session for milestone 5. The short session cannot validate the 90-minute target.
- **Q347 D · Evidence.** Combine automatic timing and gameplay statistics, live observation, a short optional phone questionnaire and a group conversation. Gather reactions from trailing teams as well as winners. Keep the host free to play.
- **Q348 C · Review.** Hold a dedicated review after the first session. Prioritise findings by effect on play, address significant problems and repeat the affected greybox checks where needed. Bring evidence of conflicts with settled rules to Steve before altering those rules.

**Completion checks**

1. Record time from team selection through results, excluding voluntary breaks. Break down turns, ready-up, contests and transitions. Count missed prompts, requests for help, host interventions and interruptions.
2. Observe whether first-timers can explain the race, teammates plan together, players take voluntary risks and trailing teams stay involved. Note when attention drifts and what gets people laughing or cheering. Use the Q257–259 prompts. Ask who would play again and why.
3. Compare phase timings to the model. Record temporary outcomes and prototype repetition. Leave a ranked list of issues, fixes to recheck and findings for milestone 3. Preserve the notes for comparison in milestone 5.

**Open** — Which simulated assumptions fail in the room? Which issues persist after revisions? Distinguish a problem with the board from one caused by the limited prototype collection.

### 3. Minigames and encounters

**Priority and dependencies** — Begin with the Q348 review, working device controls and the Q295–306 catalogue goals. Keep a path for contributors to add games before scaling production.

- **Q349 C with D · Plan the catalogue, then work in batches.** Map skills, formats and roster coverage first. Develop roughly 4–6 games at a time. Prototype uncertain concepts before committing to production.
- **Q349 · Developer experience.** Other developers should be able to create, test and add a game to the roster independently. The existing [engine interface](../src/engine/minigames/types.ts) separates game logic from board phases. The [engine registry](../src/engine/minigames/registry.ts) and [client registry](../src/client/minigames/index.tsx) currently require matching IDs.
- **Q350 C · Evaluate prototypes individually.** Improve the ones friends enjoyed and replace weak ones. Record the decision for each of the 3–5 prototypes.
- **Q351 C · Completion.** Deliver a varied, accessible and technically reliable collection. Replace all temporary encounter outcomes with playable contests. Final art and audio follow in milestone 4.

**Completion checks** — Check that newcomers can identify who plays, what to do and how results affect the race. Use automated schedules across supported rosters to record distinct games, repeat gaps, individual appearances and consecutive games missed. Compare selections and nominations for solo teams, pairs and trios. Use prototype feedback and short standalone checks to refine batches. Confirm pacing and enjoyment in the milestone 5 session. Verify touch alternatives against motion controls and test interruption, restart and single settlement.

**Open** — What evidence establishes comparable difficulty for motion and touch? Which group sizes lack variety after exclusions?

#### Minigame development kit · before scaling production

- **Q354 B · One folder per game.** Keep its logic, TV presentation, phone controls, configuration, assets and tests together. Keep private engine logic out of the files sent to phones.
- **Q355 A · Incremental delivery.** Complete the greybox tools before scaling up batches. Provide a starter generator, documentation, reusable control and presentation components, automatic registration, standalone launch, simulated participants, direct real-phone testing, automatic configuration, scoring and compatibility checks, and examples of different formats.
- **Q356 A · Shared responsibilities.** The framework selects players and teams, manages connections, reconnection, ready-up, countdowns, clock synchronisation, pause, restart and seeded randomness. It applies rewards once, presents results, respects accessibility preferences and records match statistics.
- **Q356 A · Game responsibilities.** The contributor defines mechanics, interactions, practice, scoring, winners, distinctive visuals and sounds, alternative controls, result details and game-specific statistics.
- **Q357 D · Acceptance.** Review the guide and run the examples. Build several games internally using the kit. Then give an independent developer or coding agent only the documentation. Verify they can create a game, run it standalone, test it and see it automatically registered and playable in the match roster without core engine changes or coaching. Record any stumbling blocks and update the kit.

### 4. Artwork and presentation

**Priority and dependencies** — Use greybox readability findings, proven controls and the Q312–316 minimums. Validate the sample before full production.

- **Q352 D · Choose a direction.** Compare visual alternatives, select one, document its style guide and validate it in a playable sample on a real TV.
- **Q353 C · Representative sample.** Show a board section with several personalised characters, compact scores and TV information, a roll, movement and camera tracking, a fork or other decision, a star purchase and celebration, and one special encounter. Include the matching phone controls, music and sound effects. Present one complete minigame through results.

**Sample checks** — From the couch, locate the active star in the overview, follow a move and explain a score change with sound off. Check a busy scene at 720p and 1080p, reduced motion and conversation over the audio. Record revisions before expanding across the game.

**Proposed completion check** — Apply the approved direction across the journey from lobby through rematch. Time the closing sequence and winner reveal, and check that players can explain the outcome after the ceremony (Q307–310).

**Open** — Which visual direction and assets pass the sample review? What presentation issues would block wider production?

### 5. Broader playtesting and release polish

**Q361 A · Release audience.** Steve can confidently host friends on his own laptop. Independent installation by other hosts, public distribution and commercial packaging are outside this release.

**Priority and dependencies** — Check the complete experience after the greybox review, final minigame collection and presentation pass. Include the one-click launcher, host controls, recovery tools and player profiles deferred from the first friends’ test.

**Q358 and Q359 · Coverage.** Plan for four people in two pairs. Target one or two complete matches. Readiness depends on meeting the criteria below, regardless of match count. Recheck failures after fixes. Use automated coverage and balance studies for other supported rosters. Record the limits of that evidence for solo and trio experiences, large-group downtime and real Wi-Fi load.

**Q362 C · Connectivity evidence.** Test four physical phones on local Wi-Fi. Separately run ten simultaneous automated controllers and stress tests above ten connections with representative bursts of real-time input. Exercise legal rosters from 3–10, including both arrangements for seven and nine. Use extra connections only for load testing. Record disconnects, input delays, duplicate or missing actions, recoveries and warnings. Ten simultaneous physical phones remain unverified until a real gathering. Automated tests cannot establish radio conditions or human engagement at that size.

**Q363 B · Full session.** Use the near-finished build for the second four-player session. Launch from scratch, play the recommended standard length, time the Q291 window and try a rematch. Compare phase timings and recurring issues with the shortened greybox session. Account for players learning the game between sessions. Keep interruption drills separate from the normal timing run.

**Q360 A · Release criteria** — Record a result and supporting evidence for each area. Refine thresholds using observed play. Keep human observations, estimates and automated checks separate.

| Area | What to verify |
| --- | --- |
| Reliability and recovery | Complete matches without lost progress, deadlocks or unrecoverable crashes. Interrupt a turn and minigame, restart the server and verify decisions, balances and timers. A restarted contest settles once. |
| Connectivity | Use Q362 in place of the original ten-device requirement. Four phones and the ten-client run finish without persistent input loss or a stalled contest. Record where overload begins if observed. Check warnings under degraded conditions and evaluate cellular fallback before deciding on inclusion. |
| Pacing | Standard matches approach 90 minutes and stay within two hours using the Q291 clock. Report each timed match separately. |
| Onboarding and clarity | New players play independently after teaching and can identify the star, active player and standings from the couch. |
| Enjoyment and teamwork | Observe teammates planning together and trailing players staying involved. Ask both teams if they would play again and why. |
| Minigames and fairness | Verify accessible controls, variety and acceptable repeat gaps. Investigate dominant strategies and roster disadvantages across simulated configurations. |
| Presentation | Check the finished art, animations, sound and feedback throughout play. Both teams can explain who won and why. |
| Hosting | Launch in one click and host an evening without routine technical intervention. Verify rematch and recovery controls. |

**Open** — Do measured delays justify a cellular option? Which release criteria need another check after fixes? Record remaining uncertainties for untested group sizes before Steve decides whether to host.

## Party-ready scope

### Hosting essentials

| Decision | Reason | Party-ready check |
| --- | --- | --- |
| Q260 C · Playing or dedicated host | Hosting should fit around playing with friends. | A host completes a match as a regular player. A dedicated host can also run the game without occupying a seat or affecting team sizes. |
| Q261 B · Mostly automatic progression | Let people read instructions and celebrate without routine host clicks. Use player readiness before minigames. | In uninterrupted play, a minigame starts after ready-up and results advance to the next round without host input. The host can still pause. |
| Q262 C · Laptop and designated phone | Handle interruptions from the couch and retain a fallback if the phone dies. | The host can access a separate panel on the phone while playing, pause there and resume from the laptop. Other players cannot access host controls. |
| Q263 B · One-click local launch | Reduce setup work before guests arrive. | On the prepared laptop, one launch starts the server and shows the TV lobby with a working join QR code. No Terminal commands needed on the night. |

**Early playtest allowance** — Starting from Terminal is fine for the greybox. A packaged installer and automatic updates can wait.

### Ready-up and pacing essentials

The current Ready button updates a TV count. The host still starts each game manually.

| Decision | Reason | Party-ready check |
| --- | --- | --- |
| Q264 D · All participants ready, with host override | Give newcomers time to learn while letting the host resolve a delay. | Spectators never block the start. A slow participant gets a reminder. The countdown starts when all participants confirm or the host intervenes. Waiting alone never forces a start. |
| Q265 D · Practice where useful | Players can try unfamiliar controls without adding a separate practice round. | During instructions, participants can practise unfamiliar inputs without affecting scores while others ready up. A demonstration suffices for simple games. |
| Q266 B · Ready-up at major transitions | Check attention when people need to prepare. Keep routine play moving. | The opening, minigames and return from a group break include ready-up. Ordinary results and rewards advance without another confirmation. |
| Q267 A · Manual breaks only | The host chooses when a break suits the room. | An uninterrupted match passes halfway without a break prompt. The host can call a break and bring the group back through ready-up. |

**Open** — Measure waiting time and tune reminders during playtests. Decide how an override handles an absent participant and how to distinguish a brief technical pause from a group break.

### Joining and team formation

- **Q268 B · Essential.** Show the QR code and a readable local web address on the TV. A friend with an unusable camera can type the address and reach the same lobby. No separate room-code entry required.
- **Q269 · Resolved by Q272–274.** Assign an avatar on joining. Let friends customise while others arrive. No phone number or account required.
- **Q270 A · Essential.** The random wheel is the only team formation method. Keep the approved roster choices, including the host’s trio option at seven or nine. Verify each player appears exactly once and each team has the correct size without manual assignment or a shortcut. The existing lobby offers both, so it needs to change.
- **Q364 B finalises Q271.** Assign every team a default name, colour and symbol automatically. Let players optionally rename their team in the lobby. Keep the assigned colours and symbols so teams remain easy to distinguish. Confirm skipping customisation never delays the start.

### Player identity

- **Q272 D** — Give known friends personalised avatars so they recognise themselves on the TV. Have a pool of generic characters ready for unexpected guests.
- **Q273 D** — Offer profile selection or guest entry on first visit. When the browser remembers a previous profile, offer it for confirmation with an easy way to switch. Profile selection remains available on a new phone or after clearing browser data.
- **Q274 B for personalised profiles, C for guests** — Friends can edit their nickname while keeping their distinctive avatar. Guests can change both nickname and avatar.

**Proposed check** — Join with a known profile and a guest. Verify the permitted edits on both phones and the TV. Open a later lobby in the same browser and confirm or switch the suggested profile. Check that a fresh browser can still join. Handle recovery of an occupied seat separately from profile selection.

**Open** — Decide when to introduce personalised assets and how the host prepares profiles. Keep the first full match playable with temporary visuals.

### Team draw and first-time players

- **Q275 A · Host-led draw.** Set the team slots first. The host triggers each spin, which picks one random unassigned player for the next team in order. Cycle back to team 1 after the last team, skipping filled teams. This is a deliberate exception to automatic progression so the host can pace the reveals. For ten players the order is 1, 2, 3, 4, 5, 1, 2, 3, 4, 5. With fewer teams, cycle through the configured teams only. With a trio, the final spin fills its third seat.
- **Q276 C · Teach in stages.** Introduce the active star, movement, teamwork and how to win. Aim for 60–90 seconds as a trial. Explain unfamiliar mechanics when they first matter.
- **Q277 C · Learn together.** Pair the TV introduction with simple phone actions so first-timers can connect their controls to the shared board.
- **Q278 C · Help during play.** Show concise guidance when a decision arises. Let players look up spaces, items and rules privately on their phones without pausing the match.

**Proposed greybox check** — Confirm the wheel waits for each host spin and fills every legal roster exactly once. Time the draw separately from teaching. After the introduction, ask a newcomer to point out the active star, describe a route and explain what their team shares and how it wins. During a rival's turn, check they can find help and return to play without disrupting the TV.

### Shared TV during board play

- **Q279 C · Follow every move.** Default to the whole board. Zoom in and follow the moving pawn, then return to the full board when movement finishes. Give decisions and encounters a closer view when useful.
- **Q280 B · Keep the race visible.** Throughout board play, including close-ups, show the current player, round, active star and price, team stars and coins, and turn order. Show other information as it becomes relevant.
- **Q281 A · Free camera control.** The active player can pan and zoom the shared TV from their phone throughout their turn. The existing controller supports this on the small board.
- **Q282 D · Explain outcomes.** Pair visual feedback with brief captions so the room can follow cause and effect. Reserve presenter commentary for major moments. Use text for the first release. Spoken commentary is a later ambition under Q315. Respect private team information.
- **Q283 C · Temporary override.** Manual input interrupts automatic tracking. Shortly after release, resume following the pawn if it is still moving. Return to the overview when movement finishes. Test a pan during a long walk and one just before the pawn stops.

**Proposed greybox check** — From the couch at 720p and 1080p with five teams shown using test seats, follow a move through a fork and back to the overview. Confirm viewers can locate the star even when it is outside the close-up, read scores and explain a coin change. Check that the display leaves the route visible and only the active phone can steer the TV.

### Phone controls and downtime

- **Q284 A+B** — Combine large, simple controls with a personal dashboard. Keep attention on the TV while making team information and tools easy to reach. See Q287 for the layout.
- **Q285 A plus dashboard** — Watching the TV is enough between turns. Players can check inventory and use the dashboard. Preserve existing out-of-turn decisions such as defence and spectator betting. See Q288 for off-turn access.
- **Q286 D** — At a fork, show basic movement information automatically. Offer deeper route information on request so newcomers can understand their options and choose for themselves. Respect hidden information, including the unrevealed star site.
- **Q287 B · Controller home screen.** Give the current action a large button, with compact team information and shortcuts to the personal dashboard. Keep the TV easy to follow without having to navigate phone menus.
- **Q288 A · Between turns.** Show team coins, stars, standings, both pawn inventories, item descriptions and upcoming turn order. Allow private board exploration, shop catalogue and stock browsing, rules and space descriptions. Reserve detailed route analysis for the player's turn. No extra activities to fill downtime.
- **Q289 D · Attention cues.** Warn the next player in advance. When a player is needed, combine a TV announcement with a prominent phone alert and configurable sound and vibration where supported. Give players time to prepare while chatting or browsing.
- **Q290 C · Contextual privacy.** Keep routine team information accessible to teammates. Give secret bids, private bets and hidden discoveries extra protection from nearby eyes. Respect the agreed audience and reveal timing in alerts as well as on the dashboard.

**Proposed greybox check** — A newcomer makes a route choice using the basic controls. Another player requests more detail before choosing. Observe whether someone watching the TV or browsing their inventory notices a decision that needs their response. Check that the next player gets advance notice, muted phones still show a visible prompt, and alerts reveal no private choices. Confirm private board browsing leaves the TV unchanged.

### Match pacing

- **Q291 B · Measure the complete match.** Start at team selection and stop when final results appear. Include teaching, the roll-off, ready-up, transitions and awards. Exclude joining and voluntary breaks. Aim for about 90 minutes with two hours at the upper end.
- **Q292 C · Duration presets with manual override.** Let the host choose a duration preset with a recommended round count for the roster or set rounds directly. Keep 40 rounds as the trial baseline. For two through six teams respectively, trial 58, 48, 40, 36 and 32 rounds near 90 minutes. The [slower alternatives](round-39/STAGE-7.md#4-length-and-progression) target staying under two hours. Calibrate with people.
- **Q293 D · Contextual timing.** Keep routine actions moving. Allow time for strategic choices, using reminders and host intervention as appropriate. Preserve settled encounter timers and exceptions.
- **Q294 D · Five-second handoff.** Once the player has nothing left to do, offer End Turn immediately and advance automatically after five seconds. Give significant outcomes room for acknowledgement. Never use this countdown to resolve a pending choice.

**Proposed check** — Verify both early and automatic handoffs and confirm a pending choice cannot be skipped by this timer. Measure actual time spent waiting after outcomes separately from decision time. At five teams over 40 rounds, 200 full waits would consume 16 minutes 40 seconds. Include that time once in the turn budget. Check that players still see the last landing before minigame instructions appear.

**In the greybox** — The five seconds start once the TV has shown the whole move, and End Turn can't be pressed before that.

**Open** — Measure Q291 timing with four players and model other rosters separately.

### Scheduled minigames

- **Q295 B · Equal importance.** The board and scheduled minigames should each give friends something to look forward to. Ask after playtests which moments from each they want to play again.
- **Q296 D · Variety of skills.** Mix physical and reflex challenges, thinking and observation, and social or collaborative play. Include occasional luck-based games so the collection gives different people chances to shine.
- **Q297 B/C · Participation mix.** Combine regular all-player games with smaller contests. Q299 sets the trial split. The final scheduled game always involves everyone. Count board encounters separately.
- **Q298 B with elements of D · Accessible competition.** Make most games quick to understand, with skill affecting outcomes and some more challenging games for variety. Check whether first-timers can explain what to do after instructions and practice.
- **Q299 C · Trial 60/40.** In 40 rounds aim for 24 all-player games including the finale and 16 with selected participants.
- **Q300 D · Selection.** Weight automatic selection towards people who have played less often or waited longer. Allow team nominations in suitable formats for strategic choices. Trial priority for the longest wait after two missed games in automatic selections. Preserve the separate rules for Duels and sudden death.
- **Q301 B · Rare repeats.** Prefer unseen eligible games and space repeats apart so players can rediscover favourites.
- **Q302 C · Party-ready target.** Aim for about 30 polished, distinct scheduled minigames within a range of 26–40. Validate a smaller representative set first. Estimate dedicated Duel, Solo, casino and special encounter work separately.
- **Q303 B · Roster coverage.** Make most games work across 3–10 players. Allow some to require particular configurations. Check variety for smaller groups separately.
- **Q304 C · Shared and exclusive games.** Adapt suitable scheduled games and reuse controls for encounters. Keep some experiences exclusive to their encounter. Count adaptations separately from distinct scheduled games.
- **Q305 D · Shared action.** Put most action on the TV so spectators can follow play together. Include selected phone-focused and hybrid games where private or individual information matters.
- **Q306 C · Party-ready controls.** Include extended touch and phone motion such as tilting, shaking or rotating. Explore camera, microphone and other device capabilities later as optional improvements.

**Catalogue constraint** — With exactly 30 distinct games, at least 10 of the 40 scheduled slots must be repeat appearances. Roster and participation restrictions may increase that number. Count eligible games per group size and format before committing to the full collection.

### Finale and rematch

- **Q307 C · Closing six rounds.** Mark the transition with a brief, prominent sequence. Recap standings and closing bonuses, and change the visuals and music to build anticipation. Keep award categories secret.
- **Q308 D · Bonus ceremony.** After the all-player finale, reveal each earned award individually with the deciding statistic, character reactions and a personalised celebration. Explain a change of leader through the results. Honour the configured maximum, including zero, and Q256 shortages.
- **Q309 D · Winner reveal.** Reveal placements progressively, build suspense around the last two teams and celebrate the winning team's characters on the TV. Follow the settled standings and sudden-death rules, including ties involving more than two teams.
- **Q310 D · Results.** Party-ready results include final standings, detailed team statistics and entertaining individual achievements. These achievements have no scoring effect. A retrospective of memorable match moments is a later improvement.
- **Q311 C · Rematch.** Bring players back to the lobby with their identities intact. Offer to keep the same teams or run the wheel again. Keeping an existing lineup is a rematch option. New team draws still use the host-led wheel.

**Proposed check** — Watch a finish where an award changes the lead and ask both teams to explain the result. Also check zero awards, a two-team match and a multi-team tie. Time the ceremony within the Q291 budget. Start a second match each way without rescanning. Confirm the previous scores, inventories and awards are cleared.

**Open** — If people leave or join before a rematch, decide when the existing lineup can carry over.

### Visual and audio direction

| Decision | Party-ready minimum | Longer-term ambition |
| --- | --- | --- |
| Q312 D · Visual quality | An illustrated world with detailed environments, animated characters and expressive effects. Preserve the readable board overview. | Richer camera work, elaborate animation and cinematic events throughout the game. |
| Q313 D · Living board | Combine subtle ambient movement with visible reactions to purchases, events and changing routes. Make gameplay changes easy to distinguish from scenery. | Expand detail only where the route, star and pawns stay clear. |
| Q314 D · Characters | Personalised characters visibly react to wins, losses, attacks and major events. | Give individuals distinct personalities, idle animations, gestures and celebrations. |
| Q315 C, later D · Audio | Dynamic music, environmental ambience, character sounds and gameplay effects. Vary the sound across board play, encounters, minigames, closing rounds and the finale. | Add spoken announcements and presenter commentary. Q282 commentary can use text in the meantime. |
| Q316 D · Tone | Mix cheeky rivalry and exaggerated reactions with quiet stretches so friends can talk and make their own jokes. | Keep this balance as more presentation features arrive. |

Keep theme, art style details, individual designs and audio content for the creative sessions. These goals leave the plain greybox and early friends’ test in place.

### Accessibility and comfort

- **Q317 A · Party-ready minimum.** Use large, readable TV text and phone controls. Pair team colours with symbols and labels, and convey important information without relying on colour or sound alone. Provide reduced motion, adjustable music, effects and vibration, plus clear instructions and demonstrations. Consider high contrast and adjustable text sizes later.
- **Q318 B and Q321 D · Fair touch alternative required.** Every motion game must also be playable by touch at comparable difficulty. If testing shows a meaningful advantage for one input method, hold that game out of the party-ready collection until resolved.
- **Q370 A · Motion stays optional for now.** Guests join over http, where browsers block motion. `--https` is a test mode with a security warning, so it never becomes the default as it stands. Guests install nothing. [Decide again before Stage 6](#motion-decision-before-stage-6).
- **Q319 D · Shared and private audio.** Keep music and shared effects on the TV. Use independently adjustable phone sounds and vibration for personal alerts and private feedback. Verify a player can mute their own phone without changing anyone else’s experience.
- **Q320 D · Screen and battery preferences.** By default, try to keep phones awake during decisions and minigames where supported. Offer individual preferences for saving battery. Check that people can lock and wake a phone during a wait and return to the right seat and current action.

**Proposed device checks** — Play from the couch with sound off, distinguish teams without colour, follow movement with reduced motion enabled and try controls on a small phone. Test touch and motion side by side. Include phones with motion access declined and phones that sleep despite the chosen preference.

### Host settings

**Q322 B and Q323 A** — Show standard settings first and let the host expand advanced settings. Provide a balanced default so first-time hosts can play without tuning. Keep the approved eligibility rules for solo and trio configurations.

| Access | Settings |
| --- | --- |
| Standard | Duration preset, eligible solo or trio choice, bonus star maximum, tutorial on or off, music and sound effects |
| Advanced | Manual round count, starting coins, starting star price and increment, minigame prize amounts, turn reminders and pacing, individual minigame exclusions |
| Development only | Detailed encounter probabilities, individual item prices and effects |

**Q324 C** — Once play starts, allow changes to presentation, comfort, accessibility and pacing, including reminders. Lock match length, teams, scoring, economy and other competitive settings. Pacing adjustments preserve the settled board and encounter rules.

**Proposed check** — Start with defaults, then try a custom lobby. Verify the designated phone and laptop agree on the active settings. During play, change the volume and a reminder, then confirm neither device can change the rounds or prize amounts. Check that minigame exclusions still leave a playable schedule and an eligible all-player finale.

**Open** — Test ranges in the balance study. Clarify how separate starting coin and star price overrides interact with the default equal amounts, and how to handle exclusions that leave too few games.

### Phone interruptions and departures

- **Q325 B · Keep play moving.** Let someone reconnect quietly while waiting or spectating. Warn them before their turn, including after switching apps where supported. If they are missing when their turn or minigame needs them, alert the host and allow recovery. Preserve the agreed deadlines for optional bets and reactions.
- **Q367 B, Q368, Q369 A, Q371 B and Q372 B · Missing player.** The host can roll for a missing player, at the opening or on their turn. At any other decision without a time limit, the host can let a connected teammate answer that one decision, or wait.
- **Q326 D · Host recovery menu.** Offer wait, temporary teammate control, seat transfer or a skip where appropriate. Prevent the current automatic away skip from pre-empting the host’s choice.
- **Q327 B · Replacement phone.** A rare fallback. Require host approval, retain the existing seat and revoke the original phone’s control. Remembered profiles alone cannot take over an occupied seat.
- **Q328 D · Permanent departure.** The host may substitute another friend or let the remaining teammate cover both pawns. Keep positions, inventories, balances and team turn allocation. This is a recovery exception to locked teams. Keep the original draw.

**Device constraint** — Test switching apps on real phones. The local HTTP join page cannot guarantee background system alerts. [Browser notifications](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API) require permission and generally a secure context. Keep the TV cue visible and restore the current prompt on return.

**Proposed check** — Switch apps during another team’s turn. Verify uninterrupted play and the upcoming turn cue. Repeat with a player needed for a decision. Transfer the seat and reconnect the original device. Confirm exactly one controller can act and no action is applied twice.

### Interrupted contests and match recovery

- **Q329 D · Solo departure.** Offer a substitute first. Otherwise retire the team, remove its pawns and exclude it from standings. Offer the host an early end if fewer than two competing teams remain.
- **Q330 A · Live minigame interruption.** Pause the contest immediately when the server detects a participant disconnect. Freeze play and timers until they reconnect or the host resolves their absence. Allow the host to restart the contest if needed. A disconnected spectator does not trigger a pause.
- **Q331 D · Late arrivals.** Allow spectators to see public information and accept a host-approved substitution. Keep the existing teams and seat allocation. Joining as a spectator grants no private information or player actions.
- **Q332 B · Server recovery.** Restore the latest saved state paused. Show the host what was recovered and who has reconnected. Wait for host confirmation to resume. Preserve completed actions and remaining time across the outage.

**Existing foundation** — [Room replay](../src/server/room.ts) records a seed for each normal match and rebuilds the engine from the [journal](../src/server/journal.ts). A seed alone cannot recreate player decisions. Restoring a match and deliberately restarting a contest are separate operations.

**Proposed check** — Compare an uninterrupted run with one recovered after a hidden draw, during a wager and during a live contest. With identical subsequent inputs under the same rules, verify identical subsequent random outcomes, pending decisions, remaining timers and one settlement. Confirm reconnecting the TV alone cannot resume a recovered game.

**Q335 C · Seeded recovery.** Retain the match seed and recorded inputs. Give major systems independent random sequences and save recoverable checkpoints including each sequence’s position, hidden state, pending decisions and timers. Verify that restoring a checkpoint and replaying subsequent inputs agrees with full replay. Keep custom seeds for development.

**Q336 D · Deliberate contest restart.** Restart the same game with the same participants, stakes and rewards. Repeat identical conditions where fair. If revealed information gives an advantage, generate fresh challenge content and record that choice for recovery. Void the original attempt and settle only once. A server restart alone never grants a redraw.

**Open** — Check delegated simultaneous inputs, removed teams in pending effects, and how to recover if the saved match cannot be read.

### Network resilience

- **Q333 D · Local first.** Make local Wi-Fi work without internet. Evaluate mixed Wi-Fi and cellular access against measured local performance before release. The evaluation is agreed. Shipping a tunnel remains open.
- **Q334 D · Connection health.** Run a short multiplayer responsiveness and stability check before play. Show the host per-device quality and warnings, and continue monitoring during the match. Keep detailed diagnostics in the host panel.

**Evidence** — The earlier review estimated about 1 MB/s total outbound snapshot traffic at ten players during one busy placeholder game. It extrapolated from larger localhost tests. Neither the real Wi-Fi nor the future minigames have been measured.

**Proposed checks** — Keep local Wi-Fi usable without internet. Measure four phones from the intended seating area. Use automated clients for the Q362 load checks. Observe response delays, jitter, reconnects, missed actions and disruptive pauses. Compare a wired laptop connection if available. Check the busiest real minigame again before release.

**Optional route to evaluate** — A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/) could expose a player join address to cellular devices. [WebSockets are supported](https://developers.cloudflare.com/network/websockets/). This still needs a reliable laptop uplink. Before enabling it, restrict access to invited players, keep host and debug functions private, and test mixed-network fairness and recovery when changing addresses. No tunnel is configured for this interview.

## Optional improvements and exclusions

| Priority | Scope |
| --- | --- |
| Optional after the personal release | Match highlights retrospective, distinctive character personalities, more elaborate cinematics, spoken commentary, high contrast, adjustable text sizes, camera and microphone input. |
| Evaluate before release | Compare local network evidence with the costs and benefits of cellular fallback. Shipping a tunnel depends on the findings. |
| Outside this release | Public distribution, installation by independent hosts and commercial packaging. |
| Separate design sessions | Individual minigame mechanics, detailed art direction, character designs and audio content. |

## Approved greybox stages

**Steve approved the seven-stage plan and has authorised Stages 1 to 5E, and the minigame kit and round engine of Stage 6A.** Stage 5 is split into 5A to 5E, and each part needs its own approval. Review the outcome together before each subsequent stage. Q341–344 define the milestone. Reuse the current laptop, TV and phone flows where they fit. Keep each stage playable as soon as the first turn works. Check privacy, timing, accessibility and recovery throughout.

| Stage | What to demonstrate before moving on |
| --- | --- |
| 1 · Match foundation · **Complete** | Map existing room and save behaviour to the tested Round 39 rules. Run one team turn on the server, reject an unauthorised or repeated action and resume the same pending choice after restart. Keep bots and simulation probabilities separate. |
| 2 · Join and form teams · **Complete** | Join by QR on four real phones, use the manual team wheel, select length, roll for order and see the right pawn and controller. Check reconnects, connection indicators, motion permissions and fallback early. Automate the release rosters including both layouts at seven and nine. |
| 3 · Play the star race · **Merged, physical test not confirmed** | Follow the 84-space schematic on TV. Choose paths from a phone, move alternating pawns, buy or pass, rotate the board and hand off. Finish a short match with automatic contest results and basic standings. Start the prototype template and standalone checks alongside this stage. |
| 4 · Shops and powers · **Merged, physical test outstanding** | Buy, transfer, decline, use and defend items. Verify ownership, private information, delayed effects, shared funds and last-turn restrictions on devices. |
| 5A · Casino, credit and Safety Net · **Merged, physical test outstanding** | Enter or pass, bet coins and stars, use credit, a Safety Net and free tickets with real stakes and temporary outcomes. Settle everything once, recover every decision, and keep the Q365 award accounts. |
| 5B · Duel and Solo · **Merged, physical test outstanding** | Resolve both with real stakes and choices, including debt and tickets from Duels. Use temporary outcomes where needed. |
| 5C · Spectator betting · **Merged, physical test outstanding** | Check Q366 quotes, edits and payouts. Exercise Solo betting with two pairs and Duel betting with a third team in automated checks. |
| 5D · Boss, auction, Trickster and Chance · **Merged, physical test outstanding** | Resolve each with real stakes and choices: hidden cards, secret team bids, the wheel and reels that players stop themselves. Keep lasting effects in sight, and recover every step. |
| 5E · Lucky, Unlucky and Regional Events · **Merged, physical test outstanding** | Finish the landing rules of the board. Spin both wheels, start, refresh, replace and end every Event, and keep temporary roads, tolls and prices the same in the rules, previews and on every screen. |
| 6 · Playable contests and finale · **[Kit](plans/stage-6a-minigame-architecture.md#the-pull-requests) round engine, screens and a first draft game merged, each further part needs its own approval** | Integrate 3–5 original prototypes covering different skills, all-player and representative play. Test nominations, wait priority, team prizes, finale, Q365 awards and sudden death. Retain automated outcomes for development, list temporary contests and finish the starter guide. |
| 7 · Rehearsal | Play ten rounds on the laptop, TV and four phones without manual fixes. Run the Q344 disruption checks separately. Verify private views, pause and resume, restored bets, no duplicate payouts, readable routes and timing from team selection to results. Record remaining risks before inviting friends. |

The first friends’ session remains **Milestone 2A**. Use the rehearsal to prepare observation and feedback. Two teams leave no eligible spectator in a Duel. A ten-round session may provide little performance history, so include scripted cases with enough completed results to move the odds.

### Physical checks

Steve reports that he has verified most of the Stage 2 physical testing. Stage 3 was merged without a recorded physical test, and nothing in Stages 4 to 5E has a recorded test on real devices. Run the [four-phone test](greybox-guide.md#your-four-phone-test) on several phone models where possible.

- Choose roads, pull levers and buy stars by touch.
- Follow the pawn, the star and the scores on the TV from the couch.
- Mix phones and a TV with and without reduced motion, and check that nobody is asked before the TV has shown the move.
- Steer the TV from a phone during a move and let go.
- Compare both sides of a lever, and explain what the distances mean.
- Recover each kind of choice after losing a phone and after a restart, including a road or lever answered by a teammate.
- Buy, pass, replace, use and defend items, and check that rivals see only how many a team holds.
- Let a teammate help with a shop and a full bag, and check that the returning player gets the decision back.
- Set a trap, and check that nobody else notices until it goes off.
- Visit the casino with coins, a star and debt, and check that everyone can follow what was risked and won.
- Play Duels and Solo challenges, and check that everyone can follow who plays, for what, and who decides.
- Bet on other teams' contests, and check that ten seconds are enough and that everyone understands what was paid.
- Face the Boss, bid in an auction and stop the reels, and check that the timing feels fair on every phone.
- Spin the wheels, walk past tolls and closed roads, and check that everyone can say what is different on the board, for whom and how long.
- Play with the internet disconnected and local Wi-Fi on.

### Every space has its rule

Until Stage 5D, 11 of the 84 spaces belonged to no stage and did nothing. Steve added Stage 5E for them under Q341 C. The [audit](greybox-stage-5e/wheels-and-events.md#audit-of-all-84-spaces) goes through the whole board: every landing rule works. What is still made up is who wins contests, casino bets and Survival.

### Motion decision before Stage 6

**Decided: Q399 A.** The first games are for touch, on today's link. Motion is tested separately and stays in the plan. [Reasons](board-design.md#stage-6a--q399-to-q403) and [evidence](plans/pre-stage-6-motion.md).

Q370 A kept http joining until here. These were the questions:

- How guests should join for motion in the long run, and whether https is worth its cost.
- Motion from several phones at the same time.
- Whether touch and motion are equally fair (Q318, Q321).
- Battery use, phones falling asleep and connection behaviour.
- Whether any extra infrastructure is justified.

## First assignment for the next agent

The [board test with computer players](handoff.md#board-test-with-computer-players--built-awaiting-review) is built. Wait for Steve to merge and play it. Parcel Recall is merged as a draft, and Steve decides after trying it whether it gets approved and what comes [next](plans/stage-6a-minigame-architecture.md#the-pull-requests). To make a game, read only the [guide](game-kit.md). Steve still has to run the [whole match](greybox-guide.md#try-a-whole-match), the [minigame test](greybox-guide.md#try-one-minigame) and the [four-phone test](greybox-guide.md#your-four-phone-test). Preserve previous studies, Lantern Bay, Tap Frenzy and Number Guess.

If evidence exposes a genuine product conflict, ask **Q404** with lettered options, tradeoffs and a recommendation before changing an agreed rule.
