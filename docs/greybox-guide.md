# Play and test the greybox

The greybox is the new party board in plain shapes. You can join on phones, draw teams on the wheel, roll for turn order and play turns on a temporary 12-space board.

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

## Your four-phone test · about 25 minutes

Automated browsers have covered these steps. None has been done yet with four real phones. Tick each one, and note the phone model, system and browser for anything that fails.

**Before you start.** Update to the latest version and reload any TV or phone page that was already open. Use phones of different makes if you can, including an iPhone and an Android phone.

- [ ] **1. Join.** Scan the QR code on all four phones. Try a name that's already taken. Write down each phone's model, system and browser.
- [ ] **2. Check connections.** Sit where you'll play and press **Check connections** on the TV. Write down the numbers.
- [ ] **3. Set the length.** Type `250` in the custom box. The TV should say what's wrong and block the draw. Then choose **10 rounds**.
- [ ] **4. Draw teams.** Spin once, press **Someone joining or leaving?** and undo the draw. Draw again for everyone. Rename one team from a phone.
- [ ] **5. Restart during a draw.** Undo the draw, start another and spin twice. Stop the server and start it again. The TV should wait for **Continue** with the same two people placed. Finish the draw.
- [ ] **6. Roll for order.** Tap **I'm ready**, then **Roll** on every phone. Can someone new explain who goes first and why?
- [ ] **7. Play three rounds with touch.** Only the right phone should be able to act. From the couch, can everyone read whose turn it is, where the star is and the scores?
- [ ] **8. Lose a phone.** Lock the phone of the player whose turn it is and wait for the red warning. Unlock it and check it returns to the same player. Repeat, and press **Roll for** on the TV.
- [ ] **9. Lose a decision.** Play on until someone is offered the star, then turn on their airplane mode. Press **Let … answer** and decide on the teammate's phone. If the same turn reaches another star, the TV should ask you again. That is rare.
- [ ] **10. Take a decision back.** At another star, let the teammate answer, then reconnect the first phone before they do. The decision should return to it.
- [ ] **11. Restart during a decision.** Stop the server while someone is deciding and start it again. After **Continue**, the same choice should be waiting and the coins unchanged.
- [ ] **12. No internet.** Unplug the router's internet cable but keep its Wi-Fi on. Join and play one turn. Watch for phones that switch to mobile data.
- [ ] **13. Motion, optional.** Follow the next section on each phone. A failure here doesn't hold up Stage 3.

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
