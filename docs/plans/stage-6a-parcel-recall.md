# Stage 6A step 3 · Parcel Recall

Claude, build one playable draft and tell us how well the kit supports an independent author. Steve authorised this proof of concept after [PR #23](https://github.com/skotevski/secret-santa-game/pull/23) merged at `45425e945b20d27ae4551e15fe77fd25d345b42a`. Stop after this game for a review with Steve.

## Work like an independent game author

Use an isolated worktree on this PR's branch. Record the plan commit from Astra's assignment as `PLAN_SHA`. Follow [repository instructions](../../AGENTS.md). Use this brief and the [author guide](../game-kit.md) as your game design and integration instructions. The [architecture example](stage-6a-minigame-architecture.md#example-a--parcel-recall) and [decisions](../board-design.md) are evidence for the reviewer. Everything needed for the game should be here or in the guide.

Change only `src/minigames/parcel-recall/` after the plan commit. Keep the plan unchanged. Put game documentation, limitations and instructions in the folder README and report any shared documentation gaps in the PR. If you need other implementation details, record what was missing. If the kit cannot support the game, stop the affected work and describe the smallest reproducible gap. No shared edits, dependencies, registry changes, other games, practice, motion, fast input or parallel rehearsal.

## What the players experience

- Everyone plays individually by touch. Use the Memory skill, individual format, fresh restart and draft status. Ordinary matches must keep their existing selection behaviour. Use the built launcher for both direct play and a forced test match.
- Show five parcels on the TV, one per second from GO. Draw each from four unmistakable designs with replacement using the kit's draw. Use shape, pattern and a short name so colour alone never carries the answer. Make the current position clear, including consecutive repeats. Phones direct attention to the TV.
- At five seconds hide the sequence and enable private entry. Show five slots, large labelled parcel buttons, an easy correction and one explicit send. Allow repeated choices. No partial guesses go to the server. Make pending, refusal and accepted states clear. Keep the answer readable on a small phone and respect reduced motion.
- Use 15 seconds for entry as a first tuning value. Record how it feels. Honour the kit's arrival allowance for on-time submissions. Finish early when all remaining players have submitted. Check phase, timestamp, length and every value on the server. Reject early, malformed, late and second guesses. A retry of the same move must preserve its original outcome.
- Before reveal, only the TV sees the current parcel. Each phone may see its own submitted answer. Public progress can say who is done. Never send future parcels, answer history, other guesses or scores early. Reveal the order and guesses together at lock. Make it easy to see which positions scored.
- Award one point per exact position. Highest positive score wins, including ties. A submitted zero is different from no answer. If nobody scores, return no winner (Q400 A). Leave team prizes and payouts to the match.
- Keep accepted answers through pauses and reconnections. A player the host continues without retains earned points and can only act prospectively on return (Q401 A). Never replay missed clues. A host restart draws afresh. Recovery of the same attempt preserves its order.
- Give each bot its own memory. Observe the delayed TV cues by position, build a genuine answer, make occasional plausible recall mistakes and use only its own draw for variation. Cope with missed clues. Demonstrate an advantage over blind guesses across reproducible seeds and report the sample, mean scores and ties.

## What to demonstrate

1. For order `3 0 1 2 2`, the TV shows only the third parcel at 2.4 seconds. A guess then fails. Later `3 1 1 3 2` earns three. Test a repeated last symbol, an edit before sending, a lost acknowledgement and a different second guess.
2. Two perfect guesses across teams reward both teams. Teammates tying earn one team prize. Check all-zero, no submission, time boundaries, disconnection and return. Use kit tests for game rules and secret checks for every hidden value. Verify actual payloads and the built phone bundle.
3. Play against three bots, replay without rescanning, then try multiple people. Check readability and input on small screens, silence and recovery, and a forced match with one payout and return to the board. Confirm ordinary play skips this draft. Keep browser exercises outside the tracked tree if they require a separate harness.
4. Give Steve a short recipe for the TV link, QR join, Ready, play, replay and stop. Include one phone with bots and a full round on four real phones. Record physical results separately. Leave untested items open. A browser pass or merge does not promote this draft.

## Commands and evidence

Use Node 22.12+ and a clean install. Set PLAN_SHA to the full assignment commit before checking folder isolation. Scaffold once. Run each launcher separately.

```sh
npm ci
npm run game:new -- parcel-recall "Parcel Recall"
npm run game:check -- parcel-recall --since "$PLAN_SHA"
npm run game:list
npm run game:play -- parcel-recall --players 4 --bots 3 --port 4101
npm run game:play -- parcel-recall --players 4 --bots 0 --port 4102
npm run game:play -- parcel-recall --in-match --players 4 --bots 3 --port 4103
```

Run focused tests and the repository checks in AGENTS.md including typecheck, build, foundation demo, unit/network tests and Round 39 studies. Claude alone runs the full browser suite with `npm run test:e2e -- --workers=1` in isolation. Report the command, tested SHA, counts, failures, comparison with main where needed, reruns, limits and any delta to the submitted head. Track intermittent Tap Frenzy separately. Astra reviews the evidence and runs targeted checks. A second full run by Astra needs a concrete concern that narrower checks cannot resolve.

## Hand back one game

Acknowledge Astra's assignment. Raise genuine product choices on this PR starting at the next free number (currently Q404), with alternatives and a recommendation. Push to the same branch. Post a signed top-level **🤖 Claude — Ready for review** with full SHA and assignment link, changed tests and reasons, evidence, physical gaps, rollback and open questions.

Include a short retrospective. What could you do from the guide alone? Where did you have to guess or consult shared code? Which tasks would recur for the next author? Separate game tuning from proposed kit changes. Steve and Astra will review the whole experience and prioritise adjustments before more games. Do not implement those changes, promote the draft, merge or start another stage.
