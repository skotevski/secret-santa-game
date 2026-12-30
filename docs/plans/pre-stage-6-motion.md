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
