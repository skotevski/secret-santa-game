# Make a minigame for the party board

You make one folder. The kit finds it, tests it and keeps its secrets on the laptop. You don't edit any other file, so several people or agents can make different games at the same time.

**What works today:** making a game, checking it and listing it. **Not yet:** playing it on phones, or in a match. [What comes later](#what-comes-later) says when.

This is for the new board. The older [prototype kit](minigame-kit.md) is for the original game.

## Start

```sh
npm ci
```

```sh
npm run game:new -- parcel-recall "Parcel Recall"
```

```sh
npm run game:check -- parcel-recall
```

The second command makes a small finished game with three doors and one prize. The third checks it, and passes straight away. Now change it into yours, one file at a time, and check again.

| Command | What it does |
| --- | --- |
| `npm run game:new -- <id> "<Title>"` | Makes `src/minigames/<id>/`. Refuses if the folder exists. |
| `npm run game:check -- <id>` | Every check for one game. Without an id, for all of them. |
| `npm run game:check -- <id> --since <commit>` | Also fails if anything outside your folder has changed since that commit |
| `npm run game:list` | Every game with its status, rules number, fingerprint and formats |

If a development server is running, restart it after adding or deleting a game.

## What goes where

| File | What goes in it | May import |
| --- | --- | --- |
| `game.ts` | Title, formats, length, instructions. Plain values, no code. | The kit's `contract` |
| `shared.ts` | Shapes and fixed numbers for the rules and the screens | The kit's `contract` |
| `server.ts`, `server/` | The rules, the answers and who won. `.ts` and `.json` files. | `shared.ts`, `server/`, the kit's `contract` and `server` |
| `Phone.tsx`, `Tv.tsx`, `ui/` | What people see | `game.ts`, `shared.ts`, `ui/`, styles, `assets/`, React, the kit's `contract` |
| `*.module.css` | Styles, next to the screens or in `ui/` | Other styles and `assets/` |
| `assets/` | Pictures, sounds and fonts | |
| `bots.ts` | A pretend player | `game.ts`, `shared.ts`, `server.ts`, the kit's `contract` and `testing` |
| `rules.test.ts`, other `*.test.ts` | Your tests | Anything in the folder except screens, the kit, Vitest |
| `README.md` | The brief, the secrets, and what nobody has tested | |

- **Phones can get everything except** `server.ts`, `server/`, `bots.ts`, tests and the README. Never put an answer anywhere else, not even in a file name.
- **Never import another game,** the match or another package. If you need something the kit doesn't have, stop and write down what and why.
- **The game has to work without the internet,** so nothing may load from a web address.
- **The rules can't use** `Math.random`, `Date`, timers, `console` or `fetch`. They get `draw` for chance, and the time with every call.

## How the rules work

The rules are in `server.ts`. Every function gets the state and returns something. **None may change the state it is given.** The state is plain data, so a restart of the laptop loses nothing.

| Function | What it does |
| --- | --- |
| `setup` | Gets the sides and `draw`, and returns the first state |
| `input` | Someone did something on their phone. Return a new state, or `{ refused: 'too_early' }`. Phones can send anything, so check all of it. |
| `nextAt`, `advance` | When something happens by itself: the next moment, and what happens then. Return `null` if nothing is due. |
| `away` | The host went on without a player, or they came back. Don't wait for them, and never take back what they did. |
| `finished` | True once nothing more can happen |
| `tvView`, `phoneView`, `watchView` | What the TV, a player's phone and everyone else's phone may know now |
| `outcome` | Who won, one score for each player, and what to show at the end |

- **Times** are milliseconds since GO. They stand still while the match is paused.
- **Sides** are lists of player ids. With `onePerTeam`, each side is one person. Two teammates can be on different sides.
- **Winners** are places in that list. Two winners are a tie. If nobody won, say `'none'`. An empty list is a mistake.
- **A score of `null`** means that the player didn't take part. That isn't the same as 0.
- **You don't pay coins,** choose players, pause or save. The match does.

The exact types, with a note on each, are in [`contract.ts`](../src/minigame-kit/contract.ts).

**Formats:** `individual`, `team`, `alliance` (two mixed sides), `asymmetric` (one against the rest) and `onePerTeam`. The first four have 3 to 10 players, the last 2 to 5. Add `players: [4, 8]` if your game needs fewer or more people than that.

**After a restart,** `restart: 'same'` repeats the same conditions. Choose `'fresh'` if the first attempt gave answers away. `setup` then has to use `draw`.

## Secrets

List everything that somebody may not know yet. For each one, write a test with `secret` in `rules.test.ts`. It compares two games that differ only in that secret, and you say exactly who may notice.

```ts
secret('the prize', rules, players, [
  { when: 'while people pick', state, t: 3_000, change: (s) => ({ ...s, prize: 3 }), seenBy: [] },
  { when: 'once the result is up', state: ended, t: 9_000, over: true, change: (s) => ({ ...s, prize: 3 }), seenBy: ['result'] },
]);
```

- **`seenBy`** can hold `'tv'`, `'watch'` (everyone else's phone), `'result'` and player ids.
- **One moment has to be visible to somebody.** Otherwise a screen that shows nothing would pass.
- **The TV only gets what is due.** If parcels appear one by one, don't send the whole order at the start.
- **Nothing hidden?** Write `noSecrets('why')`.

The kit can't find a secret that you don't list. Whoever reviews the game compares the list in the README with the state.

## What the check tells you

```text
Whole project
  ok    types    no errors

Parcel Recall (src/minigames/parcel-recall)
  ok    files    every file and import is allowed
  ok    tests    3 of your own
  ok    secrets  5 checks of who may see what
  ok    rules    380 games with 2 to 10 players. Usually 2.4 s, 37 ties, 12 without a winner, views up to 0.1 KB
  ok    screens  2 files, 2 KB, none of them from the laptop's side
  ok    draft    rules 1, fingerprint e9fdd4f29bca
```

- **`rules`** plays every format with every allowed group from 3 to 10 people. It also sends nonsense, leaves players out, brings them back, and saves and reloads after every step.
- **`screens`** builds your phone and TV files and looks at what is really in them.
- **The first problem stops the check** and says which file, or which group and seed.
- **Look at the numbers too.** Many games without a winner, or a very short usual length, often mean that something is off.

It can't tell whether a game is fun, readable or fair. The pretend players come from you, so they only test what you make them do.

## The fingerprint

A saved match will remember the fingerprint of each game it uses. It changes with anything that could change a result: `server.ts`, whatever that imports, and the formats, players, length, skill, restart and rules number. It stays the same when you change the look, the title, the instructions or the status.

Even tidying up the rules changes it. That is on purpose. Raise `rules` as well when the same moves could give another result, so that people notice.

## Before you hand it in

- [ ] `npm run game:check -- <id> --since <the commit you started from>` passes
- [ ] The tests cover a tie, nobody scoring, and your own special cases
- [ ] Every secret has a `secret` test, and the README lists them
- [ ] It can be played by touch, without sound, without relying on colour, and with reduced motion
- [ ] The README says what is untested. Today that includes real phones.
- [ ] `status` stays `'draft'` until people have played it on phones

## What comes later

| When | What |
| --- | --- |
| **PR 2A** | Rounds with real games on the laptop: pausing, saving, restarting and paying. `game:list -- --seed` shows which games a match would choose. |
| **PR 2B** | `npm run game:play` on real phones and a TV. What `Phone.tsx` and `Tv.tsx` are given may still change then. |
| **PR 4** | Continuous moves, such as dragging. The rules can already take them. |
| **PR 6** | Practice rounds. `setup` already gets `practice`, but no match uses it. |

- **Don't use the development server for real play.** It gives any phone the source files, rules included. The built game doesn't.
- **One game can take 3 minutes at most.** That is a trial value.

The reasons for all this are in the [Stage 6A plan](plans/stage-6a-minigame-architecture.md).
