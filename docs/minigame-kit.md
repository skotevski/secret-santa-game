# Make a minigame for the original game

**For the new party board, use the [newer kit](game-kit.md).**

This is the first, small version of the minigame kit (Q355). It gives you a working game to copy and a tester that needs no board, server or phones.

## Start one

```sh
npm run minigame:new -- balloon-race "Balloon Race"
npm run minigame -- balloon-race
```

The first command copies a tiny finished game into three files. The second plays it with pretend players and checks it.

| File | What goes in it |
| --- | --- |
| `src/engine/minigames/balloonRace.ts` | The rules. They run on the laptop and decide everything. |
| `src/client/minigames/BalloonRace.tsx` | What phones show during the game, and what the TV shows at the end. |
| `tests/minigames/balloon-race.ts` | A pretend player. It sees only what a real phone would. |

Number Guess is a good example of a game where everyone answers once. Tap Frenzy is an example of a game played against the clock.

## What the tester checks

`npm run minigame -- <id> [players] [seed]` prints one game, then plays 100 more. They cover 3 to 10 players, a trio at 7 and 9, and games with someone missing. `npm test` runs the same checks on every file in `tests/minigames`.

It fails if:

- the same seed gives a different game (use `ctx.rng` and `now`, never `Math.random` or `Date`)
- the state isn't plain data, so a restart would lose part of it
- a nonsense input is accepted as an answer, or changes the old state
- someone who didn't take part gets a score instead of `null`
- the game ends early, or doesn't end once everyone has answered

It can't tell whether a game is fun, readable or fair, or whether a secret shows up in `publicView` or in someone else's `privateView`. Check those yourself.

## Play it on phones

The new board doesn't run minigames yet, so use the original game for now.

1. Add the game **first** in `defaultRegistry()` in `src/engine/minigames/registry.ts`, so it comes up after round 1.
2. Add its phone and results screens to `CLIENT_MINIGAMES` in `src/client/minigames/index.tsx`, under the same id.
3. Run `npm run build && npm run start:debug`. Debug mode lets you play with fewer phones.

Don't commit steps 1 and 2 unless the original game should have the game too.

## Not built yet

These wait until a few different games show what they need: automatic registration, starting a game on its own with real phones, shared buttons and timers, sided and one-against-the-rest formats, practice screens, and touch versions of motion games.

The original game averages each team's scores and pays by place. The new board will pay one prize to each winning team, so scoring may change when the two are connected in Stage 6.
