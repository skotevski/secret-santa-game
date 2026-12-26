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

## Your four-phone test · about 20 minutes

Automated browsers have covered these steps. Real phones, real Wi-Fi and the view from the couch have not been tested. Note anything that fails, with the phone model.

1. **Join.** Join from four phones, including an iPhone and an Android phone if you can. Try a name that's already taken.
2. **Test the phones.** Tap **Try motion** on each phone. On the normal link, expect "This browser blocks motion". The TV shows each result beside the player's name.
3. **Check connections.** Press **Check connections** on the TV with everyone sitting where they'll play. Write down the numbers.
4. **Draw teams.** Choose **10 rounds**, start the draw and press **Spin** for each person. Rename one team from a phone.
5. **Roll for order.** Tap **I'm ready**, then **Roll** on every phone. Can someone new explain who goes first and why?
6. **Play three rounds.** Roll, buy or pass, and end each turn on the phone. From the couch, can everyone read whose turn it is, where the star is and the scores?
7. **Lose a phone.** Lock the phone of the player whose turn it is and wait for the red warning on the TV. Unlock it and check it returns to the same player. Repeat, and press **Roll for** on the TV.
8. **Lose a decision.** When someone is offered the star, turn on their airplane mode. Press **Let … answer** and decide from the teammate's phone.
9. **Lose the laptop.** Stop the server in the middle of a turn and start it again. Check that the TV waits for **Continue** and nothing has changed.
10. **No internet.** Unplug the router's internet cable but keep its Wi-Fi on. Join and play one turn. Watch for phones that switch to mobile data.

## Test motion on a real phone

Phone browsers only share motion with secure (https) pages. The normal link is http, so motion can't work there. For a motion test only:

```sh
npm run greybox -- --https
```

The laptop makes its own certificate, so every browser warns before it opens the page.

- **iPhone:** tap **Show Details**, then **visit this website**.
- **Android:** tap **Advanced**, then **Proceed**.

Join, tap **Try motion** and choose **Allow** if asked. Shake the phone and check that the bar fills. Note whether the page opened, whether it asked and whether shaking worked. This mode hasn't been confirmed on an iPhone, so it may fail. Don't use it for guests.

## What the connection labels mean

| Label | Typical reply | Slowest reply | Unanswered |
| --- | --- | --- | --- |
| Good | up to 150 ms | up to 500 ms | none |
| Fair | up to 400 ms | up to 1.5 s | 1 |
| Poor | slower | slower | 2 or more |

The label shows the worst of the three. These limits are guesses until you've tested on real Wi-Fi.
