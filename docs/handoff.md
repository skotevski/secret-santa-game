# Party board handoff · Q1–403

**Milestone 2 Stages 1 to 5E are merged, and all 84 spaces do what the rules say.** For Stage 6A, the [minigame kit](#stage-6a--minigame-kit--merged) and the [round engine](#stage-6a--round-engine--merged) are merged. So are the [screens and `game:play`](#stage-6a--minigame-screens-and-gameplay--merged), and [Parcel Recall](../src/minigames/parcel-recall/README.md), a first game that is still a draft. No minigame is approved yet, so nothing changes in an ordinary match. The [board test with computer players](#board-test-with-computer-players--built-awaiting-review) is built and awaits independent review. Physical testing of [Stage 3](greybox-guide.md#stage-3-checks), [Stage 4](greybox-guide.md#stage-4-checks), [Stage 5A](greybox-guide.md#stage-5a-checks), [Stage 5B](greybox-guide.md#stage-5b-checks), [Stage 5C](greybox-guide.md#stage-5c-checks), [Stage 5D](greybox-guide.md#stage-5d-checks) and [Stage 5E](greybox-guide.md#stage-5e-checks) is still outstanding. Steve handles it separately. Every further part of Stage 6 needs Steve's approval first. Read the [approved sequence](roadmap.md#approved-greybox-stages) before starting work. To play it, follow the [greybox guide](greybox-guide.md).

**Workspace** — Use the repository root and start new work from updated `main`. Preserve unrelated changes. The root `HANDOFF.md` describes the older production game.

## Board test with computer players · Built, awaiting review

**One person with one phone can now play a whole board match,** in a team with a computer player, from the opening dice to the final standings. A second person can take any other seat. Built to the [plan](plans/board-playtest.md). Steve's recipe is in the [play guide](greybox-guide.md#try-a-whole-match). [How it works](board-playtest.md) has the map of every command and what a computer player does with it.

| Kind | Result |
| --- | --- |
| **All unit and network tests** | 2,305 of 2,305 on `f4293f1`, of which 91 are new. The 83 Round 39 tests, typecheck, build and foundation demo pass too. |
| **Browser** | 124 of 124 on `f4293f1`, in one run, one test at a time with no other test running (45.8 minutes). Before Astra's review it was 123 of 124 on `6fd6ab8`: Tap Frenzy of the original game got 0 coins instead of 4. It comes and goes, and failed in one of three tries on `main` as well. Later commits change only documents. |
| **Whole matches on the built game, with simulated phones over the network** | Three of 10 rounds with one person and seven computer players (9 to 14 minutes each), one of 10 rounds with two people and two computer players, and one of 40 rounds with a team of three (32 minutes). They ran on `96d94f3`, before the last changes to the TV's introduction and the fixes after Astra's review, except the one with two people, which used a slightly older version of the decisions. 866 decisions by computer players: none refused, none stuck. The host only pressed **Start**. |
| **Whole matches in memory, on a clock that jumps** | All ten layouts from 3 to 10 players, matches of 1 and 100 rounds, and 24 matches of 40 rounds: no refused press. |
| **Physical** | Nothing has been tested on real phones, a TV or real Wi-Fi. |

- **In browsers:** one phone and seven computer players from the code on the TV to the standings, once also with 10 rounds (6.7 minutes). Two people in one team play a real round of Parcel Recall that the test was given, get paid once and go on. A match stopped and continued with the same command while another runs beside it.
- **Computer players bought and used things for real.** In the 10 rounds with seed 1 they bought three stars and four items, used one and passed four on.
- **Money after a restart.** The program is stopped while a computer player decides about a shop or a star, and again after it paid. It pays once.
- **After Astra's review:** a computer player that can't get on always tells the host after five tries, also if it changes its answer in between. Every port has its own link for the TV, even if `HOST_KEY` is set. A save that can't be opened stops the command and stays as it is.
- **Secrets.** If only a rival's bag or a rival's secret bid in a Boss Auction changes, what a computer player knows and decides stays the same, to the letter. The files that phones load contain none of its reasoning and no keys.
- **Three questions came up rarely or never in whole matches:** the invitation to play for stars, playing on for more, and credit. Fixed positions test those, as well as every other kind of answer that depends on the situation.
- **Pace.** In simulations of eight players, the whole table bought about 1 star in 10 rounds, 4 in 20 and 11 in 40. That is how the board is, and nothing was changed.

**Limits**

- **Nothing here was tested on a real phone, a TV or real Wi-Fi.** Steve does that.
- Computer players are one balanced opponent. They don't talk, plan together or tune the rules, and their results say nothing about balance.
- They don't take over for a person who leaves. The match waits, as always.
- After a restart in the middle of a minigame they have forgotten what they saw, as with `game:play`.
- There is no match with computer players only, and no report at the end apart from the line in the terminal.

**Next.** Astra reviews this, and Steve merges and plays it.

## Stage 6A · Minigame screens and `game:play` · Merged

**One person can now try a minigame alone:** one command, one scan, one phone, against computer players that try to win. Then play again without scanning. This is PR 2B of the [plan](plans/stage-6a-minigame-architecture.md#the-pull-requests), built to [this assignment](plans/stage-6a-minigame-screens.md). How to use it is in the [kit guide](game-kit.md#play-it). Steve's test with a real phone is in the [play guide](greybox-guide.md#try-one-minigame).

| Part | Where |
| --- | --- |
| Phone and TV screens of a minigame | [`Minigame.tsx`](../src/client/greybox/Minigame.tsx) |
| Seats, start and result when trying one game | [`Playtest.tsx`](../src/client/greybox/Playtest.tsx) |
| Numbering moves and sending them again | [`moves.ts`](../src/shared/moves.ts) |
| Noticing a phone that goes quiet | [`signs.ts`](../src/server/signs.ts) |
| Prepared teams, who plays, one round in a match | [`engine/playtest.ts`](../src/engine/playtest.ts) |
| The command | [`game-play.ts`](../scripts/game-play.ts), with its own small server in [`server/playtest.ts`](../src/server/playtest.ts) |
| Computer players over the network | [`gameBots.ts`](../scripts/gameBots.ts) |

**What the screens do**

- **Getting ready.** The TV shows how to play, who plays with whom and who isn't ready. A phone can only press Ready once the game has loaded on it. If it doesn't load, there is **Try again**, and the host can go on without that phone once somebody is ready.
- **Moves.** The phone says **Sending…**, then **✓ Counted** once the move is saved, or why it didn't count.
- **Pauses.** Every pause covers the game on all screens. The TV says what it waits for and offers only what the host can do now. Then it counts down again.
- **A phone that goes quiet.** Phones say four times a second that they are there. After one second without that, the game stops, although the connection still looks open. It goes on when the phone is back. Someone who only watches never stops it.
- **A TV that can't show the game** pauses the match. The host can open the page again or go on without a picture.

**Settled as engineering**

- **Forcing a game or a seat isn't possible in an ordinary match.** Only `game:play` can, and it runs a server program of its own.
- **Computer players are outside programs with a key.** They get their own phone's screen and what the TV shows during the game. They never get the result early.
- **One per team.** A person always plays before a computer player. Two people in one team take turns.
- **A game on its own pays coins as well,** so that the result looks as it will in a match. They mean nothing.
- **At least one seat is for a person.** The checks already play games with computer players only.

**Saves.** The rules version stays `greybox-19`, and ordinary saves look the same as before. Saves of `game:play` are in `.data-minigame/`, one folder for each game and port, and say what they were opened with.

**A mistake that this found, now fixed.** Starting a second server on a port in use wrote into the save of the first one before it failed. This held for ordinary matches too. Now it stops with a message and changes nothing.

**Limits**

- **Nothing here was tested on a real phone, a TV or real Wi-Fi.** One second may be too strict there. It is `silentMs` in `MINIGAME_RULES`.
- Only single answers. Dragging and other fast moves come in PR 4.
- Computer players can't talk. A game that needs that also needs a second person.
- After a restart in the middle of a game, computer players have forgotten what they saw.
- On the board, computer players do as little as possible and never bet.

### Evidence for the screens

| Kind | Result |
| --- | --- |
| **All unit and network tests** | 2,127 of 2,127, of which 111 are new. Two runs just before had one and two tests over their limit of 5 seconds, while other programs kept the laptop very busy. The 83 Round 39 tests, typecheck, build and foundation demo pass too. |
| **Browser** | 120 of 121 on `4ca6e18`, in one run, one test at a time with no other test running (44.4 minutes). All 10 new tests pass. Only Tap Frenzy failed. Later commits change only older unit tests and documents. |
| **Physical** | Nothing has been tested on real phones, a TV or real Wi-Fi. |

- **In browsers,** each with its own TV and phones: one person and three computer players, two and two, only people, one player per team with others watching, ten seats with long names, two different games at once, and one game inside a match.
- **Silence.** Ten simulated phones on this laptop, 36 tries. The game stopped 1,008 to 1,103 ms after the last sign, half of them within 1,059 ms. With signs delayed at random by up to 0, 500 and 700 ms, there was no false stop in 50 seconds each. Real Wi-Fi can be worse.
- **Stopping the laptop program** during a game, in the reveal and after paying: it comes back paused, with every confirmed move and one prize.
- **Secrets.** Two matches that differ only in the hidden answer send every phone exactly the same, to the byte, until the TV shows it. What the TV shows differs for exactly that second. The files that phones can load contain none of the rules' words.
- **Computer players.** One that sees another answer on the TV makes another move, and up to then does the same. Without seeing the TV, the starter's strategy is right about one time in three, and more than three in four with it. In 24 whole matches they never got stuck.

**Browser failures**

- **The Boss, after a restart,** failed once in the run on `8072cdd`, before the review. This was the test, not the game. While a match is paused, a banner on the phone moves the buttons 89 pixels down. The test tapped just as the banner went, so the tap came too early and nothing was taken. `main` behaves the same. The test then passed 10 of 10 on `main` and here, before any change. It now waits for the banner to go, and every test that uses that step was run again: 9 of 9.
- **Tap Frenzy** of the original game: Blue gets 0 coins instead of 4. Known, and it comes and goes on `main` as well.

**After Astra's review of `7853144`.** Each case was reproduced first, with a test that failed.

- **A phone could say "Sending…" for ever** if a game refused a move with one of the match's own words, such as `slow_down`. The answer now says whether the refusal is saved, also when it is asked again.
- **A game with nothing to show (`null`) stopped every computer player,** and hid the buttons on phones. Screens now hear whether they are covered, so empty is something else.
- **Computer players never got ready in a new room.** They forget everything when their room closes, and still remember through a pause.
- **A test counted the repeats** of a computer player that hadn't yet seen its own answer. It now looks at what each one says.

**Older tests that changed.** Tests that compare a whole answer or view now name `saved` and `covered`, so they also check which refusals use up a number. The simulated phones in `roundRoom.test.ts` now say that they are there, as real ones do. The step after a restart in the browser tests waits as described. No expected result was relaxed.

**Next.** Merged in [PR #23](https://github.com/skotevski/secret-santa-game/pull/23). The first game made with it, [Parcel Recall](../src/minigames/parcel-recall/README.md), was merged as a draft in [PR #24](https://github.com/skotevski/secret-santa-game/pull/24).

## Stage 6A · Round engine · Merged

A real minigame can now end a round. The match picks it, runs it, saves it, recovers it after a crash and pays it once. Steve merged this in [PR 22](https://github.com/skotevski/secret-santa-game/pull/22). It changed nothing in play, because no game existed and there were no screens for one.

This is PR 2A of the [plan](plans/stage-6a-minigame-architecture.md#the-pull-requests), built to [this assignment](plans/stage-6a-round-engine.md). Steve authorised it after merging the kit.

| Part | Where |
| --- | --- |
| Picking games, one attempt from getting ready to paying | [`minigames.ts`](../src/engine/minigames.ts) |
| The order of moves and deadlines, and every refusal | [`attempt.ts`](../src/engine/attempt.ts) |
| Moves that wait to be saved | [`desk.ts`](../src/engine/desk.ts) |
| The `contest` phase, batches and pauses in the match | [`match.ts`](../src/engine/match.ts) |
| Which games a room may use | [`catalogue.ts`](../src/server/catalogue.ts) |
| Old saves that are kept | [`journal.ts`](../src/server/journal.ts), [`room.ts`](../src/server/room.ts) |
| Timings and messages | [`shared/minigame.ts`](../src/shared/minigame.ts) |

**One round**

1. Everyone who plays presses **Ready**. There is no time limit. The host can go on without someone, who then gets no score, and the round doesn't count as played for them.
2. Three seconds of countdown, then the game.
3. It ends when everyone is done, or one second after its time is up. The result is saved, and then shown on the TV for five seconds. No phone, wallet or log gives it away before that.
4. The prize is paid once. The result stays for 12 seconds or until the host goes on.

All of these times are trial values. They are together in `MINIGAME_RULES`.

**See what a match would play**

```sh
npm run --silent game:list -- --seed 4242 --players 4 --rounds 10
```

It uses the same code as the match. Add `--trio` for the layout with a team of three, at 7 or 9 players. Today it says `simulated` ten times.

**Decisions**

- **Q402 A** is Steve's: [tied winners share one win in the odds](board-design.md#stage-6a--q399-to-q403). Made-up results have one winner, so their odds are the same as before.
- **Q400 A, Q401 A and Q403 A** are now in use. They are Astra's, under Steve's delegation, and Steve can overrule each one.
- No new question came up. The next unused number is Q404.

**Settled as engineering**

- **All games of a match are picked when it starts,** and stay hidden. So a match never changes its mind.
- **The host may leave everyone out.** The game's own rules then decide, which usually means no winner.
- **Someone who was left out can still press Ready** until the countdown begins.
- **Somebody whom the host went on without** can't make a move until they are back, and after that can't claim one from before. What they had stays (Q401 A).
- **After a player comes back** to a game that waited for them, the countdown runs again before the game goes on. Nobody can see the game while it stands still.
- **Attempt 2 needs everyone ready again.**
- **People who only watch without a seat** hear that a game is on, and get no view of it.
- **A failed save at GO or at the end of the reveal** also pauses the match after a second, so nothing starts minutes late.
- **A phone or TV that comes or goes while saving fails** is remembered with its time, and saved before anything else happens. This now holds for the whole match, not only for minigames.

**If the laptop crashes in the middle of a game,** it comes back paused, at the last saved moment. Every confirmed move is there. A move that wasn't confirmed can be lost, and the game clock can go back by up to one second. Nothing is drawn again.

**Saves and open pages.** The rules version is now `greybox-19`. Older greybox saves won't load. Finish or drop any match first, then reload every TV and phone page.

- **Saves that can't be opened are no longer deleted.** Until now, one disappeared after five newer rooms. They move to `.data-greybox/journals/kept/`, and nothing there is ever deleted by the game. The terminal says which game and version it needs.
- **The first line of a save** names every game the room may use, with its fingerprint, and the code version. A changed or missing game closes old matches. A new one never enters a running match.
- **Going back to an older version:** the older code deletes all but the five newest files in `journals/`, but doesn't look in `journals/kept/`. So first move the `.jsonl` files you want to keep in there. To open one again, stop the server and set `.data-greybox/current.json` to `{"file":"kept/<name>.jsonl"}`.
- **The original game's saves** aren't touched.

**Limits**

- Only single answers. Dragging and other fast moves come in PR 4.

### Evidence for the round engine

| Kind | Result |
| --- | --- |
| **All unit and network tests** | 2,016 of 2,016, of which 150 are new. The 83 Round 39 tests, typecheck, build and foundation demo pass too. |
| **Browser** | 110 of 111 on `2d72fb7`, in one run, one test at a time with nothing else running (39.6 minutes). The one that failed is the original game's Tap Frenzy test, as in the run before the review. Only documents changed after it. |
| **Physical** | Nothing has been tested on real phones or a TV. |

- **Any order of saving gives the same game.** 40 made-up streams of moves, each cut into saves in 50 random ways: between moves of one millisecond, with 16,691 failed saves, repeats, and pauses in 30 of the streams. In 10 of those, a player drops out, the host goes on, and the player comes back. All 2,000 gave the same state, answers, result and prize as one ordered run. So did replaying what was written down.
- **A mistake that this found, now fixed.** A move that was sent again could get another answer, depending on whether the first one was saved yet.
- **Crashes.** The files of a running room were copied while people got ready, in the countdown, during the game, in the reveal and after paying. Each copy opened, went on and paid once.
- **Whole matches** with every team layout from 3 to 10 people. Who plays, prizes and attendance add up.
- **An outage of five minutes** ends in the same state as one of two seconds.
- **Secrets.** Changing a hidden value changes nothing that any other screen is sent.
- **Going back.** The previous version and this one ran in turn on one folder, with real files. Its save survived 18 newer rooms, 9 opened by each version, and then opened again in the previous version.
- **Speed.** Ten players at the full 20 moves a second cost about 0.7 ms a move on this laptop, or 15% of one core. That is about 3 MB of save file for a game of 15 seconds. Real games with single answers send far less.
- **Tap Frenzy** failed 4 of 9 times on `main` and 4 of 9 here, in turns. Blue gets 0 coins instead of 4, as before.
- **One run was wasted.** Two halves of the unit tests side by side overloaded the laptop, and 21 tests ran past their time limits. They pass in the normal run.

**After Astra's review of `9836037`.** Every case was reproduced first. 15 of the 19 new tests in [`roundReview.test.ts`](../tests/roundReview.test.ts) failed before the fix, and the other 4 are controls.

- **An absent player could still score,** and could claim moves from the time away after coming back.
- **A lost connection was forgotten if it couldn't be saved,** so a game could begin without that player.
- **A second without saves at GO didn't pause the match** if saving worked again before the clock looked.
- **A screen error in the reveal broke the next round's game,** and one during play was forgotten if it couldn't be saved.

**Who tests what.** Astra passed on that Claude now runs the full browser suite and publishes the evidence. Astra reviews that and runs targeted checks.

**Older tests that changed.** `odds.test.ts` hands over a list of winners instead of one. `table.ts` can open a match with games. The test that `game:list --seed` was refused now tests what it lists. No expected result was relaxed.

## Stage 6A · Minigame kit · Merged

Anyone can now make a minigame in a folder of its own, without editing a shared file. The [guide](game-kit.md) is all an author needs. The [plan](plans/stage-6a-minigame-architecture.md) has the design, the reasons and the next parts.

**This is PR 1 of that plan, the kit.** Steve merged it in [PR 21](https://github.com/skotevski/secret-santa-game/pull/21). It changed no match and no save.

| Part | Where |
| --- | --- |
| What a game and the match agree on | [`contract.ts`](../src/minigame-kit/contract.ts) |
| Starter game | [`template/`](../src/minigame-kit/template) |
| Shared tests that play whole games | [`testing.ts`](../src/minigame-kit/testing.ts) |
| Tests for secrets | [`secrets.ts`](../src/minigame-kit/secrets.ts) |
| Computer players that try to win, and tests for them | [`players.ts`](../src/minigame-kit/players.ts), [`strategy.ts`](../src/minigame-kit/strategy.ts) |
| Finding games, fingerprints | [`games.ts`](../scripts/games.ts) |
| Which file may import what | [`gameFiles.ts`](../scripts/gameFiles.ts) |
| What really reaches phones, styles | [`gameScreens.ts`](../scripts/gameScreens.ts) |
| Commands | `game:new`, `game:check`, `game:list` |
| Tests | [`gameKit.test.ts`](../tests/gameKit.test.ts) |

**Computer players.** Steve wants to try each game alone with one phone against them. Astra passed this on. Every game now needs a strategy that tries to win with only what a person could see, and a test that shows it. This runs in the checks, and `game:play` lets people play against them.

**Decisions**

- **Q399 A** is Steve's: [touch first, motion tested separately](board-design.md#stage-6a--q399-to-q403).
- **Q400 to Q403** came into use with the [round engine](#stage-6a--round-engine--merged).

**Also changed**

- **Every build, test run and development server** looks for games first and stops if one has a mistake. So does `npm run typecheck`.
- **The build stops** if any file from the laptop's side ends up in the files for phones. This covers the whole app, not only minigames.

**Temporary.** A game can take 3 minutes at most.

**Not tested.** Real phones, a TV, and two agents working at the same time.

### Evidence for the kit

| Kind | Result |
| --- | --- |
| **Kit tests** | A new game passes unchanged. Every mistake in the plan's tables is refused, and so are planted answers, 29 forbidden imports or pieces of code, and 17 broken versions of the starter game. |
| **All unit and network tests** | 1,866 of 1,866 after Astra's review. Two earlier full runs had one timeout each, see below. The 83 Round 39 tests, typecheck, build and foundation demo pass too. |
| **Browser** | 110 of 111. The one that failed is the original game's Tap Frenzy test. |
| **Astra's own run** | On `f0516cc`: 1,843 unit and network tests, and 111 of 111 browser tests one at a time, Tap Frenzy included. |
| **Physical** | Nothing has been tested on real phones or a TV. |

- **The browser tests ran in three parts at the same time,** each in its own copy with its own port, build and saves. Tap Frenzy and the pacing test ran alone afterwards. They ran on `40e0d2c`. Later changes to the kit left the built app exactly the same.
- **Tap Frenzy** fails the same way without the kit: 9 of 10 runs on `main`, and 5 of 10 here. Blue gets 0 coins instead of 4.
- **The shared-wallet test timed out in 2 full runs of this branch,** once with other checks beside it and once alone. Its limit is 5 seconds. Astra saw the same in Stage 5E. In two runs each, in turn, it took 3.4 and 3.7 seconds on `main` and 3.5 and 3.3 here, and everything passed. So the kit doesn't seem to slow it, but it can still fail on a busy laptop. The limit is unchanged.
- **A mistake in the shared tests, found and fixed.** All their random numbers were the same, so a player who guessed always found the prize. The new comparison with weak players showed it. Real matches start each sequence differently and were never affected.
- **Both example games of the plan** were tried outside the project with the new computer players. In 100 games each, they beat weak ones by 151 wins to 2 in Parcel Recall and 128 to 0 in Ribbon Run.

**After Astra's review of `f0516cc`.** Each problem was reproduced first and has a test now.

- **A computer player could sit out every game with two sides** and still pass. Now every seat has to play in every format and group, and leaving and practice are tested even if someone passes.
- **A failing `.test.tsx` file was ignored.** Test files with another ending than `.test.ts` are refused.
- **A title such as `Choose from "A" and "B"`** was taken for an import and stopped every build. Imports are now read with the parser that comes with Vite.
- **Found while fixing:** a game counted as stuck when one player only passed. Now everyone has to have moved or left first.

The built app is still exactly the same, so the browser tests weren't run again.

## Stage 5E · Lucky, Unlucky and Regional Events · Merged, physical test outstanding

The last 11 spaces work. Lucky and Unlucky spin a visible wheel. Three Event spaces change the board for a while, with new and closed roads, a toll, a trap and a market. The [reference](greybox-stage-5e/wheels-and-events.md) has every rule, share, fallback and safeguard, and an [audit of all 84 spaces](greybox-stage-5e/wheels-and-events.md#audit-of-all-84-spaces).

![Four Events running at once](greybox-stage-5e/tv-running.png)

**Decided in this stage** ([reasons and alternatives](board-design.md#stage-5e--q390-to-q398))

| | |
| --- | --- |
| **Q390 A** | The study's wheels, with their real shares on screen. One extra roll a turn. |
| **Q391 A** | 5 coins instead of anything impossible, and the TV says why |
| **Q392 A** | A sale or surcharge of 3 coins counts for one whole shop visit |
| **Q393 A** | The study's Events with equal chances. Look at them again after physical playtests. |
| **Q394 A** | The market sells the West shop's shelf, one item for each pass |
| **Q395 A** | An Event that can't matter is drawn again. If none can, nothing happens. |
| **Q396 A** | All price changes add up before the lowest price applies |
| **Q397 A** | The wheel's price change works at the market too |
| **Q398 A** | The market counts as the shop that a Boss penalty makes a team miss |

Smaller choices [settled as engineering](board-design.md#stage-5e--q390-to-q398) are listed for Steve.

**Temporary.** Nothing in this stage has a made-up result. The Events' chances and amounts are trial values.

**Also changed**

- **Roads** are worked out from the board with its Events, everywhere: rules, previews, levers, items and shops.
- **What is for sale near the end** rules out less, because one more roll or a changed road is possible (Q254). A few items and prizes now count as useful where they didn't before.
- **A Loyalty Card** that would save nothing stays in the bag, in every shop.
- **The TV's introduction** mentions the wheels and Events on its last card.
- **Scenario `solo-last`** gives the item prize to the last team. For the others, a Shield or Safety Net can still be of use now.

**Saves and open pages.** The rules version is now `greybox-18`. Older greybox saves won't load. Their files are kept, and a new room opens. Finish or drop any match first, then reload every TV and phone page.

### Evidence for Stage 5E

| Kind | Result |
| --- | --- |
| **Automated** | 1,716 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. |
| **Browser** | 110 of 111 pass on commit `6c0786c`, in one run, one test at a time with nothing else running (39.3 minutes). The one that failed is the original game's Tap Frenzy test, which fails as often on `main`. Only documents changed after it. |
| **Astra's own run** | On `05037df`: 1,716 unit and network tests, and 111 of 111 browser tests in 40.7 minutes, Tap Frenzy included. An earlier unit run had one timeout, which passed alone and in a full rerun. |
| **Screens** | Checked in Chromium only, at 720p, 1080p and on a small phone, with ten long names. [Screenshots](greybox-stage-5e/wheels-and-events.md) |
| **Physical** | Nothing has been tested on real phones or a TV. |

What the new tests compare with something independent:

- **The study.** 16,000 turns of Events run side by side with its code: owners, refreshes, evictions, endings, tolls and the trap. The roads match its map too.
- **The whole board.** Every one of the 84 spaces is landed on.
- **The wheel.** Shares on screen, in the rules and over many spins agree.
- **Whole matches** for every kind of roster, with random play, restarts and phones dropping out. No coin, star or item goes missing, no Event outlives its time, and no region has more than two.
- **What the screens hold back.** Before the wheel or Event stops, nothing on the TV or phones gives it away.

**After Astra's review of `ee43146`.** Every new test failed before its fix.

- **A late press took the extra roll.** A first press for **Roll** that was refused while the move was being shown could be sent again afterwards, and then used up the extra roll from Lucky. Each press now says which of the two rolls it is for, on phones and for the host. This also holds after a restart.
- **The Boss penalty for missing a shop** was wrong both ways. It counted an extra roll from the space where the pawn already stood, and forgot the one after a walk backwards.
- **Drawing an Event again** used distances as if any lever could still be pulled, and also forgot walks backwards.
- **The new rule for both** tries every number, road and lever, as long as nothing before that turn can interfere. Otherwise it still errs on the side of yes. A test compares it with playing out the last turn in every possible way, for 120 random positions. A one-off run did the same for 2,500 others.
- **The same rule** settles price changes on the wheels, capped rolls and extra steps.
- **Two neighbours** turned up while checking. Steps that a rival's next roll already owes a pawn didn't count for how far it can get. And a team with 0 coins and its casino credit used counted as able to bet.

The saved match looks the same as before, so the rules version stays `greybox-18`. Pages that were open during the update need a reload before they can roll.

**The Tap Frenzy failure.** Blue got 0 coins for second place instead of 4. The test taps ten times for Red before its one tap for Blue, in a window of 1.5 seconds, and that tap sometimes comes too late. In alternating repeats it failed 10 of 27 times on this branch and 10 of 27 on `main`. This stage changes neither the test nor that game, so both were left as they are.

**The first browser run of this stage.** 109 of 110 passed. The one that failed was right about the test setup, not the game: in `event-trap` the rival stood two steps before the trap, and the die always shows 1 in round 1. It stands one step before it now. A new test checks for every lasting Event that the next team really meets it in its scenario.

**Two test suites at once.** While several unit test groups ran side by side, three slow tests ran past their time limits. They pass in the normal run, and on their own they take about as long as on `main`.

**Older tests that changed.** None was relaxed to hide a fault.

- **Test tools** know about running Events, extra rolls and the market. Everything that presses **Roll** also says which roll it means, including the foundation demo.
- **Tests of older rules near the end of a match** switch the new spaces off or allow for one more roll. New tests cover the same moments with everything on.
- **The comparison with the study's board** skips the wheels and Events, because that study walked past them.
- **A check that some spaces "do nothing yet"** became a landing on each of the 84.
- **The match without items** allows for the items that Lucky and the Trickster give.
- **Three spaces in examples** changed their meaning: a walk past the casino ends on an Event, and p23 is Lucky.

**Risks to watch**

- **Late shops.** `src/engine/worth.ts` decides what is still useful, and has to think of everything an Event could still do. It is meant to err on the side of offering too much.
- **Prices.** Three changes can meet in one purchase.
- **A crowded board.** Four Events, ten pawns and long names fit in a browser. A couch may say otherwise.
- **Pace.** Expect a wheel or Event on about one turn in seven.

**For Stage 6.** Every contest, the casino, Survival and the game after each round still need real results, and the finale is missing.


## Stage 5D · Boss, auction, Trickster and Chance · Merged, physical test outstanding

The last big encounters work in a real match. The Boss deals hidden cards. In a Boss Auction, every team makes one secret bid. The Trickster spins a wheel. At Chance, players stop the reels themselves, and their timing decides. The [reference](greybox-stage-5d/spaces.md) has every rule, share, fallback and safeguard.

![A Boss Auction with bidding open](greybox-stage-5d/tv-auction.png)

**Decided in this stage** ([reasons and alternatives](board-design.md#stage-5d--q383-to-q389))

| | |
| --- | --- |
| **Q383 A** | Survival: each team gets through or fails on its own, and pays up to 8 coins once |
| **Q384 A** | Bounty: 10 coins from the bank for each win against a marked team, for two circuits |
| **Q385 A** | Mystery Purchase: Stride, Second Chance or Shield, for the full 5 coins |
| **Q386 A** | The Trickster does nothing if its whole group is impossible |
| **Q387 A** | Reels run at 235 ms and stop exactly where the player presses |
| **Q388 A** | The auction clock stops only for a team with nobody connected |
| **Q389 C** | Whether items can change hands never depends on what they are, because everyone would see it |

No product question of this stage is open. Lucky, Unlucky and Event spaces still did nothing here. [Stage 5E](#stage-5e--lucky-unlucky-and-regional-events--merged-physical-test-outstanding) added them.

**Temporary.** Only Survival's result is made up. Look at its real difficulty again in Stage 6.

**Also changed**

- **Phones' board view** still said that Duel and Solo spaces weren't in this version. It says what they do now.
- **What is for sale near the end** rules out less, because the new spaces can upset nearly everything (Q254).
- **Winning a Duel or Star Challenge** can now also pay a bounty.
- **The TV's introduction** has a ninth card and three columns.

**Saves and open pages.** This stage had the rules version `greybox-17`. Older greybox saves won't load. Their files are kept, and a new room opens. Finish or drop any match first, then reload every TV and phone page.

### After the first review

Astra reviewed commit `10df200` and found five problems. Four were faults, and all of them came up only around a pause, after a crash or near the end of a match.

| Finding | Now |
| --- | --- |
| **A press from before a pause** could stop the reel on another entry | It is refused, and the player presses again |
| **A running reel went back to its start** after a crash | Its time is saved every second, so about a second at most is lost |
| **Miss a shop** did nothing if no shop could be reached | It costs up to 15 coins instead |
| **Slow pawns** did nothing if the roll couldn't get any shorter | The same |
| **Useless items could change hands** | They still can. Steve decided that secrecy comes first (Q389 C). |

- **Found along the way.** Losing an item after the last turn of the match cost nothing, so it costs coins now. A phone whose picture was stuck sent the current time instead of what it showed. It sends what it showed now.
- **Tests.** `tests/stage5dReview.test.ts` has the review's cases and those next to them. 1,500 random presses meet pauses, delays and clocks that disagree. Random late matches are played on to check that nobody who paid coins instead passes a shop afterwards.

### Evidence for Stage 5D

| Kind | Result |
| --- | --- |
| **Automated** | 1,521 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. |
| **Browser** | 93 of 93 pass on the final code, in one run, one test at a time with nothing else running (32.9 minutes). |
| **Screens** | Checked in Chromium only, at 720p, 1080p and on small phones, with ten long names. [Screenshots](greybox-stage-5d/spaces.md) |
| **Physical** | Nothing has been tested on real phones or a TV. |

What the new tests compare with something independent:

- **The study.** Hands, shares, groups and possible exchanges match its own code, except for the [listed differences](greybox-stage-5d/spaces.md#differences-from-the-study).
- **The clock.** Every entry of a reel is hit from its first to its last millisecond. Other random numbers, waiting and message delay don't change the result.
- **The messages.** Network tests read everything each device receives. A bid sends nothing to the TV, rivals or a page that joins later.
- **Recovery.** Whole matches for every roster, with random play and restarts, and a second set in which phones keep dropping out. Restarts during a hand, an auction and a reel bring back exactly the same one.
- **What shops leave out.** 900 late positions are played on. Nothing that was held back could have been used.

**The browser runs before the review**

- **First run,** one test at a time with nothing else running: 91 of 93 passed. The two that failed were right. The ninth introduction card pushed the first row over the TV's top bar at 720p and 1080p. The cards now stand in three columns with shorter texts.
- **Second run,** on commit `10df200`, with the original game first and then the greybox on four servers at once: 92 of 93 passed, including those two. A camera test allows 2,100 ms for the TV to go back to the game and measured 2,137. It had passed in the first run, and it then passed 6 of 6 alone. The test was left as it is.
- **Astra's run** of that commit: 92 of 93. Tap Frenzy failed, and failed the same way on `main`, so it was left alone. It passed in the final run here.

**Older tests that changed.** None was relaxed to hide a fault.

- **Test drivers** know the new decisions, wait for the 15 seconds and stop reels. The browser helpers' longest wait went from 30 to 45 seconds for the same reason.
- **Nine tests about late shops** switch the new spaces off, so they still check the older rules exactly. New tests cover the same moments with the spaces on.
- **The comparison with the study's board** skips the start of the new spaces, because that study walked past them.
- **Two groups of tests** (passing on the star, Counterfeit Coin) use another star site. The old one is followed by Chance, which now does something.
- **Late positions** are 900 instead of 700, and two thirds start away from the new spaces. Otherwise few would still have anything to rule out.

**Risks to watch**

- **Fair timing.** A reel on an old phone or a TV with a picture delay is untested. The phone's own picture counts.
- **Skill.** A practised player will often hit what they aim for at Chance (Q387 A).
- **Pace.** An auction takes at least 15 seconds and its reveal.
- **A changed phone page** could pick among about six reel entries. [Why](greybox-stage-5d/spaces.md#limits)
- **Late shops** may offer more that turns out useless.

**For Stage 6.** Survival needs a game that every team plays, where `simulateSurvival` is called now.

## Stage 5C · Spectator betting · Merged, physical test outstanding

Whoever isn't in a Duel, a Solo challenge or a Star Challenge can bet on it for ten seconds, in private. Then the TV shows all the bets, the result is drawn, and the bets are paid. Who wins is still made up. The [reference](greybox-stage-5c/betting.md) has the rules, the formula with worked examples, and every safeguard.

![Betting on a Duel](greybox-stage-5c/tv-open.png)

**Q381 A · Temporary skills.** The odds need to know what a contest tests. Until Stage 6, each one gets one of the study's five labels, and the screens say it is temporary.

**Q382 A · Teammates see only the coins that are left,** never what the other bet on. No product question is open. The next one is Q383.

**Taken from what was already approved**

- Rates follow Q366 B: difficulty, moved a little by finished public results. They are fixed when betting opens and match the study's code.
- Up to 3 units for each person, from the team's shared coins. The server reserves them in the order it hears them.
- Only the profit is income (Q255, Q365 B).
- A missing player stops the time (Q330 A). The host can go on without the players the TV names, and anyone who drops out later is a new decision. A missing spectator stops nothing.

**Temporary.** Results, skill labels and difficulties are made up until Stage 6. A contest can't be called off yet, so there are no refunds. The study's special 3× bet is left out.

**Also changed**

- **Star Challenge.** Its result was drawn as soon as the item was used. It now waits for bets first, with the item already gone, and survives a restart there.
- **What is for sale** near the end now allows for coins won or lost by betting (Q254).
- **The TV's introduction** has an eighth card.

**Saves and open pages.** The rules version is now `greybox-16`. Older greybox saves won't load, including those from the first version of this stage. Their files are kept and a new room opens. Finish or drop any match first, then reload every TV and phone page.

### Evidence for Stage 5C

| Kind | Result |
| --- | --- |
| **Automated** | 1,213 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. |
| **Browser** | After the review fixes, 79 of 80 pass in the full run, on its own. The one that failed has a timing race in the test itself and then passed 12 of 12 repeats. Both this and the 3 failures of the first full run are explained below. |
| **Screens** | Checked in Chromium only. [Screenshots](greybox-stage-5c/betting.md) |
| **Physical** | Nothing has been tested on real phones or a TV. |

What the new tests compare with something independent:

- **The study.** Rates match its own code in 3,000 made-up histories.
- **The messages.** Network tests read everything each device receives. A bet sends nothing to the TV, rivals or guests, and only coin totals to the teammate.
- **The same match without bets.** Dice, results and prizes are identical.
- **Recovery.** Restarts before the lock, after it and after payment give the same match, and pay once.

**The three failures in the first full run**

- **The introduction** didn't fit on a 720p TV with the eighth card. Its texts and padding are shorter now.
- **A Solo test** didn't expect the time to stop for a missing player. It now presses **Go on without them**.
- **Tap Frenzy** gave Blue 0 coins for second place instead of 4. It is the known intermittent failure in the original game. An untouched copy of `main` failed the same way in 2 of 6 repeats. This stage changes none of that game's code or its test, and it passed in the final run.

**The failure in the full run after the review.** The motion sync test (TV and phones with reduced motion) waits for a headline on the TV and then reads its own log, which is only written once per frame. If it reads before the next frame, the headline isn't in the log yet. The test is the same as on `main` and has nothing to do with betting, so it was left as it is.

**After Astra's review of `20facb2`.** Each fix has tests that failed before it.

- **Going on without a player** covered everyone who dropped out later in the same window. Now it covers only the players the TV named when the host pressed, and it ends when they are back. The TV and phones name only who is still waited for.
- **The version number** gave away that somebody had bet, because a bet put off the next save of the clock. A bet no longer touches the saved clock.
- **Two smaller leaks of the same kind** turned up while checking. The server time in a fresh view jumped to the moment of a bet. A bet in the last tenth of a second before the server's clock looked made it look early, and everyone got a message. Both are closed.

**Older tests that changed.** Test drivers and browser tests that play through a contest now wait for the ten seconds, because the rules do. One expectation changed for a new reason: near the end, a rival can win a bet first and then afford a Heist and a star to stake. So one more Insurance Policy can be useful, and the test says when. Nothing else was relaxed.

The review changed three expectations in this stage's own tests. A player who comes back and drops out again is waited for again. A bet that comes too late is refused without closing betting itself, which the clock does within a tenth of a second. A restart can give back up to a second right after a bet, as it could at any other time.

**Risks to watch**

- **Pace.** Every contest that somebody can bet on takes at least ten seconds longer, with up to two more TV cards.
- **Ten seconds** may be short for reading rates the first time.
- **Working out a partner's bet.** In a team of two, the reserved coins tell you how much the other one bet. That follows from Q382 A.
- **A missing player** holds everyone up until the host presses **Go on without them**.

**For Stage 5D and 6.** Nothing here prepares Boss, auction, Trickster or Chance. The [reference](greybox-stage-5c/betting.md#temporary-and-left-for-later) says where a real game plugs in and which rule Stage 6 still needs.

## Stage 5B · Duels and Solo challenges · Merged, physical test outstanding

Ending a walk on a Duel or Solo space now starts a real one, with a rival, a stake, a raise, debt and prizes. The rules are the approved ones, and only who wins is made up. The [reference](greybox-stage-5b/encounters.md) has every rule, scenario and safeguard.

![Choosing a rival](greybox-stage-5b/tv-rivals.png)

**Q378 A · One speaker for each side.** The player who landed, and for the rival whoever takes its next turn, or the person who plays in one against one. Throwing an item out for a prize is still up to whoever decides for that bag (Q250).

**Q379 A · An item at stake is a random one** from the loser's bags.

**Q380 A · A team that isn't moving can use a Safety Net from either bag** when it bets on credit after losing a Duel.

**Taken from what was already approved**

- Whoever landed picks the rival, or spins, and then picks the stake. One raise can be proposed in a Duel.
- The five-coin Duel is the only new way into debt, never below −10. One bet on credit follows, also on a rival's turn.
- A prize that nobody could use any more is never offered, or is paid in coins (Q254).
- A Star Challenge is a Duel for one star. It leaves the order of formats alone and counts for Duelist.

**Temporary.** Results come from [`simulatedContests.ts`](../src/engine/simulatedContests.ts) at the study's 50, 60 and 35%, and the TV says so. Free tickets still settle at once.

**Also changed.** The TV's introduction shows its seven rules in two columns, because one more card no longer fitted. A decision by a rival now names that team in the line at the bottom of the TV.

**Saves and open pages.** The rules version is now `greybox-14`. Saves from earlier greybox versions won't load, including those from the first version of this stage. Their files are kept and a new room opens. Finish or drop any match first, then reload every TV and phone page.

### Fixed after the first review

- **A trio's bags.** Someone who played one against one and decides for neither bag could throw out a teammate's item. Now only the bag's own controller is asked, or a teammate the host allows if they are missing.
- **Useless Safety Nets.** One could be sold on the last walk although the step after it was sure to pay 6 coins, or although a rival was ahead and so nobody could play the team for coins. Shops, Item spaces and prizes now count both.
- **Which Safety Net.** The phone names the pawn whose net would be used and what the chosen bet gets back. Nothing goes to anyone else.
- **Credit tests** now force each win and loss, and check wallets, credit, nets and refunds exactly.

### Evidence for Stage 5B

| Kind | Result |
| --- | --- |
| **Automated** | 1,133 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. |
| **Browser** | 69 of 70 tests pass on the final code, run on their own, including all 60 greybox tests. Tap Frenzy fails, as explained below. |
| **Screens** | Checked in Chromium only. [Screenshots](greybox-stage-5b/encounters.md) |
| **Physical** | Nothing has been tested on real phones or a TV. |

What the new tests compare with something independent:

- **The study.** Formats, rivals, stakes, amounts and raise limits match its Duel code in thousands of made-up situations, with the same random numbers. So do the two players of a team Duel, on every turn of every roster.
- **The accounts.** In whole matches for every roster, all coins and Duel wins are worked out again from the list of contests alone.
- **What is for sale.** Items that the shop holds back are handed over anyway and the rest is played at random. None could be used. The same test fails if Duels are left out of the rule. After the review, a one-off run did this for 2,991 held-back Safety Nets, with the same result.

**The browser failure** is Tap Frenzy in the original game: Blue gets 0 coins for second place instead of 4. It is the known intermittent failure, and this stage changes none of that game's code or its test. It failed the same way in all three full runs here, each with 69 of 70, and in 2 of 5 repeats on its own. It passed in the reviewer's run, where the known TV frame-recording test failed once instead. The latest run is on the code with the review fixes.

**Risks to watch**

- **Pace.** A Duel for coins with a raise takes up to five answers on two phones, and the TV shows a card between them.
- **Partners without a button.** In two against two, one player on each side only talks. See whether that feels fair.
- **Debt on someone else's turn.** The team that is moving waits while its rival decides about a bet.
- **Small phones.** The credit choice needs a scroll on a 320 × 568 phone.

## Stage 5A · Casino, credit and Safety Net · Merged, physical test outstanding

A pawn can take the casino road, bet coins or a star, and walk on with the rest of its roll. Bets on credit, free tickets and the Safety Net work too. The rules are the approved ones, and only the results of the casino's games are made up. The [casino reference](greybox-stage-5a/casino.md) has every rule, scenario and safeguard.

![A coin bet at the casino](greybox-stage-5a/tv-wager.png)

**Q376 A · A Safety Net pays at once.** The coins can be bet again in the same visit.

**Q377 A · A Safety Net is decided with the bet.** The player privately ticks **Use a Safety Net if this loses**. Nothing stops after a loss any more, so nobody can tell that a team holds one until it pays.

**Taken from what was already approved**

- A team with nothing to bet walks past without a question. That includes debt with its credit used, and debt of 10.
- Taking the casino road with credit available uses up that chance. Taking the other road keeps it.
- A net has to be in the moving pawn's bag. It covers one loss of 2 or more, on coins or on credit.

**Temporary.** Coin, credit and ticket results come from [`simulatedCasino.ts`](../src/engine/simulatedCasino.ts), and the TV says so. Stage 6 has to show the awards, which [`awards.ts`](../src/engine/foundation/awards.ts) already works out.

**Also fixed.** A Stage 4 check held back an Insurance Policy when a rival with empty bags could still buy a star on its only walk left, and then win the team's own Star Challenge. It now counts that.


### Fixed after the review of `5256b4f`

| Finding | Cause | Now |
| --- | --- | --- |
| The South shop sold a Safety Net that could never be used | With one turn left, any shop visit or any item in the match counted as a way to the casino | It checks whether that pawn can really get there: its roll, the team's own items, what is left to spend, and what a rival's unknown item could do. [Rules](greybox-stage-5a/casino.md#safety-net) |
| Rivals could tell that a team held a Safety Net | The game stopped after a loss only for a team with one. After an all-in, third or credit loss, a team without one walked on at once | Q377 A |
| A Safety Net was refused to a team with one coin | The check stopped counting below 2 coins, but one coin can win up to 5 and then lose | It counts every bet that is left. A single coin still can't be refunded |
| The phone asked twice before an all-in bet only if there was another stake | It ignored that the player could leave instead | It asks twice unless the bet is compulsory and the only one |

The new tests for the first three fail on `5256b4f`. The fourth has a new browser test that wasn't run there. As a one-off check of the first fix, 14,304 simulated endings gave a team the net it had been refused. None of them could ever use it.

### Evidence for Stage 5A

| Kind | Result |
| --- | --- |
| **Automated** | 913 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. |
| **Browser** | All 64 browser tests pass in one run of `npm run test:e2e` with nothing else running: 54 for the greybox, including 9 for the casino, and 10 for the original game. |
| **Screens** | Checked in Chromium only. [Screenshots](greybox-stage-5a/casino.md) |
| **Physical** | Nothing has been tested on real phones or a TV. |

**Tests that failed in earlier runs.** None of them was changed, so they may fail again.

- **Tap Frenzy, known issue.** Blue receives 0 coins instead of 4. It failed in all three full runs before the review and passed in the latest. The reviewer found that Blue's first tap came about 1.9 seconds after Red's, outside the 1.5-second window. It needs its own fix.
- **Phones ask nothing until the TV has shown the move** (TV with motion, phones without), in `greybox-sync.spec.ts`, failed once. The test probably reads its log of the TV before the last frame is added. That isn't proven. Repeated alone, it passed 10 of 10 times on this branch and on `main`.
- **Sharing the phone view steers the TV**, in the same file, failed once. Repeated alone, it also passed 10 of 10 times on both. The cause is unknown.

**Risks to watch**

- **Pace.** A visit can take six decisions. The TV needs about six seconds from the fork to an invitation. Time it with people.
- **Losing everything.** One player can bet all the team's coins. The phone asks twice if there was another choice, but see how teammates feel about it.
- **Forgetting the net.** It has to be ticked before each bet, and a teammate's has to be passed over before that. See whether people remember.
- **Small phones.** On a 320 × 568 phone the last bets and **Leave** need a scroll, more so with the Safety Net box above them.

## Stage 4 · Shops and powers · Merged, physical test outstanding

A match now has three shops, two bags per team, free items, transfers, 29 working items and defence against attacks. 27 work in full and two have a made-up contest result. The 30th, Safety Net, came with the casino in Stage 5A. The [item table](greybox-stage-4/items.md) covers each one.

![A pawn at the West shop](greybox-stage-4/tv-shop.png)

| Part | Where | Notes |
| --- | --- | --- |
| Catalogue | [`src/shared/items.ts`](../src/shared/items.ts) | Names, prices, shelves and item numbers from the study. Tests compare them. |
| Bags, stock, waiting effects | [`inventory.ts`](../src/engine/foundation/inventory.ts) | Each copy has its own id for the whole match. |
| Shops, free items, transfers | [`shop.ts`](../src/engine/shop.ts) | |
| Item effects, attacks, defence | [`powers.ts`](../src/engine/powers.ts) | |
| Decisions | [`play.ts`](../src/engine/play.ts), [`questions.ts`](../src/engine/questions.ts) | What is saved, what everyone may know, and what the deciding phone is asked. |
| Made-up contests | [`simulatedContests.ts`](../src/engine/simulatedContests.ts) | The only file with those chances. Later contests replace it. |
| Test scenarios | [`scenarios.ts`](../src/engine/scenarios.ts) | Development only, behind `--scenario`. |
| Phone and TV | [`PhoneItems.tsx`](../src/client/greybox/PhoneItems.tsx), [`TvMoments.tsx`](../src/client/greybox/TvMoments.tsx), [`words.ts`](../src/client/greybox/words.ts) | |

**How it works**

- **Shops.** Walking past stops the pawn between two steps, then the same roll continues. You can buy as often as coins, stock and space allow. A shop is passed without stopping if the team can't buy anything.
- **Items.** One active item a turn, before rolling or before the first step. The phone pauses after the roll only if an item could change something, including one in the teammate's bag.
- **Nothing useless (Q254).** Shops and Item spaces leave out what can never be used in the turns, roads, coins and rivals that are left. The [item table](greybox-stage-4/items.md#the-last-turns) lists where this is stricter than Round 39.
- **Bags (Q250).** Each pawn's controller manages its bag. An item sent to a full bag waits for that bag's controller. Nothing moves until they agree, and the turn can't end meanwhile.
- **Defence (Q374 A).** The target always gets five seconds after the TV has shown the attack, whether or not it can defend. With no answer the item is kept and the attack lands. The server checks the deadline when an answer arrives, so a late one never counts.
- **Missing player (Q372 B).** See below.
- **Privacy.** Rivals and the TV get slot counts only. Setting a trap isn't announced at all (Q373 A). Automated tests read the real messages sent to every screen.
- **Recovery.** Every decision is saved with its exact answers. Buying or passing an item makes older answers invalid, so a late tap can't buy at an old price or pass an item twice.

**Q372 B · Teammate or wait, for every decision without a time limit.** The match waits by default. The host can let a connected teammate answer one decision for a missing player: a shop purchase, a free item, making room in a full bag, using an item after the roll, or a star, road or lever as before.

- Permission ends when that decision is settled or the player returns. Each purchase needs a new one, even in the same shop.
- The host never sees or picks the answer. It never overrules a connected owner of a bag.
- In a pair, the sender may be the one who makes room in the missing teammate's bag.
- For a private team decision the TV says only "Waiting for Ana to complete a team decision." It offers exactly what the server would accept.
- Solo players are waited for. Defending keeps its five seconds.

![The TV while a missing player's bag is full](greybox-stage-4/tv-missing.png)

![A teammate making room for a missing player](greybox-stage-4/phone-help-transfer.png)

**Q375 A · Several teams can trap the same lever.** Traps wait in the order they were set, one per team on each lever. A pull sets off only the oldest, and a Shield uses up only that one. Rivals' traps change nothing a player can see. [Details](greybox-stage-4/items.md#several-traps-on-one-lever-q375-a).

### Temporary

- A Heist for a star and a Star Challenge have made-up winners: 17.5% for the Heist's defender and 50/50 for the challenge. They come from the study and aren't rules.
- Lucky, Unlucky, Event, Chance, Boss and Trickster spaces still did nothing in this stage. Scheduled games still have made-up results.

**Saves and open pages.** Stage 4 used rules version `greybox-10`. Saved matches hold bags, stock, new decisions and permissions, and the last change to what shops sell would make an older save replay differently. Saves from earlier greybox versions won't load. Their files are kept and a new room opens. Finish or drop any match first, then reload every TV and phone page. Test scenarios use their own folder, `.data-greybox-test`.

### Evidence

| Kind | What it shows |
| --- | --- |
| **Automated** | 749 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. All 55 browser tests pass in one run of `npm run test:e2e` with nothing else running: 45 for the greybox and 10 for the original game. Tap Frenzy passed in that run, but failed in the full run before it, so the known issue below still stands. Random play covers every roster from 3 to 10 with both layouts at 7 and 9, checking the rules, privacy, money, restarts and replays. A second set plays with phones dropping out all the time, using only what the TV offers. |
| **Screens** | Checked in Chromium at 720p and 1080p, with 4 and 10 players, and on a 320 × 568 phone. |
| **Physical** | Nothing from Stage 4 has been tried on real phones or a TV. The [guide](greybox-guide.md#stage-4-checks) has the list. |

**Known test issue, not from this stage.** The Tap Frenzy browser test of the original game fails some of the time. Neither the game nor its test was changed.

**Risks to watch**

- **Pace.** Shops, free items and the five-second defence all add stops. Time whole rounds with people.
- **Length of the phone page.** On a small phone the team's bags are below the buttons, so check that players find them.
- **Some secrets can be guessed.** A pause after a roll shows that the team could use something. Being asked about a star the team can't afford hints at a Counterfeit Coin. An item count that drops without an announcement hints at a trap, but not at which lever. When a trap goes off, the team that set it sees its own note disappear. If the note stays, that team knows another one was waiting too. On a team's last turns, whether it stops at a shop can hint at a Payday, Loyalty Card, Shield or Insurance Policy in its bags.

### First review of Stage 4 · Five findings and one safeguard

| Finding | Cause | Now |
| --- | --- | --- |
| A Shield worked 45 ms too late | Deadlines were only checked by a timer that looks every 100 ms. | Every action first settles a deadline that has passed, as its own saved step. The late answer is then refused. This covers every timed step of a match, including the end of a turn. |
| Shops sold things that could never be used | The rule counted turns, not roads. | It uses the real walk and the real turns left. The [second review](#second-review-of-stage-4--two-fixes) completed this. |
| The chance to use an item after the roll was skipped | A full bag hid the teammate's items, and Double Dice was judged by one die. | Both bags count, and every number a die could show. No random number is drawn to find out. |
| The TV offered **Roll for Ana** while an item waited for her | The TV worked out for itself what was missing, and missed the item. | The server says what is outstanding and who may help. The TV shows only that. |
| A rival could work out which lever was trapped | Setting a trap was shown as "used an item", and the lever left the rival's list. | The announcement is gone, and with Q375 A the list no longer depends on rivals' traps. |
| An old "pass item" press could count twice | Only the last 64 commands of a phone are remembered. | Each copy counts how often it was passed this turn, and a press must name that number. Passing it back and forth on purpose still works, and the count restarts each turn. |

Purchases, item use and decisions already named a copy or a decision that can't return, so replaying them never worked.

### Second review of Stage 4 · Two fixes

| Finding | Cause | Now |
| --- | --- | --- |
| A rival with a Sabotaged Lever could tell which lever was trapped | A trapped lever couldn't be trapped again. | Q375 A, above. |
| A Counterfeit Coin was sold that could never be used | The check counted Payday's 6 coins because Payday was on the shelf, not because the team could pay for it. | [`worth.ts`](../src/engine/worth.ts) follows every road, lever and purchase of the last walk and really spends the coins. |

The same check also fixed these last-turn cases: an Insurance Policy or Loyalty Card that relied on something the team couldn't pay for, Rain Boots or a lever-only Shield bought with the last coin, and a second copy with only one chance to use it. Items the teammate could pass over now count.

**The TV and phone timing test.** The review saw it fail once by 3 ms. The TV drew the pawn in the right place in time. Only the hidden marker the test reads was late: it changed with the same message that opens the question on the phone, so either could come first. The marker now changes when the pawn arrives, 250 ms earlier. The test's own checks weren't changed.

### Third review of Stage 4 · One fix

| Finding | Cause | Now |
| --- | --- | --- |
| An Insurance Policy was sold when no rival could take a star, and a second one when only one attack was left | The check only asked whether a rival with an item still moved. | It counts the star attacks that are still legal, from turns, coins, stars and announced payouts, and compares them with the policies in both bags. [Details](greybox-stage-4/items.md#insurance-policy). |

### Fourth review of Stage 4 · One fix

The review approved the Insurance Policy fix and confirmed the same problem with Shields.

| Finding | Cause | Now |
| --- | --- | --- |
| A Shield was sold when both pawns had one, one attack was left and no lever could be reached | The check only asked whether a rival with an item still moved. | It compares the attacks and lever traps still possible with the Shields each pawn holds, and allows for passing them over. [Details](greybox-stage-4/items.md#shield). |

**For Stage 5.** The casino needs Safety Net, and a Duel can replace the Star Challenge's made-up result. Boss and Trickster spaces can use the bag, swap and defence functions that exist now.

## Stage 3 · Board and star race · Merged

`npm run greybox` plays a match on the approved 84-space board, from QR joining to final standings. `npm start` still runs the original game, with separate saves.

![The board with ten players](greybox-stage-3/board-10-players.png)

| Part | Where | Notes |
| --- | --- | --- |
| Board | [`src/shared/board/`](../src/shared/board) | Spaces, roads, levers and distances. No coordinates, so the look can change without touching the rules. |
| Star race | [`race.ts`](../src/engine/foundation/race.ts) | Pawns, the active and hidden stars, the preview, early arrivals and levers. |
| Turn flow | [`match.ts`](../src/engine/match.ts) | Walks a roll one step at a time and stops only when a person has to choose. |
| Scheduled games | [`games.ts`](../src/engine/foundation/games.ts), [`simulatedGames.ts`](../src/engine/simulatedGames.ts) | The first has the real rules for who plays and what a win pays. The second makes up who won, and Stage 6 replaces it. |
| Screens | [`src/client/greybox/board/`](../src/client/greybox/board) | Drawing, camera, playback, and the phone's choices and private board. |
| Minigame kit | [`minigame-kit.md`](minigame-kit.md) | Template, generator and standalone tester. First part of Q355. |
| Tests | [`board.test.ts`](../tests/board.test.ts), [`boardMatch.test.ts`](../tests/boardMatch.test.ts), [`playback.test.ts`](../tests/playback.test.ts), [`leverPreview.test.ts`](../tests/leverPreview.test.ts), [`greybox.spec.ts`](../e2e/greybox.spec.ts), [`greybox-sync.spec.ts`](../e2e/greybox-sync.spec.ts) | The live match is replayed against the Round 39 study for every roster. |

**How a move resolves**

- A final step on the star resolves in this order: landing, star, lever. Any other final step resolves the lever, then the landing. Passing a star offers it with no landing reward.
- The server settles a move as far as the next choice, and the screens then play it back. No action is accepted until the move has been shown. The five-second end of turn starts after that, and never answers a question.
- A platform pull turns the spaces, pawns and star sites together. Turning a pawn onto the star offers nothing.
- The TV follows the moving pawn, frames each road or lever choice, and returns to the whole board. Looking at the board on a phone stays private unless the active player turns on **Move the TV view too**. Then the TV moves with them. About 1.2 seconds after they stop, it goes back to the pawn, the pending choice or the whole board. They can steer again without touching the switch. Closing the board, losing the phone or the end of the turn hands the TV back at once.

**Temporary**

- Scheduled games have made-up results, and the TV says so. The next round starts after 12 seconds or when the host presses the button.
- Every special space did nothing, and shops were signs only. Stage 4 added shops and Item spaces.
- Standings are stars, then coins. There are no awards and no sudden death.
- When one player per team plays, half of those games should let teams nominate. Nobody can yet, so the game picks at random.

**Saves and open pages.** The rules version became `greybox-5` here, because a saved match also records when its move has been shown. Saves from earlier greybox versions won't load. Their files are kept and a new room opens. Finish or drop any match in progress before updating, then reload every TV and phone page.

### First review of Stage 3 · Four findings, all fixed

An independent review of Stage 3 found four things to fix before merging.

| Finding | Cause | Now |
| --- | --- | --- |
| Phones could run ahead of the TV | Each phone decided for itself when a move was over. With reduced motion that was at once, and the server accepted the answer. | The server holds every roll, answer and end of turn until the move has been shown. |
| The TV camera stayed where the player left it | It waited for sharing to be switched off, not for the player to stop moving it. | It returns to the game about 1.2 seconds after the last movement (Q283). |
| Pulling a lever was a guess | The phone described the change but gave no distances. | The phone compares both sides, as agreed in [Round 6](board-design.md#round-6--rotating-junction). |
| Missing players at roads and levers | Q371 was open. | Q371 B is built, below. |

**One timeline for every screen.** When a move stops for someone, the match publishes `readyAt`, the moment every screen has finished showing it. The TV and phones all work out what to show from that time, so a refreshed screen joins in at the right point. Reduced motion shows each step as a still picture for the same length of time. No screen has to report back. A pause holds the timeline, and a server restart skips the rest of a move that is already settled.

**Comparing a lever.** The deciding phone shows each way through and the steps to the star for both of the team's pawns, with the lever left and pulled. It uses the live board and only public information. It is worked out on the phone and sends nothing, so looking never locks the lever. The two answers look alike and neither is recommended.

![Comparing a lever on the phone](greybox-stage-3/lever-phone.png)

**Q371 B · Teammate or wait.** If a player drops out at a road or lever, the match waits. The host can let a connected teammate answer that one decision, as for stars in Q368. The next decision in the same roll needs a new permission. If the player returns first, the choice is theirs again. The first valid answer counts, and the turn stays with the missing player's pawn and place in the order. Solo players are waited for. This covers stars, roads and levers only. Later kinds of choice need their own decision.

![A missing player at a lever](greybox-stage-3/missing-lever-tv.png)

![A teammate deciding for a missing player](greybox-stage-3/teammate-lever-phone.png)

### Second review of Stage 3 · Custom length, fixed

The second independent review confirmed all four fixes above. It also found an older lobby bug: retyping a custom length of 36 quickly could save 3 rounds, and the draw could start with it.

- **Cause.** Each keystroke is saved as it is typed. The box treated a draft as saved once it matched the length on screen. While the save of `3` was still on its way, the screen showed the old 36, so the retyped `36` was dropped and the 3 landed.
- **Now.** A length is done only when an update that arrived after it was sent agrees with it, and a newer keystroke always outlives an older save. Until then the draw stays blocked. Presets work the same way and can be chosen during a save. No delays are involved. The code is `useLength` in [`GreyboxTv.tsx`](../src/client/greybox/GreyboxTv.tsx).
- **Tests.** [`greybox-length.spec.ts`](../e2e/greybox-length.spec.ts) holds back saves and updates to test each order on purpose. The reported steps saved the wrong length 20 times out of 20 before, and 0 out of 50 after. The variant with a Backspace went from 14 out of 20 to 0 out of 100.

### Evidence

| Kind | What it shows |
| --- | --- |
| **Automated** | 401 unit and network tests and 83 Round 39 tests pass, with typecheck, build and the foundation demo. All 42 browser tests pass in one run of `npm run test:e2e` with nothing else running: 32 for the greybox and 10 for the original game, including Tap Frenzy. Restarts are tested at every moment of a match for every roster, during and after each move. |
| **Screens** | Checked in Chromium at 720p with ten players and 1080p with seven, on 320 × 568 and 430 × 932 phones. |
| **Physical** | Nothing from Stage 3 has been tried on real phones or a TV. The [guide](greybox-guide.md#stage-3-checks) has the list. |

**Known test issue, not from this stage.** The Tap Frenzy browser test fails some of the time: blue receives 0 coins instead of 4. It passed in the latest full runs, and failed in earlier ones. Neither the game nor its test was changed, so expect it to fail again.

**Risks to watch.** How long a turn feels with several choices, whether people read the board from the couch, and whether they understand the levers. Everyone now waits for the TV, so a slow stretch is slow for the whole room. The timings are in [`turnEvents.ts`](../src/shared/turnEvents.ts).

## Stage 2 · Lobby and teams · Complete

This added everything from QR joining to the first roll, on a temporary 12-space board that Stage 3 replaced.

| Part | Where | Notes |
| --- | --- | --- |
| Match rules | [`src/engine/match.ts`](../src/engine/match.ts), [`src/shared/match.ts`](../src/shared/match.ts) | Lobby, wheel, introduction, opening rolls, order, turns. Settings lock at the introduction (Q324). |
| Connection health | [`src/server/health.ts`](../src/server/health.ts) | Checks each phone every three seconds, plus a four-second check on request. Never saved, and never affects play. |
| Screens | [`src/client/greybox/`](../src/client/greybox) | TV at `/tv`, phones at `/play/ROOM`. |
| Tests | [`tests/setup.test.ts`](../tests/setup.test.ts), [`e2e/greybox.spec.ts`](../e2e/greybox.spec.ts) | All rosters from 3 to 10, both layouts at 7 and 9, crashes and screen sizes. |

- **Wheel (Q270, Q275).** The only way to form teams. Each spin is saved before it is shown. Undoing the draw starts a fresh one.
- **Opening.** The Round 39 rules settle every die when the introduction starts. Each phone reveals its own dice, so timing and reconnects can't change the order.
- **Q367 B · Missing for a turn.** The host can roll for them. The pawn moves and lands as usual.
- **Q368 · Missing at a star choice.** The host can let a teammate answer, or wait. If the player returns first, the choice is theirs again. Permission covers that one decision, so a second star in the same turn needs a new one. A solo player has no teammate, so the match waits.
- **Q369 A · Missing for the opening.** The host can reveal the die the player would have rolled.
- **Q370 A · Phone motion.** Keep http as the normal way to join and `--https` as an optional test mode. Both must work without internet. Every motion game needs a touch version of comparable difficulty (Q318, Q321), and motion stays part of the control mix (Q306). Guests never install certificates, apps or anything else. Add no domain, tunnel, outside service or further certificate setup for now. The normal join stays free of security warnings, and nothing needs motion before Stage 6. Decide again [before Stage 6](roadmap.md#motion-decision-before-stage-6). Phones without motion don't block Stage 3 if joining and touch work reliably.

### Review findings, all fixed

| Finding | Cause | Fix |
| --- | --- | --- |
| **1 · High.** Permission to answer one star purchase carried over to a second in the same turn. | It was stored on the turn. | It is stored on the decision and ends with it. The host's command names the exact decision. That name goes to the TV only and can't be used to answer. Any later kind of decision that uses the same record gets this too. |
| **2 · Medium.** The host could change settings while a recovered draw was paused. | Each command checked for a pause itself, and `setMatch` didn't. | One check covers every host command except pause and resume. No other command had the gap. |
| **3 · Medium.** An old spin could count in a new draw once the server forgot its id. | Spins restart at 1 in each draw. | Each draw has a saved identity that includes the room. Starting, spinning, undoing, continuing and renaming a team must all name it. |
| **4 · Low.** The custom length box could show a value the match wouldn't use. | Invalid text was ignored without a message. | The box shows its range and what is wrong. The draw can't start until the length is valid and saved. Typing quickly also lost digits, because the box was disabled during each save. That is fixed too. |

**Saves and open pages.** The rules version became `greybox-3` here, so earlier greybox saves stopped loading. Their files are kept.

### Evidence so far

| Kind | What it shows |
| --- | --- |
| **Automated** | 271 unit and network tests, 83 Round 39 tests, 11 greybox browser tests and 10 original-game browser tests pass, with typecheck, build and the foundation demo. Tap Frenzy passed in this run, but its known timing problem has not been fixed. In Chromium, motion is blocked over http. Over https the page is secure and the game connects. |
| **Simulator** | In iOS 18.1, joining, returning to a seat and the tap fallback work over http, and Safari refuses motion without asking. Over https, Safari showed an internal error instead of its certificate warning. The cause is unknown. |
| **Physical** | Steve tested one phone. Over http it joined and said the browser blocked motion. After restarting with `--https` and rejoining, motion worked. The model, system and browser weren't recorded. |

One phone doesn't show that other devices, several phones at once, long sessions or play without internet will work.

**Limits found.**

- **Motion needs https.** Browsers share motion only with secure pages, so it can't work on the normal link. Q370 A accepts this for now.
- **Phones can fall asleep.** Keeping the screen awake also needs https. A sleeping phone shows as disconnected and returns to its seat when it wakes.
- **Connection limits are guesses.** Good, fair and poor need tuning on real Wi-Fi.

**Physical checks since then.** Steve reports that he has verified most of the physical testing. Which checks, and on which phones, wasn't recorded, so the [guide](greybox-guide.md#your-four-phone-test) still lists them all.

**Not built yet.** The rest of the Q326 recovery menu, replacement phones and the host's phone panel (Q262).

## Stage 1 · Match foundation · Complete

A new match engine runs one full team turn on the server and recovers a pending choice after a crash. It sits beside the original game, which `npm start` still runs unchanged. Merged in PR 10.

```sh
npm run demo:foundation
```

The demo plays a turn over real connections, force-kills the server while a star purchase is waiting, restarts it and sends the answer three times. It checks each claim it prints.

| Part | Where | Notes |
| --- | --- | --- |
| Ported rules | [`src/engine/foundation/`](../src/engine/foundation) | Named random sequences, opening order, pawn and controller rotation, and the team ledger. Compared directly with [foundation.cjs](round-39/foundation.cjs) in tests, including both eleven-player layouts. No bots or browser study code. |
| Match | [`src/engine/match.ts`](../src/engine/match.ts), [`src/shared/match.ts`](../src/shared/match.ts) | Each input runs on a draft, is saved, then takes effect. A refusal, a bug or a failed save changes nothing. Public and private views are separate. |
| Room and saving | [`src/server/room.ts`](../src/server/room.ts), [`journal.ts`](../src/server/journal.ts) | Reuses seats, tokens, host key and reconnects. The `greybox` server option selects the new engine. Checkpoints every 25 accepted inputs. |

- **Turn.** Roll, walk, buy or pass, landing, five-second handoff (Q294). The timer never answers a choice. A purchase on the final space comes after its landing effect.
- **Recovery (Q332, Q335).** The match comes back paused with the same question, wallet, hidden star and random sequences. Reconnecting the TV does not resume it. The host must confirm.
- **Repeats.** A resent command is recognised by its id, a late one by its turn or choice, and the ledger settles each payment id once. A repeated new-room request is recognised after any number of restarts, in the original game too: each save's header lists the last 16 request ids. Older saves still load without that list.
- **Fixed along the way, in the original game too.** Turn timers could lose the outage time after a restart. A half-written last line made the save unreadable at the following restart. An unreadable save stopped the server from starting.

**Known gaps.** A crash during the five-second handoff can give back up to about one second, because the clock is saved once a second while it runs (Q332). If a save can't be restored, its list of new-room requests goes with it, and a repeated request opens another empty room. Saves survive a server crash but have not been tested against a power cut. A rules change needs a new `MATCH_RULES.version`, which stops older saves from loading. Nothing here has been tried on real phones.

**Known test issue, not from Stage 1.** The Tap Frenzy browser test sometimes fails because blue receives 0 coins instead of 4. The independent reviewer reproduced it on `main`. It needs its own fix.

## Background for the greybox

The [roadmap](roadmap.md#2-playable-greybox) sets the scope and rehearsal requirements. Preserve earlier studies, Lantern Bay, Tap Frenzy and Number Guess. The first friends’ test follows in Milestone 2A.

- [Round 39](round-39/README.md) completed the audit and all seven stages. The [reuse map and replay instructions](round-39/MILESTONE-1.md) separate tested rules from bot policies. All 83 tests passed at completion. The Round 38 baseline and eight Stage 6 studies reproduced.
- [Stage 7 findings](round-39/STAGE-7.md) support keeping 15 starting coins, first star 15, +2 rise, 4/6 scheduled prizes, three awards and 40 rounds as trial controls. Retain Stage 6 unchanged for historical comparisons. Use Q365 B and Q366 B for the playable trial.
- The later rehearsal targets four people in two pairs for ten rounds. Record when the first star sells, waits, award reversals and player understanding of fixed odds. Both eleven-player layouts were simulated. Release scope remains 3–10.
- If evidence exposes a genuine product conflict, ask **Q372** with lettered options, tradeoffs and a recommendation. Wait for Steve before changing an agreed rule.

## Milestone 1 constraints · historical record

- **Q338–340** — Exercise every settled board rule together. Keep shared rules separate from analysis and bot policies. Label probability models for unresolved skill contests. The milestone ends with reproducible evidence, provisional defaults and risks to test with people.
- **Q291–294** — Model about 90 minutes from team selection through final results, with 120 at the upper end. Exclude joining and voluntary breaks. Count ready-up, transitions, side contests and early versus automatic five-second turn endings once. Forty rounds is a trial.
- **Q299–300** — Trial 60% all-player games including the finale and 40% selected participants. Distinguish weighted selection from team nomination. Keep the historical simplified prize model for the baseline only.
- **Q335–336** — For the integrated model, separate random sequences by system and preserve replayability. Recovery must retain committed outcomes. A deliberate contest restart can refresh revealed content while preserving stakes and settling once.
- **Q358–364** — Model all 3–10 player rosters, including the two options at seven and nine. Human testing later uses four people in two pairs, with a short greybox match and a full near-release match. Automated load tests cannot establish ten-phone Wi-Fi reliability. Custom team names leave colours and symbols fixed.

## References for the simulation

1. For optional visual context, open [roles](round-38/board.html#rotation), [shops](round-38/board.html#shops) and [awards](round-38/board.html#awards) directly in a browser. The HTML works offline. Open demo links in fresh tabs because the script reads the fragment at page load.
2. Use [the glossary](../GLOSSARY.md) for names and [the design history](board-design.md) for the reasoning, screenshots and earlier comparisons. Search by `## Round` or Q number. A design Round is an experiment version. A match round is defined below. Earlier options, “open” headings and illustrative numbers do not override later decisions.
3. [Round 38 review](round-38/consistency.md) reconciles decisions through Q249. Its final recommendations became rules in [Q250–256](#consistency). If an old control or test disagrees with this handoff, preserve the historical run and record the difference in the next experiment.
4. For production context only, see [original HANDOFF](../HANDOFF.md), [README](../README.md) and the [separate review](../../secret-santa-review-ab87bb/REVIEW.md) scope and Top 10. The review and its screenshots live in a separate local worktree. Skip that reference if using a fresh clone. The old three-round limit, original economy and earlier team assumptions are obsolete for design. Later implementation touchpoints include `src/engine/game.ts`, `src/shared/{config,types,lobby}.ts`, `src/server/{room,journal}.ts` and `src/client/`. Keep production unchanged during the simulation study.

| Find the detail | Design history and local examples |
| --- | --- |
| Shape, traffic, junction and star race | Rounds 3–10, 27–30 · [rotation](round-38/board.html#rotate) · [arrivals](round-38/board.html#arrival) |
| Economy, casino, vault, Lucky and Unlucky | Rounds 10–16, 19, 32 · [casino](round-38/board.html#casino) · [vaults](round-38/board.html#vaults) |
| Duel, Solo, debt, spectator betting | Rounds 16–19 · [Duel](round-38/board.html#duel) · [credit](round-38/board.html#comeback) |
| Stock, powers, movement, defence | Rounds 20–23, 38 · [catalogue](round-38/board.html#catalogue) · [power trials](round-38/board.html#powers) |
| Boss, Trickster, regional Events and Chance | Rounds 23–30 · [auction](round-38/board.html#auction) · [wheel](round-38/board.html#trick) · [Events](round-38/board.html#event) · [reels](round-38/board.html#chance) |
| Clock, opening, endgame, team sizes | Rounds 30–38 · [pace](round-38/board.html#pace) · [opening](round-38/board.html#toss) · [team sizes](round-38/board.html#teams) |

## Design intent and scope

A first-time player should be able to point to the one star everyone is racing for and explain their route. Give teams reasons to explore, hedge with the second pawn, help each other and take risks with shared money. Keep people crossing paths. Target roughly one meaningful decision every two or three personal turns. The board should be legible from the couch in one overview with detail available on demand. The previous art experiment felt noisy and crowded. Stay with the plain schematic. No artwork or theme pass yet.

The rules below are the current baseline. **Trial** means start there and measure. Prices, weights, die sizes, bot choices, timing, prize sizes and the default length need playtesting. Preserve the decisions about who chooses, what happens in what order and how many turns each team gets. The greybox needs networking and 3–5 playable prototypes. Track remaining simulated outcomes, including any temporary Heist test. Leave Tap Frenzy and Number Guess untouched.

## People, turns and the match clock

| People | Default team sizes | Optional host choice |
| --- | --- | --- |
| 3 / 4 | 2+1 / 2+2 | — |
| 5 / 6 | 2+2+1 / 2+2+2 | — |
| 7 / 8 | 2+2+2+1 / 2+2+2+2 | 7 only → 2+2+3 |
| 9 / 10 | 2+2+2+2+1 / 2+2+2+2+2 | 9 only → 2+2+2+3 |

* **Opening.** Roll once per person, trial d10. Solo rolls twice. Randomly mark two scoring dice before a trio rolls all three. Sum two scoring dice per team, highest team first. Break each two-team tie with a coin bearing the teams on its faces. Randomize larger tied groups directly. Rank controllers inside each team by individual rolls, highest first, breaking equal faces randomly. Fix these orders for the match.
* **One round.** Each team takes one turn moving one pawn, then a scheduled minigame. Every team alternates exactly two pawns, each with a separate position, trail, effects and three-slot bag. Share coins and stars. A pair keeps one pawn apiece. A solo controls both on one phone. A trio rotates controllers independently, A1 B2 C1 A2 B1 C2. No extra resources or moves. After A1, B controls pawn 2 next and C next handles pawn 1. A deposit made on A1 matures on B1 four rounds later.
* **Length.** Host can shorten or extend the trial 40 rounds. Older 20-round studies often moved every player once per round. At five teams the new default means 200 moves, 20 per pawn, 40 scheduled games. Target about 90 minutes with 120 at the upper end. An extra five seconds on every move costs 16m40s. Count interruptions, menus and spectator time.
* **Scheduled games.** Trial 60% all-player games including the finale and 40% representatives. Favour team scoring in all-player games while retaining individual, alliance and asymmetric variety. In automatic selection prioritise the longest wait after two missed games. Keep nominations free. A team with any winners gets one full prize and one win, even if several teammates win. Multiple teams can score. Everyone plays the final scheduled game before awards for a trial 50% premium. No extra round.

## Board, movement and the star race

Use the irregular 3A layout with some of 3C's asymmetry. Event spacing preset **C** is a separate setting. Shared Start, early fork, directional outer loop with shortcuts and detours. Overpasses allow no turn between tracks. Follow the arrows, making choices at forks. Ordinary movement uses a trial d6. Scoring positions, visual coordinates and physical rotating spaces are different things.

| Landing spaces at initial orientation | Current count and placement |
| --- | --- |
| Blue / Red | 51 / 10 |
| Lucky / Unlucky / Item | 5 / 3 / 4 |
| Event | 3 at p19, fork C and rotating north |
| Duel / Chance | 2 at p69 and p55 / 2 at p25 and p33 |
| Boss / Trickster | 1 at **p37 eastern outer** / 1 at p76 |
| Solo challenge | 2 at p50 and p63 |
| Total | 84. Star sites and levers overlay the board. Shops and casino are between spaces. |

In `round-38/board.html` inspect `xy`, `routes`, `positionBoard`, `build`, `assignSpaces`, `rotateSpace`, `stops` and `initialSites`. Use `spacing='C'`, `second=true` and `bossSite='p37'`. Reading the original allocation alone misses later overrides. Check reachability in every orientation and bridge direction.

1. **Levers.** On reaching an available lever, pause, choose pull or pass, then use remaining steps. A pull locks that lever for everyone this round. Declining leaves it free. Changes persist. p17 rotates the six-space central platform 90° clockwise, changing exit connections and carrying riders, physical space types, active and queued sites. Connections repeat after two pulls, physical positions after four. p61 reverses the west bridge. Remote Lever uses the same locks.
2. **Star queue.** One active star and one hidden successor. Ten sites, t0–t7, p60 and bendW. Exclude t2 and bendW only on the opening draw because they are at most six steps from Start. Reveal the next site publicly once any pawn comes within four directed steps of the current star. Keep it visible until the sale. A private Compass peek is separate.
3. **Walking.** Passing a star offers a purchase without its landing reward. On an exact finish resolve the landing effect once, then check affordability. With 18 coins and a 20-coin star, landing on +3 permits the purchase and leaves 1. Passing with 18 misses it. Buying is optional. Each sale immediately advances the queue and increases the global price. Keep walking and offer each new star reached at its new price.
4. **Other arrivals.** A pawn waiting at a site when it becomes active can buy before rolling on its own next turn if still there and the same star remains. No reservation. Active Portal or Switcheroo arrivals permit an immediate purchase. Displaced pawns wait like early arrivals. Boss Shuffle and Moving Walkway defer everyone, including the mover. None of these repeats landing effects. Gust triggers no visits or purchase. Platform rotation alone grants no purchase.
5. **Wallet.** Everyone starts with the first star price. Trial 15 coins, first star 15, Blue +3 and Red −3. Every purchase raises ordinary price. Choose the increment by match length with host override. At five teams, the preview uses +2 through 40 rounds (200 moves) and +1 above. Recheck shorter rosters before generalizing the cutoff. Theft, gifts, wagers, relocation and awards do not increment price. Ordinary losses take at most available positive coins, including Boss fines.
6. **Closing six rounds.** At 40 rounds start on 35. Double only base Blue and Red, with no separate host switch. At base three, Payday gives 6 + 6 and Rain Boots cancels the full Red. The casino invitation ramp is independent.

## Casino, debt and side contests

**One casino.** Keep the K→G shortcut and optional detour at J between p28 and p29, one step longer than bypass. Announce the minimum before entry. The active player can risk shared funds without a partner veto. Commit before discovering the random game. Trial pool of Blackjack, Roulette, Higher or Lower, The Vault and The Pendulum. Play one to three coin wagers on that same game, able to leave after the first. Aim for fair to slightly house-favoured payouts. Existing probability models stand in for real games.

| Ordinary star price | Small | Medium | Large |
| --- | ---: | ---: | ---: |
| Below 25 | 5 | 10 | 15 |
| 25–34 | 8 | 15 | 25 |
| 35–44 | 12 | 20 | 35 |
| 45–54 | 15 | 25 | 45 |

Trial ladder, see `presets` for higher prices. All-in is available. Below minimum risk the remaining positive balance. At zero bypass. Negative balances follow the separate credit rule.

**Star wager.** With at least one star and one coin, offer the alternative on 10% of visits. In the last six rounds use 12, 12, 15, 15, 18, 18 percent. This changes invitations only. Decline and make the compulsory coin wager, or replace the coin session with a star wager. Risk one for net +1 with two vaults or net +2 with three. Resolve two directly. With three, reveal a random unchosen vault. Revealing the prize loses immediately. Otherwise keep or switch between the remaining two. The reveal is blind, preserving a one-third win chance. After winning or losing, if a star remains, offer one fresh 50/50 pick risking exactly one more star. Net outcomes from the visit are −2 or 0 after a loss, 0 or +2 after a single win, +1 or +3 after a double win. No further press.

**Duel.** Compulsory on landing. Shuffle one individual and one team contest in each pair of draws. Any solo involvement makes it 1v1. A trio initiating a team Duel fields current and following controllers. A challenged trio fields its next two. Draw up to three distinct eligible rivals, trial double weight for those ahead by stars then coins. For individual contests show a representative. Choose or spin uniformly from the visible list before seeing the random stakes.

* Protect opponents below five coins except leaders including ties. If all protected, challenge the richest for non-coin stakes. The initiator always plays. Trial funded compulsory coin cap is half ordinary star price. Either side can propose a funded raise up to the price. The other side can keep the original stake. Add items then stars as the match progresses. Also test position swaps, item or dice theft, remote lever pulls and casino tickets.
* **Debt.** Only compulsory Duel losses and casino credit can create or deepen debt. Trial floor −10. Reduce a poor team's compulsory five-coin risk to remaining room. At the floor use non-coin stakes. Income pays debt automatically. While negative and above the floor, allow one credit wager per continuous debt episode, immediately or on a later physical casino visit. Stake up to five within the floor. Choose a profile before a random game, trial net +1× at 50%, +2× at ⅓ or +4× at 20%. No star offer or extra credit bets. Reaching zero or above ends that episode.
* **Solo challenge** is a space for one player, independent of team size. Random prize, trial 50% ten coins, 40% an item, 10% +3 steps next roll. Replace unusable movement with coins. Standard failure costs nothing. Trial 20% chance of an optional hard version if the team has five coins. Double prize on success, lose five on failure.
* **Spectators.** Each person on an uninvolved team can independently bet on Duels and Solo challenges. Scale stakes with ordinary star price. Allow different picks from the same wallet. Reserve and edit privately in server order, reject overspending, allow cancellation until lock. **Q366 B** fixes payout rates when betting opens. Use contest difficulty with a small adjustment for completed public results in the current match. Bets cannot move the rates. Lock finalises wagers. Run the countdown alongside instructions with a clear warning, trial ten seconds and warning at three. Reveal bets together. Preserve the quote and reservations across recovery and settle once.
* **Q366 trial values.** Start at 50% for Duels, 60% for standard Solo and 35% for hard Solo. Use the [light model](round-39/MILESTONE-1.md#experiment-assumptions) with strength 0.2. Require two equivalent results in the relevant category per player, count shared results at one third and ignore luck. Use difficulty alone without evidence. Cap payouts at 3× and round to whole coins at lock. Keep hidden skill, future outcomes and incoming bets out of pricing. Measure the actual difficulty of playable games.

## Shops, bags and powers

Pass West p21→p22 for movement, East p54→p55 for interference and South p44→Start for economy and support. No extra step. Browse remotely, buy on arrival. Refresh shared stock every four rounds. Trial two common choices across all shops with unlimited supply, plus three local choices per shop, two copies each or one for late items. Unlock stronger tiers over time. Buy, send and buy again within cash, stock and capacity. Do not settle a failed replacement. Item landings offer three distinct free choices, one to keep. Rare items enter in the last third with a trial 1.5× weight for teams trailing by at least two stars.

**Timing and information.** Send either way during the team's turn, including after rolling and in shops. For overflow, pass, replace or make room by transfer. One active use before or after the roll until walking begins. Visiting a shop mid-walk does not reopen that window. Reactive and passive uses are separate. Teams see their own contents. Others see counts plus brief purchase and powerful acquisition announcements. Keep transfers private.

**Trial catalogue.** Exact descriptions, costs and shelf membership live in `goods` and `shelves` in [the snapshot](round-38/board.html). Values below are coin prices. The older Round 21 table predates the four-round deposit and two-pawn solo rule.

| Pool | Early | Middle | Late |
| --- | --- | --- | --- |
| Common | Stride 4, Second Chance 5, Shield 5 | Same pool | Same pool |
| West | Brakes 3, Double Dice 8, Reverse Gear 8 | Pace Setter 8, Relay Baton 9, Portal 11 | Perfect Six 13, Loaded Dice 15, Switcheroo 16 |
| East | Dead Weight 5, Tripwire 9, Gust 8 | Detour 8, Bag Snatch 12, Sabotaged Lever 10 | Heist Contract 15, Star Signal 17, Star Challenge 18 |
| South | Rain Boots 4, Loyalty Card 3, Payday 7 | Safety Net 7, Star Compass 9, Time Capsule 5 | Remote Lever 13, Counterfeit Coin 10, Insurance Policy 14 |

* All teammate board effects target the other **pawn**, including solo teams. Relay grants +4, Portal joins that pawn. Switcheroo can swap with anyone else. Gust retraces a rival's own trail by a uniform 2–6. Tripwire replaces a roll with a uniform 1–3 and the cap survives bonuses. Star Signal preserves price and queue. Trial excludes the queued site and requires at least 12 directed steps from the old site in both directions. Star Challenge calls a compulsory one-star individual Duel against a chosen rival when both can stake one.
* Heist takes up to eight coins or spends a further 15 attempting a star theft. Target defence challenge is deliberately difficult. **15–20% is an unmeasured design target**. Leave the actual minigame for later. Shield covers eligible movement, item and coin attacks. Insurance can prevent a star theft or one-star Duel loss. A blocked thief gets nothing and loses the fee. For an insured Duel the bank pays the winner.
* On a personal attack, the targeted pawn's current controller, or its next controller out of turn, decides using that bag. For shared coin or star protection the first valid response settles once. Save the item on timeout, trial five seconds. Boss bypasses defences.

## Landing encounters

**Lucky and Unlucky.** Visible wheels. Trial paired outcomes in `rewards` are 38% ±5 coins, 12% ±10, 10% own next roll ±2, 12% gain or lose an item, 10% other pawn +3 or −2, 8% shop discount or surcharge, 3% roll again or cap next roll at three, 2% take or give up to three per rival and 5% gain 20 or lose half. Keep the post-casino landing Blue.

**Boss.** Deal three to five distinct hidden cards in random order. Pick one, reveal a random unchosen card, then keep or switch. The reveal can expose the gift. Target 5% free star, otherwise equal chances across ten punishments. See `bossEffects` and `dealBoss`. No defensive items.

* Pool positive coins and redistribute evenly with remainder favouring lower ranks, rob a star or take up to ten coins from a starless team, tax half of positive wallets, run an all-player Survival challenge, shuffle all pawns among occupied positions, trigger Price Surge, put a temporary Duel bounty on the leader, force a donation, purge inventories or run a Boss Auction. Heavy Tax rounds down. Survival and bounty tuning remain experimental. Forced Donation spins 20–50% of richest wallet to poorest, trial round down. Purge removes one random item per nonempty pawn bag.
* **Boss Auction.** One secret team bid editable by teammates until lock, zero allowed. Lowest bidder keeps their money and takes a hidden penalty. All others pay their bids. Tied lows flip coins, heads escape, repeat identical results until one loser remains. Trial timer 15 seconds. The preview's synthetic rival bids are a simulation assumption.
* Auction trial pool is 25% lose 15, 20% lose half, 15% item, 15% star, 10% both next rolls capped at three, 10% miss next shop, 5% nothing. Missing item or unavailable future action converts to up to 15 coins, missing star up to ten. No five-coin token fine. A team on four pays four against a 15 fine, a team on −3 stays at −3.

**Trickster.** Wheel split 15% beneficial, 45% disruptive, 40% situational. Trial weights in `tricks`. Gain four coins (8) or +3 movement (7). Reverse, mystery purchase for five, or give up to four to another team (15 each). Trade places (7), Mixed Bags (8), lever (6), star relocation (4), Crossed Wires (8), Borrowed Time (7). Redraw unavailable results within group. Mixed Bags exchanges a random item per pawn, possibly gifting one to an empty bag. Crossed Wires swaps the team's two positions. Borrowed Time gives the other pawn exactly the steps lost, up to three while retaining one.

**Regional Events.** Fire automatically on landing. Trial equal weights within each region. Two temporary effects per region at most. Repeating one refreshes duration, assigns the new visitor's team as owner and makes it newest. A third distinct effect evicts the oldest. Count full circuits of team turns from activation.

| Trigger | Outcomes and duration |
| --- | --- |
| West p19 | Temporary market at b, one discounted purchase per pass at −3, minimum one, for two rounds. Lucky stretch b and p21 for four. Or first rival crossing p21 loses up to four, trap expires after four rounds. Older H captions describe the previous layout. |
| Fork C affecting K | Add K→E for two rounds, close K→G for two, or collect up to three from each rival crossing K→G for six. Keep the platform route open. |
| Rotating hub | Immediately move riders one step along their exits without visits or landings, give riders +2 next roll, or split 12 bank coins among present teams once per team with remainder to the landing team. |

**Chance.** Always open, no preliminary involvement draw. Landing player times team and exchange reels. That first selected team nominates any member to stop the last reel on a different team. No reel deadline. Example — Team 1 lands and stops on Team 3 and Give 10. Team 3 stops on Team 4. Team 3 pays Team 4 and Team 1 is unaffected. Ordinary pool includes ten coins, half, wallet swap, one item, bag swap, one star. Leave debts with their original teams. Trial 1% chance to **include** swap-all-stars on an ordinary exchange reel. It still takes a timed stop and can involve a zero-star team. Older static weights and forced practice buttons are misleading here. If impossible, redraw a legal ordinary exchange between the same teams. If none, do nothing.

## Finale

1. Settle the last all-player game, including its premium and award credit. Then reveal secret awards. The host sets a **maximum of zero to five bonus stars**, default three. Each qualifying category gives one star. A team can win several. Keep both groups and individual categories secret until the ceremony.
2. Wagers cover **High Roller** (most casino coins staked including credit) and **Casino Ace** (highest positive net casino profit). Earnings cover **Top Earner** (eligible fresh coins under Q255 and Q365 B) and **Best Round** (most eligible fresh income in one team round). Competition covers **Minigame Champion** (scheduled wins including finale only) and **Duelist** (most Duel wins). Count at team level. Casino, Solo and Duel victories are outside scheduled wins.
3. Select across groups first, one per group for three when possible. Then fill from unused eligible categories. Skip nonpositive results. Replace ties with unused qualifying alternatives with unique winners when possible. Otherwise draw one winner from tied leaders. Never repeat a category or create filler.
4. Rank by stars, then actual signed coins. Five stars with −2 beats five with −8. All teams exactly tied for first nominate one person each for sudden death, including any trio member. A solo represents themselves. Simulations splitting ties are estimating expected credit.

## Consistency

**Q250–256 are approved.** Round 39 tested these cases. Q365 B qualifies Q255 for the two earnings awards.

| Decision | Rule and expected case |
| --- | --- |
| Q250 · bag authority | Current controller governs the moving pawn, next controller governs the other. On A1 in a trio, B decides which item to discard from a full bag 2 or declines. A decides for bag 1. A free slot accepts automatically. Solo controls both. A decline leaves the transfer untouched. |
| Q251 · final roll | Resolve dice and replacements, then bonuses and penalties, then enforce any 1–3 restriction, minimum one. Tripwire 3 plus Relay 4 yields 3. Nothing rolls over. |
| Q252 · mass movement | Shuffle or Walkway placing even the active pawn on a star grants no immediate offer. Check for that same active star under that pawn on its own next turn. A sale in between voids the opportunity. No landing or reservation. |
| Q253 · Price Surge | From the next turn count four full trips around the table, ending on the first sale if sooner. A second Surge restarts that duration. Base 35 costs 70 even after a repeat. Casino, Duel and spectator stakes use 35. Sale at +2 makes the next price 37. Expiry alone restores 35. |
| Q254 · opportunity left | Check the actual remaining schedule per affected pawn or team. After team 1 moves in the last round, later teams can still act. Apply only to usable targets. With none, preserve specific conversions first (auction fine, Solo movement to coins), otherwise redraw a usable result or stake of the same type. Hide voluntary purchases that cannot be used. |
| Q255 · fresh earnings | Apply to Top Earner and Best Round. Exclude opening funds, returned stakes, refunds and deposits. A spectator bet of 20 returning 40 earns 20. Time Capsule costs 5 to acquire and 5 to deposit, pays 15 four rounds later and credits 10 earnings on maturity. A 15→40 wallet swap earns 25, the reverse earns zero. Count positive redistribution differences and actual incoming theft or Duel proceeds. Later spending or losses never erase gains. |
| Q256 · award shortage | Host asks for five and only four distinct positive categories qualify. Resolve ties under the usual rule and award four. Setting zero skips the awards. |
| Q365 B · casino proceeds | Exclude casino, casino credit and free casino ticket proceeds from both earnings awards. A 10-coin casino stake returning 20 adds 10 to cash, 10 to High Roller and 10 net to Casino Ace, zero to both earnings awards. Preserve all six categories. |
| Q366 B · fixed prices | A spectator who waits until the warning sees the opening rates even if everyone else changes sides. Close edits at lock, reveal together and pay the accepted bets once. |

## Reproducing the studies

Run from the board-design worktree with Node, checked on v26.10.0. These scripts use built-in modules and read the adjacent HTML. They extract pieces of its inline script by text markers and run them with `new Function`. Renaming a marker can break a runner. Keep numbered snapshots together and unchanged. The first three commands exercise different assumptions.

```sh
node docs/round-38/review.cjs
node docs/round-38/check.cjs
node docs/round-38/awards.cjs 8
```

* **Review.** [Runner](round-38/review.cjs) checks controller roles for 3–10 and then award availability for 2–5 all-pair teams × 10 or 40 rounds × seeds 1–1,000. Compare stdout to [eight JSON lines](round-38/results.jsonl). Layout C, p37, both Solo spaces, four-step preview, starting wallet and price 15, +2, ±3, six boosted rounds, casino routing and a uniformly random winning team paid 4 each round and 6 in the finale. This tests availability under partial settlement.
* **Schedule and clock.** [Checks](round-38/check.cjs) exercise host layouts, opening totals, coin tosses, rotation and timing. Five-pair runs use 3,000 seeds per length at 32, 36, 40, 44 and 48 rounds. Scheduled games are markers in that baseline. Do not assume the UI's double-coin switch, income or bonus ceremony is enabled by this script.
* **Awards.** [Runner](round-38/awards.cjs) accepts 8, 4 or 0 as the ordinary prize. Compare each JSON line in that order with [Round 34 data](round-34/results.jsonl). Match seeds 1–3,000 across closing windows off, five and six. The prize scenario uses one random winning team per round. Keep prize amounts and participation separate in new comparisons.
* **Other experiments.** [Round 29 checks](round-29/check.cjs) cover early arrivals and Chance. [Round 32 comparison](round-32/compare.cjs) varies casino routing and Surge. [Solo study](round-35/solo.cjs) used one pawn, two pawns or a shortened die. [Trio study](round-36/trio.cjs) compares two versus three pawns, including a five-person alternative since rejected. Their older clocks, powers and eligibility rules make them historical controls. Use the actual commands below for deeper replication.

```sh
node docs/round-29/check.cjs
node docs/round-32/compare.cjs
node docs/round-35/solo.cjs 3000 one
node docs/round-35/solo.cjs 3000 two
node docs/round-35/solo.cjs 3000 short
node docs/round-36/trio.cjs 3000
```

**Verification at handoff.** Re-ran the three Round 38 commands above. Review stdout matched the eight saved rows, schedule assertions passed and the 8-coin award run reproduced the first Round 34 row. Checked the initial layout counts and eight opening sites from the graph. Historical Chromium checks covered mobile and desktop layouts, role rotation, shop overflow and transfers, movement powers, opening and awards. Screenshots are in the numbered folders. Those checks used a single browser. No live group timing, network reliability, human strategic behaviour or skill probabilities were measured.

### Findings worth preserving

| Decision and study | What the data actually showed |
| --- | --- |
| Boss, Round 25 | The first experiment ignored avoidance. In 3,000 matched seeds per policy, p37 averaged 2.23 visits ignoring danger, 2.20 with a detour budget of three steps, 1.98 taking any safe exit. West p64 fell from 1.73 to 0.92. The bot used remaining steps at the fork and current connections. It had no foresight about later changes. Earlier six-step preview. |
| Duration, Round 31 | At five teams, 40 rounds averaged about 92 minutes with 15-second turns and 45-second games, or 118 with 20 and 60. The slower case exceeded 120 in 307/3,000. Model adds five minutes setup/finale and seconds per casino bet (8), Solo (20), Duel (30), Boss (10), Trickster (5). Other choices fit inside the assumed turn. Treat as a budget. |
| Closing window, Round 32 | Share of teams visiting the casino rose from 29.5% in the last three rounds to 53.7% in six, or 73.5% when deliberately seeking it. Among 6,042 forced Surge replays with 20 moves left or more, a doubled sale occurred in 27.0% within ten moves versus 50.6% within twenty. These are conditional opportunities. Q253 now separates wager prices. |
| Awards, Round 34 | In the 8/12 prize scenario, 3, 4 and 5 awards displaced a sole leader in 34.8%, 36.7% and 40.4% of 2,991 qualifying matches. At five awards one team took at least three in 54.5% of 3,000. Revisit comeback versus perceived fairness. |
| Odd groups, Rounds 35–36 | 3,000 seeds per scenario, split routing plus casino, 4/6 team prizes, three awards. Nine-player solo first-place share fell from 48.2% with one pawn to 18.8% with two (equal share 20%). Nine-player trio rose from 17.1% with three pawns to 25.6% with two (equal share 25%). Awarding every game to a random individual pushed that trio to 37.7%. Equal team payouts alone cannot ensure participation fairness. |
| Award supply, Round 38 | All 8,000 trials could grant three. At two teams, five would fall short in 582/1,000 short and 73/1,000 forty-round matches. At five teams the figures were 172 and 3. This supports Q256, without guaranteeing three in future models. |

## Integrated simulation plan

**Completed in [Round 39](round-39/MILESTONE-1.md).** The original sequence below records the study design. Preserve the historical runs and controls.

1. **Audit coverage.** Trace `hostPlan`, `openingOrder`, `layout`, `simulate`, `sampleDecisions`, `awardData`, `awardOrder` and `finaleResult`. The main browser replay uses five pairs. Specialized runners vary rosters. The host schedule preview, shop inventory, powers, Chance, auction, wheels and betting labs do not all settle into one match. Some displays use cached study results. Mark each system as settled, previewed, approximated or absent.
2. **Establish one match state.** Keep controllers, pawn identities, turns, sites and ordinary versus asking price distinct. Track actual cash flows and reason for each transaction. Separate spendable cash, reserved bets, debt and award income. Assert caps, conservation for transfers, no duplicate payouts, correct active star identity, timer expiry, controller rights and the seven cases above. Test last-round partial eligibility and odd lengths. For eventual networking, validate actions against current phase and controller, settle once and keep hidden data off other phones.
3. **Add interactions in measurable steps.** Suggested order is the schedule and wallet, star movements and clocks, stock and item use, full encounter settlement, betting, then rewards and standings. Model unresolved games with labelled distributions. Compare each step against the previous version using paired seeds. Log seed, settings, rule version and key choices for replay. Use independent random sequences for dice, star draws, encounters, policies and minigames. A shared seed alone does not hold events constant after decisions diverge.
4. **Stress strategies before tuning.** Compare pure star chase, split targets after reveal, casino rescue or deliberate seeking, hoarding versus spending, teammate assistance, aggressive attacks and Boss avoidance. Bots should use only visible information. Include mixed strategies in one match, 3–10 people, both legal odd configurations, short/default/long matches, team versus individual prize models, and awards off/three/five. Report sample sizes, ties, uncertainty and outlier seeds. Look for repeatable exploits such as farming gross earnings, shared-wallet overspending, a player repeatedly losing agency or a dominant final-round wager.
5. **Measure outcomes people feel.** Time to first purchase, affordability by phase, wallet and debt recovery, star distribution and comeback rates, first-place share by seat and roster, encounter access and avoidance, queue camping, idle time and duration percentiles. Distinguish opportunity, selection and success. Bring the smallest meaningful decision back to the user as a numbered question with lettered choices, a recommendation and evidence. Keep defaults provisional until real tabletop sessions provide timings.

See the [combined results](round-39/STAGE-7.md#5-the-combined-game) for the interactions and remaining human checks.
