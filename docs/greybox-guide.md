# Play and test the greybox

The greybox is the new party board in plain shapes. You can join on phones, draw teams on the wheel, roll for turn order and race for stars on the 84-space board.

## Start it

You need Node.js 22.12 or newer. Run this once in the project folder:

```sh
npm install
```

Then each time:

```sh
npm run greybox
```

1. Open the **Shared screen** link from the terminal on the laptop. Put it full screen on the TV.
2. Connect every phone to the same Wi-Fi as the laptop. Scan the QR code, or type the address under it.
3. If macOS asks whether Node may accept incoming connections, allow it.

| If you want to | Do this |
| --- | --- |
| Fix a join address that doesn't load | `npm run greybox -- --address <laptop IP>`. On a Mac, `ipconfig getifaddr en0` shows the IP. |
| Start with an empty room | `npm run greybox -- --fresh` |
| Test how it recovers | Press Ctrl+C, run `npm run greybox` again, then press **Continue** on the TV |
| Play the original game | `npm start`. Its saves are separate. |

Both games use port 3000, so stop one before you start the other, or add `--port 3001`.

## On the board

![Choosing a road](greybox-stage-3/route-choice-tv.png)

- **Roads.** Pawns follow the arrows and never turn back. At a fork, the phone shows both roads and where this roll would end on each. The numbers match the TV.
- **Star.** The gold star shows its price. You can buy it when you land on it or pass it. A dashed **NEXT** star shows where it goes after that. It appears once a pawn is within four steps.
- **Levers.** The two orange levers turn the centre platform or reverse the wooden bridge. The phone compares leaving and pulling it, with the steps to the star for both of your team's pawns as the board is now. Once pulled, a lever is locked for everyone until the next round.
- **Look around.** Open **Look at the board** on any phone to drag, zoom and tap spaces privately. On your turn, **Move the TV view too** moves the TV with you. It goes back to the game a moment after you stop.
- **Timing.** Phones ask only once the TV has shown the move, whatever their motion settings.
- **Missing player.** At a star, road or lever, the game waits. The host can let a connected teammate answer that one question.

| Works now | Placeholder for now |
| --- | --- |
| Blue and Red spaces, doubled in the last six rounds | Every other symbol. Landing there does nothing. |
| Stars, levers, forks and overpasses | Shop and casino signs |
| One prize per winning team after each round | The result itself. The TV says it was simulated. |
| Standings by stars, then coins | Awards and sudden death |

This version can't open older greybox saves. Finish or drop that match first, and reload every open page.

## Your four-phone test · about 40 minutes

Automated browsers have covered these steps. Steps 1 to 6 and 17 to 20 come from Stage 2, so skip any you have already verified. Steps 7 to 16 are new or changed, and nobody has done them on real phones. Tick each one, and note the phone model, system and browser for anything that fails.

**Before you start.** Update to the latest version and reload any TV or phone page that was already open. Use phones of different makes if you can, including an iPhone and an Android phone. Turn on reduced motion on two of the phones. It's under **Accessibility**, then **Motion** on an iPhone, or **Remove animations** on most Android phones.

- [ ] **1. Join.** Scan the QR code on all four phones. Try a name that's already taken. Write down each phone's model, system and browser.
- [ ] **2. Check connections.** Sit where you'll play and press **Check connections** on the TV. Write down the numbers.
- [ ] **3. Set the length.** Type `250` in the custom box. The TV should say what's wrong and block the draw. Type `36`, wait for the summary to show it, then select it and quickly type `36` again. It should still say 36 after a refresh. Then choose **10 rounds**.
- [ ] **4. Draw teams.** Spin once, press **Someone joining or leaving?** and undo the draw. Draw again for everyone. Rename one team from a phone.
- [ ] **5. Restart during a draw.** Undo the draw, start another and spin twice. Stop the server and start it again. The TV should wait for **Continue** with the same two people placed. Finish the draw.
- [ ] **6. Roll for order.** Tap **I'm ready**, then **Roll** on every phone. Can someone new explain who goes first and why?
- [ ] **7. Play three rounds with touch.** From the couch, can everyone read whose turn it is, which pawn moves, where the star is and the scores?
- [ ] **8. Watch every move to its end.** On phones with and without reduced motion, no question or **End turn** button should appear before the TV has shown the pawn arriving. The next player should never start before the last landing has been shown. If the laptop also has reduced motion, try a turn with it on. Pawns then jump from space to space, and everything still waits.
- [ ] **9. Choose roads.** At a fork, does the player know which road is which without help? Is the TV comfortable to follow?
- [ ] **10. Compare a lever.** The orange lever at the bottom left is close to Start. Before answering, ask the player to explain the table: what would change, and how far each pawn is from the star either way. Pull it, and ask the others what changed. Check that the next team can't pull it in the same round.
- [ ] **11. Time the turns.** Time a turn with two or more questions in one roll. Did anyone get bored waiting for the TV?
- [ ] **12. Buy a star.** Check the coins, the new price and that the star moves. If someone passes it, check that the pawn keeps walking.
- [ ] **13. Look around.** Drag and pinch the board on two phones at once. The TV should stay still. Then the active player turns on **Move the TV view too** and drags. The TV should follow, then return to the game a moment after they let go. Drag again during a long move, and just before a pawn stops. Close the board, and end a turn while dragging. The TV should never stay stuck.
- [ ] **14. Restart during each choice.** Stop the server while someone is choosing a road and start it again. After **Continue**, the same question, steps and coins should be waiting. Repeat at a lever and at a star. Repeat while a pawn is moving: after **Continue** nobody should have to wait for the rest of the move.
- [ ] **15. Hand over a road and a lever.** Turn on airplane mode while someone is choosing. The TV should wait. Press **Let … answer** and decide on the teammate's phone. If the same roll brings another question, the TV should ask you again.
- [ ] **16. Come back in time.** Repeat step 15, but reconnect the first phone before the teammate answers. The question should return to it and leave the teammate's phone.
- [ ] **17. Lose a phone before a roll.** Lock the phone of the player whose turn it is and wait for the red warning. Unlock it and check it returns to the same player. Repeat, and press **Roll for** on the TV.
- [ ] **18. Lose a star choice.** At a star, turn on airplane mode, press **Let … answer** and decide on the teammate's phone. At another star, reconnect the first phone before the teammate answers. The choice should return to it.
- [ ] **19. No internet.** Unplug the router's internet cable but keep its Wi-Fi on. Join and play one turn. Watch for phones that switch to mobile data.
- [ ] **20. Motion, optional.** Follow the next section on each phone. A failure here doesn't hold up Stage 4.

Also note how long a round takes, and any moment when people were bored or lost.

## Test motion on a real phone

Phone browsers only share motion with secure (https) pages. The normal link is http, so motion can't work there. For a motion test only:

```sh
npm run greybox -- --https
```

The laptop makes its own certificate, so every browser warns before it opens the page.

- **iPhone:** tap **Show Details**, then **visit this website**.
- **Android:** tap **Advanced**, then **Proceed**.

Join, tap **Try motion** and choose **Allow** if asked. Shake the phone and check that the bar fills. Write down the phone model, system and browser, whether the page opened, whether it asked and whether shaking worked.

It has worked on one physical phone, whose model wasn't recorded. Safari in the iOS 18.1 simulator failed to open the page. Other phones, and several at once, are untested. Don't use this mode for guests. The normal link stays http, and every motion game will have a touch version (Q370 A).

## What the connection labels mean

| Label | Typical reply | Slowest reply | Unanswered |
| --- | --- | --- | --- |
| Good | up to 150 ms | up to 500 ms | none |
| Fair | up to 400 ms | up to 1.5 s | 1 |
| Poor | slower | slower | 2 or more |

The label shows the worst of the three. These limits are guesses until you've tested on real Wi-Fi.
