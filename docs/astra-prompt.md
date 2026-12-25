# Milestone 2 · Stage 1 only · Match foundation

> **Archived assignment.** Stage 1 was implemented separately. Start with [the current handoff](handoff.md) before using these acceptance checks.

I’m Steve. Milestone 1 is complete through Q366. I approved the seven-stage greybox plan. Implement and verify Stage 1 now, then stop for review before Stage 2.

## Workspace and reading order

Work from the repository root on a feature branch based on updated `main`. Verify the branch and working tree. Preserve unrelated changes.

1. Read `docs/handoff.md` first. The root `HANDOFF.md` describes the older game.
2. Read `docs/roadmap.md`, especially Milestone 2, Approved greybox stages and First assignment for the next agent.
3. Use `docs/round-39/MILESTONE-1.md` for the reuse map, `docs/round-39/STAGE-7.md` for evidence, and the current handoff for decisions made after the study. Consult `GLOSSARY.md` and `docs/board-design.md` as needed.

## Implement the foundation

- Trace the existing room, engine, saved state and tests. Start with `src/server/room.ts`, `src/engine/game.ts` and `tests/persistence.test.ts`. Explain the reuse plan briefly and proceed with the work.
- Adapt tested deterministic rules from Round 39 into the game. Keep bot policies, experimental settings and browser study dependencies outside the runtime.
- Demonstrate one server-managed team turn with the correct controller, alternating pawns, shared wallet and a real pending choice. Validate the phase and acting player. Keep private state out of unauthorised views.
- Preserve committed outcomes, separate random sequences and pending decisions across save and restart. Recover paused, resume the same choice and apply its consequences exactly once.

## Prove it works

Test a valid turn, a wrong controller, a stale or repeated action and restart during a pending choice. Compare resumed and uninterrupted play. Show that a retry cannot spend or award coins twice or advance the turn twice. Include solo, pair and trio controller checks.

Run relevant existing and new tests, type checking and the build. Run `node --test docs/round-39/stage*.test.cjs` as a historical regression check. Record commands, results and any limitations. Distinguish existing failures from regressions.

## Boundaries and handoff

Production changes for Stage 1 are authorised. Leave lobby work, board presentation, full encounters, minigames and the four-phone rehearsal for their scheduled stages. Preserve previous studies, Lantern Bay, Tap Frenzy and Number Guess. Keep balance settings unchanged. Release scope remains 3–10 players. Both eleven-player layouts are simulation cases.

Respect Q365 B on casino earnings and Q366 B on spectator rates fixed at opening. Their full features belong to later stages. If evidence exposes a genuine product conflict, ask Q367 with lettered options, tradeoffs and your recommendation. Proceed independently on routine engineering decisions.

Update the project handoff and roadmap with the actual outcome. Give me a concise plain-English walkthrough, what was tested, remaining risks and your recommendation for Stage 2. Stop for review.
