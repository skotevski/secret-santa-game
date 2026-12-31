# Board test with computer players · How it works

`npm run board:play` plays a whole match on the board with computer players in the seats that people leave free. It is a testing tool for the greybox. Ordinary matches can't use any of it. Steve's recipe is in the [play guide](greybox-guide.md#try-a-whole-match), and the assignment is the [plan](plans/board-playtest.md).

| Part | Where |
| --- | --- |
| The command | [`board-play.ts`](../scripts/board-play.ts), and [`gameApp.ts`](../scripts/gameApp.ts), which it shares with `game:play` |
| What a computer player decides, and how it judges a position | [`policy.ts`](../scripts/board/policy.ts) and [`outlook.ts`](../scripts/board/outlook.ts) |
| What it may know | [`view.ts`](../scripts/board/view.ts) |
| When it presses, sending again, getting stuck | [`runner.ts`](../scripts/board/runner.ts) |
| Seats, length and the draft that a test was given | [`engine/playtest.ts`](../src/engine/playtest.ts) |

## Who does what

Every command of the match, who gives it, and what a computer player does. **Safe answer** is what it falls back on if its own reasoning fails or is refused twice. Unless something else is named, the tests are in [`boardPolicy.test.ts`](../tests/boardPolicy.test.ts), and [`boardPlay.test.ts`](../tests/boardPlay.test.ts) plays all of it in whole matches.

### On a phone

| Step | Who, and what they see | What it decides by | Safe answer |
| --- | --- | --- | --- |
| Ready, opening dice | Everyone, their own | Only one button | The same |
| Roll, extra roll | Whoever decides for the pawn | Always first, so that items can be judged by the roll | The same |
| Use an item | The same, after the roll and before walking. Targets are private | What it does now against keeping it | Walk |
| Pass an item to the partner | Whoever holds the bag, at any time in a turn | Only if the other pawn gains clearly more. Each copy once a turn | Doesn't |
| Accept, decline or replace for a passed item | Whoever has the full bag. Blocks the turn | Better than its worst item | Decline |
| Take back a passed item | The sender | Only if whoever has to answer left | – |
| Road, or a rival's road after a Detour | Whoever decides for the pawn | The star, then what lies on the way | The first road |
| Lever | The same | Whether its own ways get better more than the rivals' | Leave it |
| Star, Counterfeit | The same | Buys, unless a Price Surge will end in time. Half price if the risk is worth it | Pass |
| Shop, market, free item | The same. The offers are private | Worth more than its price. A price that the star needs counts more | Leave |
| Defend, for 5 seconds | Whoever holds the protection | What it would lose against keeping it. Time runs out by itself | Let it happen |
| Casino: wager, credit, stars, vaults | Whoever decides for the pawn | More than it must only if a win would pay for a star in reach. Stars only when behind | Leave, later, decline, keep, stop |
| Duel: rival, stake, raise, reply | Either side's player | The leader. Raises if a win would pay for a star, accepts what it can afford | Keep |
| Solo: standard or hard | The mover | Hard if only the bigger prize helps enough | Standard |
| Swap places, remote lever, make room | The winner | Whether the position gets better | Leave |
| Boss: card, switch, nominate | The mover, or the team | Any card. Someone who is here | The first |
| Reel | Whoever is named | Aims at the entry it wants, up to one and a half entries off, as people are | Stops it |
| Bet, change it, take it back, for 10 seconds | Teams that aren't in the contest. Amounts are private | Only if a win would pay for a star in reach. Three changes at most | Doesn't |
| Bid, for 15 seconds | Everyone. Bids are private | By what the penalty would cost. Leaves a teammate's bid | Doesn't |
| Scheduled minigame | Whoever plays the round | The game's own `bots.ts`, with the TV's picture. It watches if it isn't chosen | – |
| End the turn | The mover | At once at `fast` and `instant`, but not while a person in the team could still pass something. Otherwise after 5 seconds by itself | Waits |
| Name, team name, seat, play again | People only | Never | – |

### On the laptop, only by the host

| Step | How it goes on |
| --- | --- |
| Start | The host, once every person has a seat |
| Turn order, result of a round | **Start round …**, or by itself after a moment |
| Pause, resume, continue after a restart | Only the host |
| Everything for somebody who is missing: open dice, roll, let a teammate answer, go on without them in betting, a bid or a game | Only the host. Computer players never ask for it |
| Restart or end a broken minigame, skip its reveal | Only the host |
| Wheel, format, match settings, remove a player | Not used here. Seats and settings come from the phones and the command |

**By itself:** playback, the end of betting, bids and defending, the handoff, payouts and the final standings. A reel runs until somebody stops it.

## What it may know

`viewOf` takes the message to its own phone and leaves out the test's settings and the log. So it doesn't know which rounds the draft comes in. Odds count only where phones show them: casino games, contests, bets and the Boss. For a Heist on a star it assumes an even chance.

- It connects like a phone, with a key that opens only the computer players' seats.
- Its own chance comes from its seed and what it is for, never from the match.
- Nothing of it is in the files that phones load.

## If something goes wrong

- **It looks again right before it presses,** and presses only if the same thing is still asked.
- **A press without an answer** is sent again under the same id, so it counts once.
- **After two refusals** it gives the safe answer. After five tries the TV and the terminal say which computer player is stuck on which kind of step, and never what about. It then tries every ten seconds. Tries count for the situation it is in, so changing its answer doesn't start the count again. They start again once a press is accepted or something else is asked. Bets, bids and passing items never count, because nobody waits for them.
- **People** never show there. The match waits for them as always, and nobody answers for them.
- **A pause, a new room or a lost connection** drops every press that is on its way.

## Compared with the Round 39 players

The [study's players](round-39/policy.cjs) were made to measure balance inside a simulation.

| Carried over | Left out |
| --- | --- |
| Keep coins back for the star while shopping. The study's balanced player kept 60% of the price, and this one compares what the coins and the item are worth | Reading and changing the simulation's state directly. Here every step is a command that the match can refuse |
| Movement items are worth more near the star, and some items nothing near the end | Scripted shopping, bids and stakes |
| Replace the least useful item, or make room by passing one to the partner | Styles that exist only for the study, such as one that never shops |
| | A visit with two purchases planned at once. It now looks again after each |

It is one balanced player. It isn't tuned to win, and its results say nothing about balance.

## Settled as engineering

- **The setup is part of the save.** The rules version stays `greybox-19`, and ordinary saves and those of `game:play` look the same as before.
- **A saved match is never replaced silently.** With other settings, another seed or another version, the command stops and says which settings the match has. `--speed` may change.
- **A save that can't be opened stops the command as well.** That is a damaged or missing file, or a match that can't be played back. Its files stay exactly as they are, and the message says how to go on. Only `--fresh` starts over. The ordinary game and `game:play` still move such a save aside and open a new room.
- **Every port has its own link for the TV,** which stays the same after a restart. `HOST_KEY` counts only for the ordinary game and `game:play`, so the link of one board test never opens another.
- **Seats replace the wheel.** Everything after it is an ordinary match.
- **The draft is used in every round for everyone,** including the last. Rounds with one player from each team, their players and the order stay as drawn. The TV lists the rounds in the introduction, so people can see them early, and then always says when it comes next.
- **Who plays for a team is the ordinary draw,** so a person isn't preferred as in `game:play`.
- **`--seed` repeats the match's chance and the computer players' decisions,** as long as people press the same. A reel depends on the exact moment, and so may what follows. Real matches with the same seed can therefore differ.
