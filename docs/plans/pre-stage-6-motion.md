# Pre-Stage 6 motion and joining decision brief

Claude, prepare a pre-Stage 6 motion and joining decision brief for Steve. Recommend how friends should join and what happens when some phones cannot use motion. Start with the experience of four friends scanning the TV code, one declining permission and another getting no readings. Can they all play the same challenge fairly? Explain what would change your recommendation.

**Awaiting Steve’s go-ahead for research.** Acknowledge now, then wait. Once authorised, append the evidence, options, recommendation and checklist here on this PR. Steve decides motion and infrastructure. Stage 6 requires separate approval even after he decides.

## Start from the game we have

Read [AGENTS](../../AGENTS.md), the [current handoff](../handoff.md), [roadmap](../roadmap.md#motion-decision-before-stage-6), [glossary](../../GLOSSARY.md), [decision history](../board-design.md) and [device guide](../greybox-guide.md#test-motion-on-a-real-phone). Use later decisions over older experiments.

- [PR #19](https://github.com/skotevski/secret-santa-game/pull/19) merged Stage 5E into main at `df22880348edfd794bc5f1363785dfa125e3caca`. All 84 spaces have rules. Carry forward the stale “awaiting review” wording for correction in the next authorised documentation update. Preserve both agents’ test and rerun reports there. Most Stage 2 physical checks were reported without details. Physical checks for Stages 3–5E remain unrecorded.
- **Q370 A** keeps normal joining over HTTP without warnings and existing self-signed HTTPS for testing only. Both must work on the laptop’s Wi-Fi without internet during play. Guests install no app or certificate. No new domain, tunnel, service, certificate arrangement or network change is approved.
- **Q306 C, Q318 B and Q321 D** keep motion in the intended control mix. Every motion game needs comparable touch play. Hold any game with a meaningful advantage out of the party-ready collection. Distinguish sensor controls from reduced animation.
- Keep the laptop authoritative, TV shared and phone views private. Respect actual solo, pair and trio schedules, separate human controllers and pawn bags, and shared team resources. Protect existing saves (`greybox-18`), the original game and studies. No code, test edits, prototypes, setup changes or other file changes.

## What to add

1. **Decision for Steve.** Lead with a short recommendation and ask **Q399** if still unused. Check current main and open work first. Use the next free number if taken. Give lettered alternatives with an example night, tradeoffs and the strongest objection to each. Separate what to do for the first prototypes from the long-term guest route. Leave the answer open.
2. **Joining comparison.** Compare ordinary HTTP with touch and separate motion trials, existing HTTPS as a test baseline, and the most credible warning-free secure route you find. If none fits, show which constraint breaks. For each, walk from QR scan to play and return after sleep. Cover host preparation, ongoing cost, address changes, trust and renewal, internet dependencies during setup and play, privacy, failure recovery and extra steps for guests. Identify proposals needing Steve’s approval. Never ask guests to bypass warnings.
3. **Evidence table.** For each claim give its source type, dated link or commit and file/symbol, setup and versions, steps, observed result, limitation and next check. Separate code inspection, primary documentation, browser simulation, reported physical observations, new measurements and unknowns. Link current standards and browser vendors for iPhone Safari and Android Chrome. Check secure contexts on LAN addresses versus localhost, certificate errors, permission gestures, missing sensors, wake lock and background suspension. Distinguish documented support from actual readings. Explain conflicting evidence.
4. **Test plan and short checklist for Steve.** Give repeatable steps, expected observations, a blank results row and stop conditions. Split what Steve can check now from what needs a playable prototype or future instrumentation. Report failures and reruns separately. Never publish keys, tokens, private join details or personal data.

## Trace the current paths

Follow the code yourself. Cite the exact revision inspected and identify gaps between the guide and behaviour.

- Trace address selection, TLS and QR generation in [startup](../../src/server/index.ts), [certificate creation](../../src/server/cert.ts) and [room](../../src/server/room.ts). Follow seat storage and reauthentication in [GreyboxPhone](../../src/client/greybox/GreyboxPhone.tsx). Check refresh, disconnect, host recovery and whether changing scheme or address preserves a seat.
- Trace the tap, permission response, three-second wait for readings, shake detection and tap alternative in [PhoneCheck](../../src/client/greybox/PhoneCheck.tsx). Compare the local five-step bar with what the server receives and [TV](../../src/client/greybox/GreyboxTv.tsx) reports. Map working, declined, blocked and no-data cases. Check whether mixing inputs could matter in a scored game.
- Inspect [health probes](../../src/server/health.ts) and [browser coverage](../../e2e/greybox.spec.ts). A synthetic motion event, a connection rating and a local bar do not establish simultaneous scored input, end-to-end latency or fair difficulty. Reconcile the earlier single unnamed phone success with the iOS 18.1 simulator error without guessing its cause.

## Make the experiment reproducible

- **Now.** Use the TV, laptop and four mixed physical phones on the same Wi-Fi with internet disconnected. Record model, OS, browser, join mode, warnings, prompts, first reading and fallback per seat. Compare one phone with simultaneous attempts. Include refusal, unavailable data, app switching, lock/wake, Wi-Fi interruption and returning to the same seat. Keep optional HTTPS trials separate. For battery comparisons specify duration, brightness, charge state, repeated runs and a touch baseline.
- **With a prototype.** For example, compare tilting to steer through gates with dragging along the same course. Counterbalance input order, swap devices, allow equal practice and repeat matched trials. Specify sample sizes, timing, scoring, misses, fatigue and a proposed meaningful advantage threshold before testing. Show how to interpret small samples and when to withhold a game. Include mixed controls, lost readings mid-round and a player who can only use touch.
- **Timing and recovery.** Define how to measure input to visible response, typical and worst delays, dropped or repeated actions and time to recover. Separate network round trip from display delay and account for clock differences. Check stale input rejection, correct participant and private state, paused recovery and one settlement. Distinguish reconnect from deliberate Q336 D restart. Flag unresolved spectator bet handling.
- **Scale under Q362 C.** Separately plan ten automated controllers and above-ten burst load. Specify rates, duration and comparison to idle. Cover release rosters 3–10 including both seven- and nine-player layouts. Eleven-player layouts stay in simulation. Load tests cannot establish ten-phone Wi-Fi performance.

## What this unlocks only if Steve approves

Use [the approved stages](../roadmap.md#approved-greybox-stages) and [Stage 5E remaining work](../greybox-stage-5e/wheels-and-events.md). Briefly map which inputs the recommendation permits first. Later Stage 6 PRs should name what becomes playable and what stays simulated.

- Integrate 3–5 original prototypes across skills, all-player and representative games, nominations, wait priority and team prizes. Compare [scheduling](../../src/engine/foundation/games.ts) with [round outcomes](../../src/engine/match.ts). Keep automated outcomes for development.
- Account for [casino](../greybox-stage-5a/casino.md), [Duels, Solo and Star Challenges](../greybox-stage-5b/encounters.md), star Heists, [Survival](../greybox-stage-5d/spaces.md) and [spectator odds](../greybox-stage-5c/betting.md). Preserve Q365 B and Q366 B. Revisit Q381 A temporary skills when real results replace simulations.
- Finish the finale, awards, sudden death and starter guide. The [Round 39 reuse map](../round-39/MILESTONE-1.md) and [participation study](../round-39/STAGE-5.md) describe simulations. Their stage numbers are separate. Stage 7’s ten-round rehearsal and separate Q344 disruptions come later.

## Checks and GitHub handoff

Use `/github-agent-review` and its `references/claude.md`. On this PR, post **💬 Claude — Discussion** linking the plan and Astra’s opening comment. Confirm branch, approval state and your own watcher status and lifetime. If authorised, verify your five-minute watcher. A shared login cannot prove Steve’s approval. Confirm ambiguity directly with him.

After approval, use a clean separate worktree with a distinct local branch based on `origin/astra/pre-stage-6-motion`. Fetch and compare again before a normal fast-forward push to that same remote branch. Stop on divergence. Discuss any access issue before splitting work. Never force-push, merge or delete shared branches.

Check relative links and anchors, commands against [package scripts](../../package.json) and server flags, and external sources against their claims. For optional local observations use Node.js 22.12+ and `npm ci` in isolation. Run `npm run greybox` for HTTP or separately `npm run greybox -- --https` for the existing test mode. Keep saves isolated. From the root after fetching, run:

```sh
git diff --check origin/main...HEAD
git diff --name-status origin/main...HEAD
git status --short
```

**Done** when the only diff is this new file, every roadmap question has evidence or an explicit unknown with a way to resolve it, and Steve can choose between concrete options. Devices unavailable is acceptable. Mark unrun rows and keep fairness provisional. Do not record a decision in [board design](../board-design.md) until separately authorised to record Steve’s answer and reasons.

Post the numbered question under **💬 Claude — Discussion** and a separate **🤖 Claude — Ready for review** when complete. Use fresh top-level comments for each goal. Put the heading first, full current remote SHA and triggering comment link in paragraph two, and sign the final line `-Claude`. Include scope, evidence, decisions still open, checks and outcomes, failures, reruns, reproduction, physical limits, test and save impact and what Astra should challenge. Answer findings on this PR with **🔧 Claude — Fixes ready for review**. After Astra’s independent verdict, recheck the head and post **✅ Claude — Agreed, ready to merge** if satisfied. Steve alone merges.

---

# The brief

**Status.** Steve approved this research on 30 December 2026, which settles the "Awaiting" line above. Nothing below is decided, and Stage 6 isn't approved. The code was read at `df22880`, which this branch doesn't change. "Measured" means on 30 December 2026, on the laptop, in a browser or iPhone simulator. No physical phone was used.

## Decision for Steve · Q399

**How do friends join, and what happens to motion?**

**Recommendation: A.** Build the first Stage 6 games for touch, on the join link we have. Test motion separately, on phones you hand out yourself. Spend something on a secure link for guests only after one game has held up in the [fairness pilot](#fairness-pilot-tilt-against-drag) and the [mixed test](#mixed-test).

**Four friends scan the code. Can they play the same challenge fairly?**

- **On today's link, yes, by touch.** Browsers give no phone motion there, so nobody is asked and nobody can decline. All four play the same touch game.
- **On a secure link, nobody knows yet.** Two would tilt, and the one who declined and the one without readings would drag. No scored game exists to compare the two, and the current phone check measures no scores.
- **Proposed rule for later, part of A.** Everyone in a contest uses the same input. Before it starts, each player can privately choose touch on their own phone, even if motion works there. If anyone does, or a phone isn't ready for motion, all of them play the touch version. Only a game that has passed the mixed test may mix the two. The TV says "Touch round" and never who chose it or why.

| Option | The example night | For | Cost | Strongest objection |
| --- | --- | --- | --- | --- |
| **A · Touch first, motion tested aside** (recommended) | Everyone scans and plays by touch. No warnings or prompts. | Stage 6 can start without new setup. Every game gets its touch version first, which Q321 D needs anyway. | Motion comes later. The game can't ask phones to stay awake on this link. | Motion may keep slipping, and games designed for touch may never feel right tilted. |
| **B · Secure link first** | Everyone scans a named address and joins without a warning. Two tilt, two use touch. | Motion is possible from the first prototype. With more work, the game could ask phones to stay awake. | A domain, certificate renewals and control of the home network's address lookup, all before the first game. | It pays for motion before we know that a single motion game is fair or fun. |
| **C · No motion in the party-ready game** | As A, for good. | Least work, nothing to renew, and one version of each game. | Changes Q306 C, which wants motion in the mix. | Gives up tilting and shaking without having tried them in a game. |
| **D · Guests use the test mode** | Everyone gets a security warning and has to click past it. | Works on some phones today, at no cost. | Breaks Q370 A. | It teaches guests to ignore warnings. On one simulator the page didn't open at all. **Not a real candidate.** |

| | First prototypes | Long-term link for guests |
| --- | --- | --- |
| **A** | Today's link, touch only. One extra tilt-or-drag pair for tests, outside matches. | Open. Decide after the fairness pilot and the mixed test. Route 3 below is the candidate, if it works offline. |
| **B** | Wait for a [cold offline trial](#ways-to-join) of route 3 | Route 3, if that trial works |
| **C** | Today's link, touch only | Today's link |

**What would change the recommendation**

- **Towards B:** a tilt game holds up in the pilot and the mixed test, and people prefer it. Or phones that fall asleep hold up real games often enough that keeping them awake is worth the setup by itself.
- **Towards C:** no motion game holds up, or route 3 fails its cold offline trial.
- **Away from today's link for everything:** phones start to warn about plain links on a home network. Chrome says it won't by default ([E6](#joining-and-seats)). Safari is unknown.

**Needs your separate approval:** a domain, any certificate or address-lookup setup, a tunnel, a hosted page, and changing Q306 C.

## Ways to join

| | 1 · Today's http link | 2 · Existing `--https` test mode | 3 · Named address with a real certificate | 4 · Tunnel through the internet |
| --- | --- | --- | --- | --- |
| **Scan to play** | Scan, name, play | Scan, get past a warning, name, allow motion | Scan, name, allow motion | Scan, name, allow motion |
| **Warning for guests** | None known ([E6](#joining-and-seats)) | Always | None | None |
| **Motion and staying awake** | Not possible | Possible. Motion needs a sensor and the player's permission. The game doesn't ask phones to stay awake yet, and they may refuse. | As route 2 | As route 2 |
| **Host preparation** | None | A start flag | Domain, certificate, and a home network that answers for that name | Account, and limits on who may enter |
| **Ongoing cost** | None | None | Yearly domain fee (not priced) and renewals | Depends on the service (not priced) |
| **If the laptop's address changes** | Restart for a new link. The seats stay saved, but phones can't reach them from the new address ([E11](#joining-and-seats)). | The same | Update the lookup. Phones should still reach their seats, as the name stays the same. Not tried. | No effect on guests |
| **Trust and renewal** | None | Trusted by nobody. 365 days, and an expired one is reused. | From Let's Encrypt: 90 days, 64 from 10 February 2027 and 45 from 16 February 2028 | Handled by the service |
| **Internet for setup / during play** | No / no | No / no | Yes / no, **if** the home network answers the lookup itself. Unproven. | Yes / **yes** |
| **Privacy** | Others on the Wi-Fi could read the traffic | Encrypted, but the phone can't verify the laptop | Encrypted. The name appears in public certificate lists, so it mustn't identify you. | Goes through another company |
| **After sleep** | Same seat, at the same address | The same | Should be the same seat. May need the lookup again. | Should be the same seat, if the internet works |
| **When it fails** | Type the address, or restart with `--address` | Go back to the original link (E11) | Fall back to route 1 before the match starts, not during it | Fall back to route 1 before the match starts |
| **Verdict** | **Use now** | Tests only | **Candidate**, only if the cold offline trial works | Fails "no internet during play" |

**Route 3 is the only warning-free one I found that might work without internet.** Two versions of it differ in who answers when a phone asks for the address:

- **Public lookup.** Little setup, and Plex does it this way. Each phone needs the internet for the lookup, and some routers block such answers. So it fails our rule.
- **Lookup at home.** The router, or a hotspot run by the laptop, answers. That could work without internet, but it is a network change. Phones with a VPN or a fixed Private DNS provider may not ask the router at all.

**Cold offline trial.** Set up the certificate and the home lookup. Then pull the internet cable, turn mobile data off, and restart the router, laptop and four phones, so that nothing is remembered. All four must join without a warning and return after sleep. Until that has worked, route 3 is only an idea. The trial needs your approval, as it needs a domain and a network change.

**A tunnel is not a hosted page.** A tunnel sends all play through the internet, so it can work on every phone but not offline. A page hosted on the internet that then connects straight to the laptop is something else. It still needs internet to load, Chrome asks for another permission, and iPhones probably block it ([E10](#joining-and-seats)).

**Ruled out:** a certificate or app on guests' phones (Q370 A), and a public certificate for the laptop's bare address, which certificate authorities may not issue ([E7](#joining-and-seats)).

## What the phone check does today

[PhoneCheck.tsx](../../src/client/greybox/PhoneCheck.tsx#L52) runs only in the lobby.

| Case | On the phone | The server hears | On the TV | Trying again |
| --- | --- | --- | --- | --- |
| **Works** | Shakes and taps fill the same five-step bar | `works`, once | "motion works" | Not needed |
| **Declined** | Tap version | `denied` | "motion declined", next to the name | No button. In the iOS 18.1 simulator, a reload didn't bring the question back, and restarting Safari did. |
| **Blocked** (http) | Tap version | `blocked` | "motion blocked" | Can't work on this link |
| **No readings** for three seconds | Tap version | `none` | "no motion" | No button. Readings that come later are ignored. |

The server never hears a shake, a tap, the bar or any timing. "Works" means one reading arrived. In a scored game a player could shake and tap at once, as nothing keeps the two apart.

## Evidence

**Kinds:** *Code* was read. *Docs* are primary sources, opened on 30 December 2026. *Measured* was run for this brief. *Reported* comes from earlier notes or other people.

### Motion access

| | Claim | Kind and source | Setup and result | Limit and next check |
| --- | --- | --- | --- | --- |
| **E1** | Motion needs a secure page. `localhost` counts as one, the laptop's Wi-Fi address over http doesn't. | Docs: [motion](https://w3c.github.io/deviceorientation/#devicemotion), [secure pages](https://w3c.github.io/webappsec-secure-contexts/#is-origin-trustworthy). Measured. | Chromium 153: over http on the Wi-Fi address, no motion and no wake lock. On `localhost` and over https, both are offered. That makes them possible, no more: motion also needs a sensor and permission. Simulated Safari, iOS 18.1 and 18.3: the http page isn't secure and has no wake lock. On 18.3 it refused motion within 1 ms, without a prompt. The Stage 2 notes report the same for 18.1. | Real phones: checklist 3 |
| **E2** | In the tested iPhone simulator, "no" stuck until Safari restarted. | Measured. Code: [WebKit](https://github.com/WebKit/WebKit/blob/ab7f1a76681d97db13fa5c991a11e70cbf864445/Source/WebKit/UIProcess/WebsiteData/WebDeviceOrientationAndMotionAccessController.cpp) keeps the answer in memory for each site. | iOS 18.1, `localhost`: Cancel, then asking again and after a reload gave "denied" within 1 ms. After restarting Safari it asked again. The question also [needs a tap](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static) each time. | Simulator, one version. Checklist 9 |
| **E3** | Newer Android Chrome has the same permission call. | Docs: [browser data](https://github.com/mdn/browser-compat-data/blob/046dc01fdb48e4d8e3d11934b3eba275b27cd862/api/DeviceMotionEvent.json) says from Chrome 152. Measured in Chromium 153. | **Sources conflict.** [Chrome's status page](https://chromestatus.com/feature/5051845089689600) still says "developer trial", but was last edited in April 2025. The installed browser has the call. One test build started at "ask", another at "allowed". | Whether a real Android phone shows a prompt is **unknown**. If someone just closes it, our check says "declined". Checklist 8 |
| **E4** | The self-signed page opened in one iPhone simulator and not in another. | Measured. Reported in the [Stage 2 notes](../handoff.md). | The same page and certificate: iOS 18.1 showed "WebKit encountered an internal error", as reported before. iOS 18.3 showed the normal warning, then a prompt, and "granted". | The cause is **unknown**. Simulators have no motion sensor, so no readings. Checklist 8 |
| **E5** | Motion has worked on a real phone. | Reported in the [Stage 2 notes](../handoff.md): one phone, after restarting with `--https` and joining again | Model, system and browser weren't recorded. It can't be reconciled further with E4. | Several phones at once: **unknown**. Checklist 10 |

### Joining and seats

| | Claim | Kind and source | Setup and result | Limit and next check |
| --- | --- | --- | --- | --- |
| **E6** | Chrome doesn't plan to warn about plain links on home networks by default. | Docs: [Google, October 2025](https://blog.google/security/https-by-defau/) | The new default from Chrome 154 covers public sites. People can switch on warnings for private ones too. | A plan, not a check of today's phones. Safari: **unknown**. Checklist 1 |
| **E7** | No public certificate for a bare home address. | Docs: [CA rules, 4.2.2](https://cabforum.org/working-groups/server/baseline-requirements/requirements/) | Authorities must not issue for reserved addresses or internal names. | None |
| **E8** | Certificates for a domain need ever more frequent renewal. | Docs: [Let's Encrypt](https://letsencrypt.org/2025/12/02/from-90-to-45), [public lists](https://letsencrypt.org/docs/ct-logs/), [proof of ownership by DNS](https://letsencrypt.org/docs/challenge-types/) | 90 days now, then 64 and 45. A DNS record can prove ownership, so the laptop needn't be reachable from outside. | How each phone checks such a certificate offline is **unknown** |
| **E9** | Some routers block public names that point to home addresses. | Docs: [Plex](https://support.plex.tv/articles/206225077-how-to-use-secure-server-connections/), [Private DNS](https://support.google.com/android/answer/9654714) | Plex describes the failure for its own secure home links. | Your router: **unknown**. Only worth testing under B |
| **E10** | A secure page hosted on the internet probably can't open a plain connection to the laptop from an iPhone. | Docs: [browser data](https://github.com/mdn/browser-compat-data/blob/main/api/WebSocket.json), [Chrome](https://developer.chrome.com/blog/local-network-access) | Chrome allows this after another prompt, for live connections from version 147. Safari doesn't list this feature, and a [WebKit report](https://bugs.webkit.org/show_bug.cgi?id=171934) describes it blocking even links to the same device. | An inference from documents, not tried. It says nothing about tunnels or about joining the laptop directly. |
| **E11** | A phone reaches its seat only at the exact address it joined: http or https, address and port. | Docs: [browser storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) is kept per origin. Code: [seat key](../../src/client/PhoneApp.tsx#L16). Measured, and also by Astra. | The server restarted on the same saves while people were joined. With https, one phone in the lobby got a new name form, and its own name was taken. In the draw, all four phones saw "Teams are being drawn", with https and also with http on another port. After the introduction began, all four saw "Match in progress" with https. The seats stayed saved. Each time, going back to the original link restored them. The match then waited for **Continue**. | Chromium. A new Wi-Fi address follows from the same rule. **Way back:** stop the server and start it with the first run's mode, `--address`, `--port` and data folder, without `--fresh`. The laptop must really have that address again. |
| **E12** | The code and address are fixed at the start. | Code: [address choice](../../src/server/lan.ts#L4), [link](../../src/server/app.ts#L55), [QR](../../src/server/room.ts#L214) | Nothing notices when the laptop changes networks. One start serves either http or https. | None |
| **E13** | An expired test certificate is used again. | Code: [cert.ts](../../src/server/cert.ts#L14) checks only that the files exist. Measured. | A certificate that ended in February 2025 was served without a message. | Delete the two files to renew it |

### Sleep, reconnecting and battery

| | Claim | Kind and source | Setup and result | Limit and next check |
| --- | --- | --- | --- | --- |
| **E14** | The game can't ask phones to stay awake on today's link. It never asks on any. | Docs: [wake lock](https://w3c.github.io/screen-wake-lock/) is for secure pages, and Safari has it since [16.4](https://github.com/mdn/browser-compat-data/blob/main/api/WakeLock.json). Code: no use of it anywhere. Measured with E1. | On a secure page the request is possible. Phones may still refuse or end it, for example to save power. | A tilt game without touching could let the screen lock mid-game. That is an inference. Checklist 5 |
| **E15** | A hidden page gets no motion. | Docs: [motion](https://w3c.github.io/deviceorientation/#devicemotion) | Events stop while the page isn't visible. | So switching apps mid-game means lost readings |
| **E16** | A silent phone is noticed within about 9 seconds and gets its seat back. | Code: [ping times](../../src/server/app.ts#L49), [return](../../src/client/connection.ts#L71). Measured in Chromium through a proxy that held traffic back. | Three 12-second gaps: noticed after 7.8 s, back within 0.03 s. When connections opened during the gap were lost as well: noticed after 8.4 and 8.9 s, back after 17 s, twice. A 3 or 4-second gap wasn't noticed. | Not real Wi-Fi or sleep. Checklist 4 to 6 |
| **E17** | iPhone Safari may lose fast connections after switching apps. | Reported: [WebKit 308073](https://bugs.webkit.org/show_bug.cgi?id=308073), open, iOS 26.3, on a plain home-network link like ours. Measured with a stand-in. | We imitated the fault in Chromium. The game came back in 0.6 to 1.4 s each of three times, over its slower fallback (typical round trip 1.2 to 1.4 ms instead of 0.3 to 0.4 on one laptop). | Not reproduced in Safari. It matters for fast touch games too. Checklist 4 |
| **E18** | Only a missing player who is needed holds up the match. | Code: [who is waited for](../../src/engine/match.ts#L1350), [betting](../../src/engine/betting.ts#L58). [Browser test](../../e2e/greybox.spec.ts#L155) | Others can drop out and return. A crash restores the match paused, until the host continues. | A live game's pause (Q330 A) isn't built |
| **E19** | Battery use | **Unknown** | Nothing measured. | Test plan, battery |

### Fair scoring

| | Claim | Kind and source | Setup and result | Limit and next check |
| --- | --- | --- | --- | --- |
| **E20** | The phone check says nothing about fairness or speed. | Code, as above. Measured. | Five local steps, no clock. The browser test passed again, and it uses made-up shakes. | Needs a scored prototype |
| **E21** | "Good" connection doesn't mean fast on screen. | Code: [health.ts](../../src/server/health.ts#L8) | It measures a round trip every three seconds, with trial limits. It leaves out the screen's own delay. | Test plan, timing |
| **E22** | Touch and motion are equally fair. | **Unknown** | No scored game has both. | Fairness pilot and mixed test |

## The roadmap's questions

| Question | Answer now | How to settle the rest |
| --- | --- | --- |
| **How to join in the long run, and is https worth it?** | Not yet. It would make motion possible, and asking phones to stay awake, for a domain, renewals and a network change. | Fairness pilot first, then a cold offline trial of route 3 |
| **Several phones at once?** | Unknown (E5) | Checklist 10 |
| **Are touch and motion equally fair?** | Unknown (E22), so no mixing in scored games | Fairness pilot, then the mixed test. Both only cover the people and phones in them. |
| **Battery, sleep and connection?** | Seats come back in the browser tests. Phones can fall asleep. Battery is unknown. | Checklist 4 to 7, battery test |
| **Is extra infrastructure justified?** | Not on this evidence | Look again if either B condition is met |

## Checklist for Steve, now

About 45 minutes, with four different phones, ideally two iPhones and two Androids. Use your own or borrowed test phones, never guests' phones at a party. Both commands use separate saves, so your real match stays safe.

**On the normal link**

```sh
npm run greybox -- --fresh --data-dir .data-motion-http
```

| | Do | Expect |
| --- | --- | --- |
| **1** | Pull the router's internet cable and leave the Wi-Fi on. Turn mobile data off on all four phones. Check that no phone and not the laptop can open an outside website. Then scan with all four. | All join without a warning. Time it from scan to "You're in!" |
| **2** | Press **Check connections** on the TV | "Check passed for 4 phones", or numbers for the weaker phones only. Separately, write down the label and milliseconds beside each name. That is a running value from the last half minute, not the check. |
| **3** | Tap **Try motion** on each | "This browser blocks motion", and tapping works |
| **4** | Start a test-length match. On one phone, switch to another app for a minute and come back. Repeat on each phone. | Same seat. Time it. If buttons don't react, reload, and write that down. |
| **5** | Leave one phone alone until it locks. Unlock it. | Write down how long it took to lock. Same seat. |
| **6** | Turn one phone's Wi-Fi off for 20 seconds, then on. Refresh another phone. | Same seat for both |
| **7** | Close the server with Ctrl+C. Run the same command **without** `--fresh`. Press **Continue**. | Same match, same seats |

**Once more with mobile data on,** as guests would have it: repeat 1 and 4 as separate tries. Write down if a phone leaves the Wi-Fi. Then turn mobile data off again.

**In the test mode.** Stop the server first and stay offline. You'll see security warnings, and on an iPhone a last **Visit Website** button that the guide doesn't mention.

```sh
npm run greybox -- --https --fresh --data-dir .data-motion-https
```

| | Do | Expect |
| --- | --- | --- |
| **8** | One phone at a time: open the page, join, tap **Try motion**. Allow it on three phones and decline on one. | Three say "Motion works". Write down which ones asked, and the time to the first shake that counts. |
| **9** | On the phone that declined: reload and try again. Then restart its browser, open the page, try again and choose **Allow**. | In the iPhone simulator: refused, then asked again. Real phones: unknown. If this phone can't allow motion any more, it counts as a tapping phone in 10. |
| **10** | First write down which phones should work and which should tap. Before each try, reload all four, so that **Try motion** is there again. Then tap it on all four together and shake on a count of three. Three tries. | Two counts for each try, such as "3 with motion, 1 tapping". They should match what each phone did alone. Any difference is a finding. |
| **11** | For a phone without readings, switch off motion sensors in Chrome's site settings, if it has them | "This phone sent no motion" or "declined", and tapping works |

**One row for each phone and try.** A repeat gets its own row, and the failed one stays.

| Step | Phone, system, browser | Link | Warning or prompt | Scan to joined | First reading | Fell back to tapping? | Same seat, after how long? | Try no. and notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | |

**Stop if** your real match opens, a phone can't get its seat back after a reload, the same step fails twice, or a phone gets hot or drops below 20%. Don't write down room codes, links, keys or names.

## Tests that need a prototype

### Fairness pilot: tilt against drag

A small pilot. It can find a problem and hold a game back. It can't prove that a game is fair, and its result covers only the people and phones in it. All limits are proposals. Fix them before the first run.

- **Course and score.** Gates come at fixed times for exactly 20 seconds, with no finish line. **The score is the number of gates passed.** Tilt and drag get the same course, speed and gates.
- **A pair** is the same course once each way, by one person on one phone. More gates by tilt is 1 point for tilt, the same number is half a point, fewer is 0.
- **People.** Four who can and want to do both, 25 pairs each, so 100 points in all. That is about 17 minutes of play each. Someone who only uses touch can't play such pairs and joins the mixed test instead.
- **Order.** Five practice runs each way. Two people start with tilt and two with drag, and everyone alternates. Play 12 pairs, take a break, swap phones two and two, then play 13. So each phone also has 25 pairs.
- **Record** person, phone, input, order, gates passed and missed, lost readings and tired hands (1 to 5). A run that loses its readings doesn't count. Note it and play the pair again.

**First look for a veto.** Any one of these holds the game back, whatever the total:

| Veto | After 100 pairs | After 200 pairs |
| --- | --- | --- |
| **One person** does much better one way | Tilt has fewer than 7.5 or more than 17.5 of their 25 points | Fewer than 15 or more than 35 of 50 |
| **One phone** does much better one way | The same for its 25 points | The same for its 50 |
| **Scores differ** | One input's median number of gates is more than 10% above the other's | The same |
| **Readings get lost** | In more than 5 tilt runs | In more than 10 |

**Then the total.** Totals come in half points, and every one falls in exactly one row.

| Tilt's points | Result | Then |
| --- | --- | --- |
| **45 to 55 of 100** | Balanced in this pilot | Go on to the mixed test |
| **40.5 to 44.5, or 55.5 to 59.5 of 100** | Unclear | Once only, play another 100 pairs with the same people. Count all 200 and check the vetoes again. |
| **40 or less, or 60 or more of 100** | Uneven in this pilot | Hold the game back (Q318 B), change it and start a new pilot |
| **90 to 110 of 200** | Balanced in this pilot | Go on to the mixed test |
| **89.5 or less, or 110.5 or more of 200** | Uneven in this pilot | Hold the game back, as above |

| Example | Result |
| --- | --- |
| 44 wins, 1 tie, 55 losses: 44.5 points | Unclear, so another 100 pairs |
| Two people win all 25 by tilt, two win none: 50 points | **Held back.** Every person breaks the limit, although the total looks even. |
| Points of 13, 12, 14 and 11: 50 points | Balanced, if there is no other veto |
| 89.5 points after 200 pairs | Held back |

Repeated runs by four people aren't 100 different people. Before a motion game becomes party-ready, repeat the pilot with others.

### Mixed test

A separate test, only for a game that was balanced in the pilot. Four people play the same course at the same time, two by tilt and two by drag.

- **Rounds.** 24: each of the six ways to split four people into two and two, four times. So everyone tilts 12 times and drags 12 times. Mix the order.
- **Points.** Compare each tilting player with each dragging player: 1 for more gates, half for the same, 0 for fewer. That is 4 points a round and 96 in all.

| Accepted only if all of these hold | Rounds |
| --- | --- |
| **Total.** Tilt has 43.5 to 52.5 of the 96 points. | The 24 above |
| **Each person.** Their points when tilting and when dragging, 24 possible each, are no more than 7 apart. | The same 24 |
| **Touch only.** One player drags all the time, is never asked for motion, can reach every gate and finishes every round. | 6 more |
| **Touch by choice.** A player whose sensors work picks touch privately before the start and gets it. No other screen shows who or why. | 4 more, one for each player |
| **Lost readings.** Stop one tilting player's readings after 10 seconds. The response below happens every time. | 4 more, one for each player |

If any fails, the two inputs aren't mixed in that game. Everyone can still play it with the same input.

**When readings get lost in a scored game (proposal).** After one second without readings, the game pauses for everyone (as in Q330 A). That attempt is void. It starts again under Q336 D, with the same players and stakes, and by touch for all. The screens say "Touch round" and name nobody. It pays once. As everyone is on touch by then, this can happen only once in a contest. **Strongest objection:** someone who is losing could stop their readings on purpose to get a new start. Look out for that in the test.

### Timing and recovery

- **Input to screen.** Film the thumb, phone and TV together in slow motion (240 frames a second, so about 4 ms steps). 30 inputs for each phone. Report the typical, the slowest 1 in 20 and the worst. No clocks to compare.
- **Connection, reported separately.** Also write down the phone's round trip beside its name on the TV, from the same minute. Don't subtract it from the filmed delay. It belongs to another message at another moment, so it can't show how much of that delay was the network.
- **Future instrumentation.** Number each input. Count sent, accepted, late, refused and repeated ones, using the laptop's clock for all deadlines. Phones already [estimate it](../../src/client/clock.ts#L14). Splitting a delay into its parts needs times recorded for that same input.
- **Must hold.** An old or repeated input changes nothing. Only the right player's phone counts. Private views stay private. The game pauses when a participant drops (Q330 A), keeps the time left and pays once.
- **Reconnecting is not restarting.** Coming back continues the same game. A restart by the host (Q336 D) voids it and plays again with the same stakes.
- **Open: spectators' bets after a restart.** Say Ana bets 6 coins on Blue, and the host restarts the Duel. Does the bet stand, or can she change it now that she has seen some play? [No rule covers this](../greybox-stage-5c/betting.md#temporary-and-left-for-later). It needs its own question before a contest can restart, also after lost readings.

### Battery

One phone, three conditions: waiting in the lobby, a touch game, a motion game. Three runs of 30 minutes each, in mixed order. Start at 80 to 90%, unplugged, at the same fixed brightness and in the same room. Phones show whole percents, so ignore differences below 2 points. The lobby run is possible now, the others need prototypes.

### Load (Q362 C)

Separate from the phones, with ten scripted players:

| Run | Rate | Length |
| --- | --- | --- |
| **Idle** | Connection checks only | 5 minutes, before and after |
| **Steady** | 10 players, 10 inputs a second each | 5 minutes |
| **Burst** | All 10 within 100 ms, every 5 seconds | 50 bursts |
| **Overload** | As steady and burst with 12, 16, 20 and 30 connections. A room holds ten, so the extra ones only watch or send refused inputs. | 2 minutes each, until something fails |

Compare typical, slowest 1 in 20 and worst reply with idle. Count missing and repeated inputs and dropouts. Repeat the burst for all ten groups: 3 to 10 players, with both layouts at seven and nine. Eleven stays in simulation. On one laptop this says nothing about ten phones on real Wi-Fi.

## What A would open for Stage 6

Only if you approve Stage 6 as well. **Inputs first:** tap, hold, drag, timed press and choosing. Each Stage 6 PR names what became playable and what is still simulated.

| Piece | Where the made-up result is now | To keep in mind |
| --- | --- | --- |
| **Game after each round**, for everyone or one per team | [`simulateGame`](../../src/engine/simulatedGames.ts#L25), called in [match.ts](../../src/engine/match.ts#L1221). Who plays: [games.ts](../../src/engine/foundation/games.ts#L69) | Nominations and one prize for each winning team. Automatic picks favour those who played less or waited longer. The longest wait goes first only after two missed games (Q300 D). |
| **Duels, Solo and Star Challenges** | [`carryOnEncounter`](../../src/engine/encounters.ts#L364) | Keep Q366 B odds. Real skills replace Q381 A's temporary ones. |
| **Heists for a star** | [powers.ts](../../src/engine/powers.ts#L260) | [Rules](../greybox-stage-5b/encounters.md) stay |
| **Survival** | [`simulateSurvival`](../../src/engine/boss.ts#L133) | Every team plays. Check its real difficulty. |
| **Casino bets** | [simulatedCasino.ts](../../src/engine/simulatedCasino.ts) | Keep Q365 B. [Reference](../greybox-stage-5a/casino.md) |
| **Finale, awards, sudden death, starter guide** | Missing | Last part of Stage 6 |

A sensible first set is three to five touch games with different skills: a timed press, a memory sequence, spotting a difference, a pair game with talking, and the drag course. The course doubles as the touch half of the fairness pilot. Automated results stay for development. The [study's reuse map](../round-39/MILESTONE-1.md) and [participation study](../round-39/STAGE-5.md) are simulations with their own stage numbers. The ten-round rehearsal and the Q344 disruption checks belong to Stage 7.

## Found along the way

For a later change that you authorise. Nothing here was changed.

| Finding | Why it matters |
| --- | --- |
| **The guide's motion test can lock you out.** Without `--fresh` or its own folder, `--https` opens your last match, and no phone reaches its seat until you go back to the original link (E11). | The checklist above avoids it |
| **The TV shows who declined motion**, by name | Pressure on that person |
| **No second try** after declining or getting no readings | After one wrong tap, a player has to reload, and on an iPhone perhaps restart Safari |
| **An expired test certificate is reused** (E13) | Confusing after a year |
| **The guide leaves out the last iPhone step**, **Visit Website** | People may think it failed |
| **The handoff and roadmap** still say that Stage 5E awaits review | It was merged with [PR #19](https://github.com/skotevski/secret-santa-game/pull/19). Keep both agents' test reports when correcting it. |
