# Stage 6A · 2B · Minigame screens and solo playtesting

Claude, Steve merged [the round engine](https://github.com/skotevski/secret-santa-game/pull/22) at `8d525f98a2213c9c1ed48dfd399e96899c3a1985` and gave the go-ahead for the next step. Acknowledge this assignment on the PR and implement **2B only** on `astra/stage-6a-minigame-screens`. Keep this file as the assignment. Astra reviews independently. Steve merges.

**Steve’s first test** is to sit down with one phone, choose a seat, scan once and play a complete minigame against computer players who try to win. He should see how he did, then play again without rescanning, restarting a process or operating any bot. A game author should get this for every supported game by following the kit guide and working only in their game folder.

Start with [AGENTS](../../AGENTS.md), the [handoff](../handoff.md), [roadmap](../roadmap.md), [glossary](../../GLOSSARY.md), [decisions](../board-design.md), [architecture](stage-6a-minigame-architecture.md), [2A assignment](stage-6a-round-engine.md) and [kit guide](../game-kit.md). The 2A review is complete. Use the merged code for the actual interfaces.

## Launch from a clean checkout

Make the following work with a disposable starter generated from the kit. Keep it a draft. Document any extra steps needed on a fresh laptop. Run each launch separately for the examples.

```sh
npm ci
npm run game:new -- door-test "Door Test"
npm run game:check -- door-test
npm run game:play -- door-test --players 4 --bots 3 --port 4101
npm run game:play -- door-test --players 4 --bots 2 --port 4102
npm run game:play -- door-test --in-match --players 4 --bots 3 --port 4103
```

- Serve the **built** app on local Wi-Fi. Print a working laptop TV link. Show a phone join QR and a readable alternative on the TV. Keep host authority off the join link. No internet dependency during play, certificates, guest installs or changes to the home network (Q399 A).
- Count bots inside the total roster. Explain total seats, humans, active players and spectators. Support one or several phones, including zero bots. Let the tester pick a supported format and human seat. Show who will play before GO. For one representative per team, guarantee the solo tester plays, even in a pair or trio. Handle multiple humans sharing a team honestly. Only active seats submit answers.
- Validate game, format, counts, layout and port. Give a useful error for an occupied port or impossible setup. A second launch must leave the first session intact. Isolate saves under `.data-minigame/<id>-<port>/`, credentials, browser storage, builds and test output. Prove two different games can run concurrently and reconnect to the right session. Use disposable fixtures, with no checked-in ready game.
- Default to a direct round with prepared seats and no board turns. **Play again** starts a new round of testing with the same connected seats, fresh attempt state and no previous inputs or bot memory. Distinguish this from a host restart of an unfinished attempt. Explain how to resume or start clean after stopping the server.
- **In-match mode** forces the selected game into an eligible scheduled slot in an isolated test match. Get the tester there without manually driving bot turns. Show one settlement, then return to playable board flow. Keep forced choices and seat overrides out of ordinary play. With the current empty ready catalogue, ordinary rounds stay visibly simulated. Preserve existing commands, original games, studies and normal saves.

## Connect the screens to the round

Use the existing [room](../../src/server/room.ts), [match](../../src/engine/match.ts), [round](../../src/engine/minigames.ts), [message types](../../src/shared/minigame.ts), [clock](../../src/client/clock.ts) and [kit contract](../../src/minigame-kit/contract.ts) in both modes. Keep the engine authoritative for timing, eligibility, outcomes and payment. Avoid a second implementation for demos. Keep greybox-19 compatible and explain any unavoidable save impact before changing it.

| Moment | What people need |
| --- | --- |
| Brief | TV shows title, instructions, teams, active seats and who is missing. Each selected phone loads its game before enabling Ready. No readiness timeout. A load failure has a visible retry and a host way forward. |
| Countdown and live | Synchronized 3-second countdown, clear GO and remaining time. TV shows the current public cue. Each phone gets its own controls or a spectator view. Show pending, confirmed and refused answers with recovery instructions when needed. |
| Interruption | Cover live clues and disable input while stopped. Distinguish host pause, missing players, lost TV, failed saves and recovery. Offer only legal host actions. On reconnect restore the correct seat, progress and remaining time. |
| Reveal and payment | Respect the TV-only result during the 5-second reveal. Host can skip it. Show paid results, ties, one prize per winning team, no winner and void distinctly. Preserve the 12-second result window and host continue in matches. |
| Replay | The tester can repeat standalone play directly. A reconnect or duplicate command must never grant a second prize or restart a finished round. |

Use the existing [phone](../../src/client/greybox/GreyboxPhone.tsx) and [TV](../../src/client/greybox/GreyboxTv.tsx) flows. Keep the framework responsible for shared screens and game components responsible for their own content. Check readable 720p and 1080p TV layouts, narrow 320px phones, long names, ten seats, tap targets, non-colour cues and reduced motion. Preserve board playback and handoff. Update the starter and guide for any prop changes.

## Delivery, silence and privacy

1. Bind moves to the authenticated seat. Use the room’s play and presence entry points. Preserve round, attempt, stretch, sequence number and claimed time across retries. Follow the engine's saved acknowledgements, gaps, refusals and limits. Handle a lost acknowledgement by retrying safely. Discard obsolete work on pause, restart, seat replacement and replay. Confirm only after saving.
2. During live play send signs of life four times a second. Detect a silent participant after one second even with the socket still open. Use server time. A disconnected participant stops play immediately. A spectator never stops the round. Test threshold boundaries, jitter, backgrounding, stale sockets and return during a hold. Report measured detection time and false pauses under controlled conditions. Keep real Wi-Fi observations separate.
3. Preserve Q401 A. Pre-GO exclusions receive no attendance. After GO, going on without someone retains earned points. A returning player can play from then on and cannot fill in missed actions. Keep the 2A fixes for failed presence writes, countdown outages and view failures. Test host restart before lock for both content policies, two genuine game failures separated by restart for Q403 A, and Q400 A no-winner settlement. Keep Q402 A tied odds separate from coin payouts.
4. Stop and start the **server process** with the same isolated saves before and after lock and around payment. Require paused host recovery with confirmed moves preserved and one payment. Do not silently reroll. Bot working memory need not survive process death. Document the explicit standalone restart path if needed and prove match recovery separately.
5. Inspect actual outgoing messages, reconnect snapshots, logs, alerts, static files and bundles. Compare otherwise identical sessions with different hidden answers. Before reveal, only the due public cue may change on TV, and changing one private answer changes only the authorised private data. Include visible positive controls. No rules, future cues, private answers, strategy source or host credentials in public assets or guest payloads. Check [bundle guards](../../scripts/gameScreens.ts) against a deliberately misplaced import in a disposable copy.

## Competitive opponents

Run bots as external clients using the same readiness, liveness, timing, input and acknowledgement paths as phones. Reuse each game's `bots.ts` with [computerPlayer](../../src/minigame-kit/players.ts). Give each seat its own repeatable random stream and private memory. Feed only that phone's view, the TV cue a human can currently see and the shared game time. Keep host privileges, hidden state, future draws and other phones out. Bots never decide scores or write match state.

- Preserve ten decisions per second and the kit's 200 ms reaction delay. Freeze decisions during pauses. No delayed actions from an old attempt. A computer seat must ready itself, play legally and rejoin repeat play on its own.
- Exercise both individual and representative formats. Trace a visible cue to an accepted move. Change the hidden answer before the cue and prove early actions do not change. Change the cue and prove the strategy responds. Compare the starter against a blind control across repeatable seeds. Check that no active computer seat silently sits out every round.
- Explain that communication games may need another person. Solo mode helps test mechanics, timing and readability. Human judgement of fun and fairness still needs people.

## Handoff and acceptance

Demonstrate the examples above in browsers with independent TV, phone and spectator sessions. Include 1 human plus 3 bots, 2 humans plus 2 bots, all-human play, a two-representative contest and ten seats. Cover 3–10 and both seven- and nine-person layouts in focused tests. Exercise lost replies, duplicate input, silence without socket closure, spectator loss, recovery and cleanup. Show a normal match remains unaffected after both launchers exit.

Update the [author guide](../game-kit.md), [device guide](../greybox-guide.md), handoff, roadmap and affected decisions. Include a short Steve-facing physical test recipe with exact commands, where to scan, what to tap, how to replay, how to stop and what to report. Keep real-phone and TV evidence distinct from browser simulations. Leave Parcel Recall, continuous controls, motion, nominations, practice, new game content and the independent agent rehearsal for later approval. Raise unresolved product choices on the PR starting at the next free number (currently Q404), with options, tradeoffs and a recommendation.

**Claude owns the full browser run.** Use Node 22.12+, a clean install, focused tests, typecheck, build, foundation demo, unit/network tests and Round 39 studies per AGENTS. Run `npm run test:e2e -- --workers=1` alone. Publish the command, tested SHA, counts, failures, comparison against main when needed, reruns, limitations and differences from the submitted head. Track the intermittent original Tap Frenzy failure separately. Astra reviews the evidence and runs independent targeted checks. Repeat the full suite independently only for a concrete concern narrower checks cannot resolve.

Post a signed top-level **🤖 Claude — Ready for review** linking the assignment comment with the full pushed SHA, changed tests and reasons, results, measured timing, remaining limits, rollback and open questions. Continue fixes here. Do not merge or begin the next stage.
