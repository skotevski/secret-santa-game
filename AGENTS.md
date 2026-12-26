# Working on the party board game

The game runs on a laptop with a shared TV screen and phones on the same Wi-Fi. Keep normal play working without internet access. Use plain English when explaining choices, test results and risks to Steve.

## Start here

1. Check the branch, worktree and working tree status. For new implementation work, branch from freshly fetched `origin/main` in a clean worktree. For a PR fix, continue on that PR's branch. Preserve unrelated edits and other agents' worktrees.
2. Read [the current handoff](docs/handoff.md) first, then [the approved roadmap](docs/roadmap.md) and [glossary](GLOSSARY.md). Check the latest task and merged PRs for changes since the handoff. The root [HANDOFF.md](HANDOFF.md) covers the original game.
3. Use [board design](docs/board-design.md) for decision history and the [Milestone 1 reuse map](docs/round-39/MILESTONE-1.md) for simulation evidence. Later approved decisions supersede earlier experiments. Round 39 study stages and Milestone 2 implementation stages have different scopes.
4. Work within the requested stage. A review or planning request leaves code untouched. For a genuine unresolved product decision, use the next unused Q number, give lettered options with tradeoffs and a recommendation, and wait for Steve before implementing that choice. Continue independent work. Handle routine engineering decisions yourself.

## Keep the games separate

- Use Node.js 22.12 or newer and `npm ci` for a clean install. Run `npm run greybox` for the new game. See the [play and device guide](docs/greybox-guide.md).
- `npm run build` followed by `npm start` runs the original game. Keep its saves separate. Preserve Lantern Bay, Tap Frenzy, Number Guess, earlier studies and their recorded results unless explicitly asked to change them.
- Keep approved balance settings, including Q365 B and Q366 B. Release play supports 3–10 people, including both layouts at seven and nine. Both 11-player layouts stay in simulation. Keep bot policies, tuning and analysis out of the game engine.

## Match rules and recovery

- Follow [the match engine](src/engine/match.ts) and [shared types](src/shared/match.ts). The server validates the actor, phase, current turn or choice, legal options and available resources. Keep random streams separate and save committed outcomes. Never reroll on reconnect.
- Save before applying changes. Reject stale or unauthorised commands. Retries must never spend, pay, move or award twice. Test rejected and failed saves for unchanged game state.
- Track teams, pawns and human controllers separately. Check current and next controllers against the actual schedule, including solo and trio teams.
- Send only permitted information to each device. Check public and private payloads, event history, alerts and reconnects. Hiding a value in the interface alone is insufficient.
- Respect the shared playback timeline, reduced motion and the five-second handoff. That handoff cannot resolve a pending decision. Apply only explicitly approved timeouts and delegation rules.
- Restore active matches paused for host confirmation, preserving pending choices, funds, timers and permissions. If a change makes saved matches incompatible, review `MATCH_RULES.version`, preserve existing saves and document the impact.

## Verify and hand off

For a bug, reproduce it and add a regression test that fails before the fix. For gameplay changes, run the relevant focused checks, then the full suite from the repository root before recommending merge.

```sh
npm run typecheck
npm run build
npm run demo:foundation
npm test
node --test docs/round-39/stage*.test.cjs
npm run test:e2e
```

Run the full browser suite on its own. Report actual results, failures and reruns. Investigate unexpected failures against the base branch. Keep browser simulations and real-device evidence separate. For documentation-only work, check links, commands and the diff.

Update the handoff, roadmap, design decisions and play guide where affected. Record what is temporary, what remains untested and the next review step. Never infer a physical playtest from a merge. Keep commits and PRs focused. Push, open a PR, merge or remove shared branches only as authorised for the task.
