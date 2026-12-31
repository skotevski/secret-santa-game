# Parcel Recall

**The brief.** Five parcels appear on the TV, one each second. Each is one of four designs, and the same one can come again. Then the TV hides them, and everyone has 15 seconds to enter the order on their own phone and send it once. Each parcel in exactly the right place is a point. The highest score wins, and everyone who has it. If nobody has a point, nobody wins.

**Status.** A draft. No ordinary match picks it. Only `game:play` does, and a [whole test match](../../../docs/greybox-guide.md#try-a-whole-match) that names it.

## Try it

You need the laptop, its screen or a TV, and phones in the same Wi-Fi. In the project's folder, run `npm ci` once.

**One phone against three computer players:**

```sh
npm run game:play -- parcel-recall --players 4 --bots 3 --port 4101
```

**Four phones, no computer players:**

```sh
npm run game:play -- parcel-recall --players 4 --bots 0 --port 4102
```

**Inside a short match,** at the end of round 1:

```sh
npm run game:play -- parcel-recall --in-match --players 4 --bots 3 --port 4103
```

1. Open the TV link from the terminal on the laptop, and put that page on the TV.
2. Scan the code with each phone. Enter a name and pick a seat. Then press **Start** on the laptop.
3. Press **I'm ready** on every phone.
4. Watch the TV. When it says so, tap the parcels in order. To change one, tap it in the row above and choose again. Then press **Send my answer**. Without that, nothing counts.
5. **Play again** is on the phones and on the TV. Nobody has to scan again.
6. Press Ctrl+C in the terminal to stop.

**What to look for:**

- Can everyone read the parcels from their seat, and see that two of the same are two?
- Is one second for each parcel right? Are 15 seconds too many or too few?
- Did somebody tap a wrong parcel, and could they correct it?
- How often did everybody have all five?
- Did the game stop because a phone went quiet, although nobody had put it away?
- With four phones: lock one while the parcels are on the TV, go on without it, and then unlock it.

## Secrets

| What | Who may know it, and when |
| --- | --- |
| A parcel | The TV, during its own second. Everyone, with the result. |
| The parcels that already went by, and those to come | Nobody before the result |
| Somebody's answer | That player, once it is sent. Everyone, with the result. |
| Scores | Nobody before the result |

Who has sent an answer is public. What somebody has entered but not sent stays on their phone.

## Computer players

They watch the TV, keep what they saw by place, and enter it after 2.5 to 7 seconds. They miss a parcel now and then, most often in the middle, and some mix up two neighbours. What they missed, they guess.

In 1,000 repeatable games between four of them, they had 4.4 of 5 points on average. 62% of their answers were perfect. In 1,000 games of two of them against two players who guess blindly, it was 4.4 against 1.3 points. Blind guessing should give 1.25. The blind players won or tied in 5 of those.

**Alone against computer players.** Works. Nobody has to talk or work together.

## Tuning, all of it a first try

- **One second for each parcel, and 15 seconds to answer.** Both are in `shared.ts`. `seconds` in `game.ts` is their sum, and a test compares them.
- **Ties are very common.** In 85% of the 1,000 games between four computer players, at least two shared the win. People may do better or worse. If ties are as common with people, more parcels, less time for each or a fifth design would make it harder.

## Limits

- **An entry that isn't sent survives a pause, but not reloading the page.** The laptop never gets it, and doesn't send it for anybody when the time is up.
- **After a restart by the host,** there is a new order, and every entry is empty. One exception: a phone that was away for the restart and for all five new parcels still shows what it had entered before. Nothing is sent until its player presses Send.
- **Someone who comes back** can still answer, but parcels they missed aren't shown again.
- **No sound of its own.**

## Untested

Nobody has played this on a real phone, a real TV or real Wi-Fi. It was only played in simulated phones from 320 by 568 pixels and TVs of 720p and 1080p, all on one laptop. Nobody has judged whether it is fun, or whether the times are right.
