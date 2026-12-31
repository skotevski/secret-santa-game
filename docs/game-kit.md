# Make a minigame for the party board

You make one folder. The kit finds it, tests it and keeps its secrets on the laptop. You don't edit any other file, so several people or agents can make different games at the same time.

**What works today:** making a game, checking it, and [playing it on real phones](#play-it) alone or with others, by itself or inside a match. **Not yet:** dragging and other fast moves, and practice rounds. [What comes later](#what-comes-later) says when.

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

```sh
npm run game:play -- parcel-recall --players 4 --bots 3
```

The second command makes a small finished game with three doors and one prize. The third checks it, and passes straight away. The fourth lets you play it on your phone. Now change it into yours, one file at a time, and check and play it again.

| Command | What it does |
| --- | --- |
| `npm run game:new -- <id> "<Title>"` | Makes `src/minigames/<id>/`. Refuses if the folder exists. |
| `npm run game:check -- <id>` | Every check for one game. Without an id, for all of them. |
| `npm run game:check -- <id> --since <commit>` | Also fails if anything outside your folder has changed since that commit |
| `npm run game:play -- <id>` | Builds it and lets you [play it on phones](#play-it) |
| `npm run game:list` | Every game with its status, rules number, fingerprint and formats |
| `npm run --silent game:list -- --seed 4242 --players 4 --rounds 10` | What a match with this seed would play in each round. The same every time. |

**About the last one.** Only games with `status: 'ready'` are picked. Rounds that none of them fits say `simulated`. Seven people play in teams of 2+2+2+1 and nine in 2+2+2+2+1. Add `--trio` for 3+2+2 or 3+2+2+2. Players go from 3 to 10, rounds from 1 to 100.

If a development server is running, restart it after adding or deleting a game.

## Play it

```sh
npm run game:play -- parcel-recall --players 4 --bots 3
```

1. Open the TV link from the terminal on the laptop.
2. Scan the code with your phone, in the same Wi-Fi. Or type the address under it.
3. Enter a name, pick a seat, and press **Start** on the laptop. Computer players take the other seats.
4. Press **I'm ready**, play, and see the result. **Play again** is on the phone and on the TV. Nobody has to scan again.

Ctrl+C stops it. After you change the game, stop it and run the command again.

| Option | What it does |
| --- | --- |
| `--players 4` | Everyone, computer players included: 3 to 10 |
| `--bots 3` | How many of them are computer players. Without it, all but one. `--bots 0` is for people only. |
| `--format onePerTeam` | Begins with this format. You can change it on the TV, before the start and after each round. |
| `--trio` | 7 or 9 players: one team of three instead of someone on their own |
| `--in-match` | A short match on the board. Your game comes at the end of round 1, and then the board goes on. |
| `--port 4102` | Another port. Give every game you play at the same time its own. |
| `--fresh` | Starts over instead of going on with the last game on this port |
| `--seed 7` | The same chance again, for the game and the computer players |
| `--address <ip>` | If phones can't reach the address that was picked |

- **Seats.** `--players 4 --bots 2` has seats for two people, who each scan the code. They may sit in one team or in two.
- **One per team.** A person always plays before a computer player. Two people in one team take turns. Everyone else watches. The TV shows who plays before the start.
- **Several at once.** Each game has its own port, saves and phones. A second start on a port in use stops with a message, and the first game goes on.
- **Going on later.** The same command opens the last game again, paused. Press **Continue**. Phones come back by themselves if their page is still open. If you changed the rules, or use other options, it starts a new one and keeps the old save.
- **Saves** are in `.data-minigame/<id>-<port>/`. You can delete that folder when the game isn't running.
- **Computer players** connect like phones. They get ready, play and come along to the next round. They get their own phone's screen and what the TV shows, and nothing else. After a restart in the middle of a game, they have forgotten what they saw.
- **It can stay a draft.** No other match picks it.

**On a new laptop:** install [Node.js](https://nodejs.org) 22.12 or newer, get the project, and run `npm ci` in its folder once. That needs the internet. Playing doesn't. If macOS asks whether Node may accept incoming connections, allow it.

## What goes where

| File | What goes in it | May import |
| --- | --- | --- |
| `game.ts` | Title, formats, length, instructions. Plain values, no code. | The kit's `contract` |
| `shared.ts` | Shapes and fixed numbers for the rules and the screens | The kit's `contract` |
| `server.ts`, `server/` | The rules, the answers and who won. `.ts` and `.json` files. | `shared.ts`, `server/`, the kit's `contract` and `server` |
| `Phone.tsx`, `Tv.tsx`, `ui/` | What people see | `game.ts`, `shared.ts`, `ui/`, styles, `assets/`, React, the kit's `contract` |
| `*.module.css` | Styles, next to the screens or in `ui/` | Other styles and `assets/` |
| `assets/` | Pictures, sounds and fonts | |
| `bots.ts` | A computer player that tries to win | `game.ts`, `shared.ts`, the kit's `contract`. Never the rules. |
| `rules.test.ts`, other `*.test.ts` | Your tests. Other endings, such as `.test.tsx`, are refused because they wouldn't run. | Anything in the folder except screens, the kit, Vitest |
| `README.md` | The brief, the secrets, and what nobody has tested | |

- **Phones can get everything except** `server.ts`, `server/`, `bots.ts`, tests and the README. Never put an answer anywhere else, not even in a file name.
- **Never import another game,** the match or another package. If you need something the kit doesn't have, stop and write down what and why.
- **The game has to work without the internet,** so nothing may load from a web address.
- **The rules and computer players can't use** `Math.random`, `Date`, timers, `console` or `fetch`. They get `draw` for chance, and the time with every call.

## How the rules work

The rules are in `server.ts`. Every function gets the state and returns something. **None may change the state it is given.** The state is plain data, so a restart of the laptop loses nothing.

| Function | What it does |
| --- | --- |
| `setup` | Gets the sides and `draw`, and returns the first state |
| `input` | Someone did something on their phone. Return a new state, or `{ refused: 'too_early' }`. Phones can send anything, so check all of it. Any short code will do: the phone says that the game didn't take it. Only `too_late`, `after_end`, `invalid_time` and `was_away` have a text of their own, about time. |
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

## How the screens work

`Phone.tsx` is on the phone of everyone who plays, and `Tv.tsx` on the TV. The match does the rest: Ready, the countdown, the time left, pauses, and whether a move counted.

| Phone | |
| --- | --- |
| `view` | What `phoneView` returned, which may be `null` if phones have nothing to show. Always `null` once there is a result. |
| `result` | `null` until the prize is paid, then what `outcome` returned. **Check this first.** |
| `send(data)` | Hands in a move. It is sent again if it gets lost, and counts once. |
| `sending` | A move is on its way. With one final answer, switch the buttons off meanwhile. |
| `me`, `name(id)`, `time()` | This player, anyone's name, and milliseconds since GO |

- **The TV** gets `view`, `result`, `name` and `time`. The result comes in the five-second reveal, and `view` stays.
- **A screen is taken away in every pause** and comes back afterwards. So keep nothing important only in React state. Whatever counts belongs into the rules.
- **Those who watch** see who plays and how much time is left. If they should see more, also export `Watch` from `Phone.tsx`. It gets what `watchView` returns.
- **If a screen breaks,** the match goes on around it. On a phone, the player can try again. On the TV, the match pauses, and the host decides.
- **Phones can be 320 pixels wide.** Buttons need at least 44 by 44.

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

## Computer players

Steve wants to try every game alone, with one phone, against computer players that really try to win. So `bots.ts` holds a strategy, not random taps. The same one plays in the checks and against people.

```ts
const bot: Bot<PhoneView, TvView> = ({ draw }) => {
  let remembered: number | null = null; // this player's memory
  return ({ t, phone, tv }) => {
    remembered = tv.shown ?? remembered;
    return phone.open && phone.mine === null ? { door: remembered ?? 1 } : null;
  };
};
```

**It knows only what a person in that seat could know:** its own phone, the TV, the time since GO, and what it remembers. It never gets the state, the rules, another phone or what comes next. The kit makes sure of this:

- `bots.ts` can't import the rules.
- Every screen reaches it a fifth of a second late, because nobody reacts faster.
- The check plays every seat again, alone with its own screens. If it moves differently, it knew something else. So keep its memory inside the function, as above.

**Make it play like a person.**

- Let it think before it moves, and slip now and then. Use `draw` for both. Each player has its own.
- It sends what the phone would send, and `input` checks it in the same way.
- If people can only move so fast, limit its speed too. Steer towards the next gate, don't jump there.
- Leave nonsense to the kit. It sends that by itself.

**Show that it tries to win,** in `rules.test.ts`:

| | What it shows |
| --- | --- |
| `strategy('remembers the door', bot, [...])` | With these screens, most of twenty players make this move. Give at least two examples with different moves, and one where it has to wait. |
| `beatsWeak('players who only guess', { card, rules, bot }, weak)` | It wins clearly more often than a weak strategy that, for example, ignores the TV |
| `noWeakControl('why')` | Instead of `beatsWeak`, if no strategy can be better, as with pure luck |

The starter's [`bots.ts`](../src/minigame-kit/template/bots.ts) and [`rules.test.ts`](../src/minigame-kit/template/rules.test.ts) show all of this. To play some seats with a script that stands for people, give `playGame` other players in `bots`.

**What computer players can't do.** They can't talk, point or agree on something. If your game needs that, say in the README what one person can still try alone, and what needs a second person.

## What the check tells you

```text
Whole project
  ok    types    no errors

Parcel Recall (src/minigames/parcel-recall)
  ok    files    every file and import is allowed
  ok    tests    4 of your own
  ok    secrets  7 checks of who may see what
  ok    players  4 checks of what they do, control: beats players who only guess
  ok    rules    380 games with 2 to 10 players. Of 60 with everyone there, 60 tied and 0 had no winner. Usually 3.3 s, views up to 0.1 KB
  ok    screens  4 files, 2 KB, none of them from the laptop's side
  ok    draft    rules 1, fingerprint 1adaaf9f82a7
```

- **`rules`** plays every format with every allowed group from 3 to 10 people. It also sends nonsense, leaves players out, brings them back, and saves and reloads after every step.
- **Every seat has to play.** Passing in one game is fine. A computer player that makes no accepted move in 20 games fails the check, for every format and every group.
- **`screens`** builds your phone and TV files and looks at what is really in them.
- **The first problem stops the check** and says which file, or which group and seed.
- **Look at the numbers too.** Many games that end tied or without a winner, or a very short usual length, often mean that something is off. The starter ties on purpose, because everyone who remembers the door wins.

It can't tell whether a game is fun, readable or fair, or whether the computer players are good opponents for people.

## What the match does with your game

- **Your game gets all moves in one order:** by the millisecond in which they reached the laptop, then by player, then by number. Whatever was due before them happens first.
- **`at` is when the player did it,** and at most a second before it arrived. So a deadline has to stay open for a second, as in `nextAt: gate + 1000`.
- **Someone who was left out before GO** is still in `sides`. Your game hears of it with `away(state, player, true, 0)`. Their score becomes null whatever you return, so never let a side win through them alone.
- **Someone who drops out later** stops the game for everyone. If the host goes on, `away` tells your game. Keep what they had, and let them play on if they come back (Q401 A). The match refuses their moves while they are away, and afterwards any move from before their return. In `away`, first settle whatever was due before that moment. Otherwise a gate from the time away could still count.
- **An error in your rules** ends the attempt. The host can restart it, and after a second failure end the round without a result (Q403 A). An empty list of winners counts as an error. Return `'none'` if nobody won.
- **The terminal names the function that failed and the lines,** never the error's own words, because they could contain an answer.

## The fingerprint

A saved match remembers the fingerprint of every game it may use, and doesn't open if one has changed. It changes with anything that could change a result: `server.ts`, whatever that imports, and the formats, players, length, skill, restart and rules number. It stays the same when you change the look, the title, the instructions or the status.

Even tidying up the rules changes it. That is on purpose. Raise `rules` as well when the same moves could give another result, so that people notice.

## Before you hand it in

- [ ] `npm run game:check -- <id> --since <the commit you started from>` passes
- [ ] The tests cover a tie, nobody scoring, and your own special cases
- [ ] Every secret has a `secret` test, and the README lists them
- [ ] The computer players try to win, and the README says what one person can try alone against them
- [ ] It can be played by touch, without sound, without relying on colour, and with reduced motion
- [ ] You have played it with `game:play`, by itself and with `--in-match`
- [ ] The README says what is untested, and which phones you tried
- [ ] `status` stays `'draft'` until people have played it on phones. Every new match may pick a `ready` game.

## What comes later

| When | What |
| --- | --- |
| **PR 4** | Continuous moves, such as dragging. The rules can already take them. |
| **PR 6** | Practice rounds. `setup` already gets `practice`, but no match uses it. |

- **Don't use the development server for real play.** It gives any phone the source files, rules included. `game:play` always builds the game first.
- **One game can take 3 minutes at most.** That is a trial value.

The reasons for all this are in the [Stage 6A plan](plans/stage-6a-minigame-architecture.md).
