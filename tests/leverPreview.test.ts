import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Decision } from '../src/client/greybox/board/PhoneBoard';
import { MatchEngine } from '../src/engine/match';
import { afterPull, exitsFrom, LEVERS, leverPreview, onPlatform, PLATFORM, SPACES, STAR_SITES, type BoardState, type LeverId, type SpaceId } from '../src/shared/board';
import { towardsStar } from '../scripts/steer';
import { closeBetting } from './table';

const LEVER_IDS = Object.keys(LEVERS) as LeverId[];
const BOARDS: BoardState[] = [0, 1, 2, 3].flatMap((quarter) => [false, true].map((bridgeReversed) => ({ quarter, bridgeReversed, locked: [], effects: [] })));

/** Walks the arrows outwards one step at a time, without the tables the game uses. */
function count(board: BoardState, from: SpaceId, to: SpaceId): number {
  let reached = new Set([from]);
  for (let steps = 0; steps < 200; steps++) {
    if (reached.has(to)) return steps;
    reached = new Set([...reached].flatMap((s) => [...exitsFrom(board, s)]));
  }
  return Infinity;
}

const freeze = <T>(x: T): T => {
  if (x && typeof x === 'object') Object.values(Object.freeze(x)).forEach(freeze);
  return x;
};

describe('the lever comparison', () => {
  it.each(LEVER_IDS)('counts real steps before and after for every orientation and bridge direction (%s)', (lever) => {
    let changed = 0;
    for (const board of BOARDS.map(freeze))
      for (const star of [...STAR_SITES.filter(onPlatform), 'p60', 't0', 't7'])
        for (const pawn of [LEVERS[lever], 'start', 'H', 'b', ...PLATFORM]) {
          const { pawns } = leverPreview(board, lever, star, [pawn, 'start']);
          const pulled = afterPull(board, lever);
          expect(pawns).toEqual([
            { now: count(board, pawn, star), pulled: count(pulled, pawn, star) },
            { now: count(board, 'start', star), pulled: count(pulled, 'start', star) },
          ]);
          if (pawns[0].now !== pawns[0].pulled) changed++;
        }
    expect(changed).toBeGreaterThan(20);
  });

  it('says where each way through really goes, before and after', () => {
    /** Follows the arrows from a space until the pawn is off the platform. */
    const leaves = (board: BoardState, from: SpaceId): string => {
      let at = from;
      do [at] = exitsFrom(board, at);
      while (onPlatform(at));
      return { G: 'Out north', E: 'Out south' }[at] ?? at;
    };
    for (const board of BOARDS) {
      const pulled = afterPull(board, 'platform');
      expect(leverPreview(board, 'platform', 'p60', []).ways).toEqual([
        { name: 'In from west', now: leaves(board, 'a'), pulled: leaves(pulled, 'a') },
        { name: 'In from east', now: leaves(board, 't6'), pulled: leaves(pulled, 't6') },
      ]);
      const runs = (b: BoardState) => (exitsFrom(b, 'H').includes('p77') ? 'Runs down' : 'Runs up');
      expect(leverPreview(board, 'bridge', 'p60', []).ways).toEqual([{ name: 'West bridge', now: runs(board), pulled: runs(afterPull(board, 'bridge')) }]);
    }
  });

  it('counts a pawn or star that rides the platform from where it would end up', () => {
    const board = BOARDS[0];
    // A pawn on the west rim leaves south now. Turned, it stands at the north exit and steps straight out to G.
    expect(leverPreview(board, 'platform', 'G', ['p49']).pawns).toEqual([{ now: count(board, 'p49', 'G'), pulled: 1 }]);
    // Riding with the star changes nothing for a pawn that is already on it.
    for (const lever of LEVER_IDS) expect(leverPreview(board, lever, 'bendW', ['bendW']).pawns).toEqual([{ now: 0, pulled: 0 }]);
  });
});

describe('the comparison on the deciding phone', () => {
  let ids = 0;
  /** Plays until a team of `size` stands at `lever`, going by the most direct road. */
  function atLever(players: number, trio: boolean, size: number, lever: LeverId): MatchEngine {
    for (let seed = 1; seed < 40; seed++) {
      const m = new MatchEngine({ roomCode: 'TEST', seed });
      const host = (command: object) => expect(m.hostCommand({ commandId: `h${++ids}`, command }, m.clock)).toEqual({ ok: true });
      const phone = (id: string, command: object) => expect(m.playerCommand(id, { commandId: `c${++ids}`, command }, m.clock)).toEqual({ ok: true });
      m.setHostConnected(true, 1);
      for (let i = 1; i <= players; i++) m.addPlayer(`P${i}`, 1, `t${i}`);
      host({ type: 'setMatch', settings: { trio, length: 'custom', customRounds: 12 } });
      const { drawId } = m.publicState();
      host({ type: 'startDraw', drawId });
      for (let spin = 1; spin <= players; spin++) host({ type: 'spin', drawId, spin });
      host({ type: 'startIntro', drawId });
      host({ type: 'startOpening' });
      while (m.publicState().phase !== 'finished') {
        const s = m.publicState();
        const { choice, turn, phase } = s;
        if (turn?.readyAt) m.tick(turn.readyAt);
        else if (phase === 'betting') closeBetting(m);
        else if (phase === 'opening') phone(s.waitingFor[0], { type: 'openingRoll', die: m.privateState(s.waitingFor[0])!.openingDie });
        else if (phase === 'order') host({ type: 'startRounds' });
        else if (phase === 'scheduledGame') host({ type: 'finishRound', round: s.round });
        else if (choice) {
          if (choice.kind === 'lever' && choice.lever === lever && s.teams[turn!.team].size === size) return m;
          const option = towardsStar({ ...s, star: { ...s.star!, site: LEVERS[lever] } });
          phone(choice.playerId, { type: 'answer', choiceId: m.privateState(choice.playerId)!.choice!.id, option });
        } else phone(turn!.activePlayerId, { type: phase === 'awaitRoll' ? 'roll' : 'endTurn', turnId: turn!.turnId, extra: turn!.again });
      }
    }
    throw new Error(`no team of ${size} reached the ${lever} lever`);
  }
  const cells = (html: string, row: string) => [...html.match(new RegExp(`data-testid="${row}".*?</tr>`))![0].matchAll(/<td>(.*?)<\/td>/g)].map((x) => x[1]);
  const said = (n: number) => (n === 0 ? 'On the star' : `${n} ${n === 1 ? 'step' : 'steps'}`);

  it.each(
    [
      { players: 3, trio: false, size: 1, name: 'solo' },
      { players: 4, trio: false, size: 2, name: 'pair' },
      { players: 7, trio: true, size: 3, name: 'trio' },
    ].flatMap((r) => LEVER_IDS.map((lever) => ({ ...r, lever }))),
  )('shows both pawns of a $name at the $lever lever, and looking changes nothing', ({ players, trio, size, lever }) => {
    const m = atLever(players, trio, size, lever);
    const before = m.checkpoint();
    const s = freeze(m.publicState());
    const me = freeze(m.privateState(s.choice!.playerId)!);
    const draw = () => renderToStaticMarkup(createElement(Decision, { s, me, choice: me.choice!, disabled: false, onAnswer: () => {} }));
    const html = draw();
    expect(draw()).toBe(html);
    // The match, its dice and the lever are untouched, and the question is still open.
    expect(m.checkpoint()).toEqual(before);
    expect(m.publicState().board!.locked).not.toContain(lever);
    expect(m.privateState(me.playerId)!.actions).toEqual(['answer']);

    s.teams[me.team!].pawns.forEach(({ space }, i) => {
      const { site } = s.star!;
      expect(cells(html, `far-${'AB'[i]}`)).toEqual([said(count(s.board!, space, site)), said(count(afterPull(s.board!, lever), space, site))]);
    });
    const left = s.turn!.stepsLeft;
    expect(html).toContain(left ? `with ${left} step` : 'with no steps left');
    // Neither answer looks like the better one.
    const looks = ['leave', 'pull'].map((id) => html.match(new RegExp(`<button class="([^"]*)" data-testid="${id}"`))![1]);
    expect(looks[0]).toBe(looks[1]);
    expect(html).not.toMatch(/best|better|closer|recommend|should/i);
    if (!s.star!.next) expect(html).not.toContain('next-star');
    // Pulling it for real gives exactly the distances that were shown.
    m.playerCommand(me.playerId, { commandId: 'pull', command: { type: 'answer', choiceId: me.choice!.id, option: 'pull' } }, m.clock);
    expect(m.publicState().board).toMatchObject({ quarter: afterPull(s.board!, lever).quarter, bridgeReversed: afterPull(s.board!, lever).bridgeReversed });
  });
});

it('every space leads to every other, so a distance always exists', () => {
  for (const board of BOARDS) for (const star of STAR_SITES) expect(Math.max(...leverPreview(board, 'platform', star, SPACES).pawns.map((p) => p.now))).toBeLessThan(84);
});
