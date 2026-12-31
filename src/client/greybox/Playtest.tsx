import type { Format } from '../../minigame-kit/contract';
import type { MatchHostCommand, MatchPublicState } from '../../shared/match';
import { BOT_STEPS, teamOfSeat, type MatchPublicPlaytest, type StuckBot } from '../../shared/playtest';
import type { HostInfo, PlayerId } from '../../shared/types';
import { teamDef } from '../../shared/config';
import { TEAM_SHAPES } from '../../shared/match';
import { FORMAT_TEXT, PaidResult } from './Minigame';
import { isOnline, joinNames, nameOf, TeamMark } from './parts';

/** Trying one minigame (`npm run game:play`) or a whole match (`npm run board:play`) with prepared teams. Ordinary matches never show any of this. */

type Run = (command: MatchHostCommand) => Promise<boolean>;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const seatName = (sizes: number[], seat: number) => {
  const team = teamOfSeat(sizes, seat);
  return { team, place: seat - sizes.slice(0, team).reduce((a, b) => a + b, 0) };
};

/** Such as 1–3, 5 and 8–10. */
export function roundsText(rounds: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const round of rounds) {
    const last = runs.at(-1);
    if (last && last[1] === round - 1) last[1] = round;
    else runs.push([round, round]);
  }
  return joinNames(runs.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)));
}

/** What the top of the TV says all the time. It has room for little: the introduction names the game and lists every round. */
export function playtestLabel({ mode, title, draft, board }: MatchPublicPlaytest, round: number): string {
  if (mode !== 'board') return `Trying out: ${title}`;
  if (!title) return 'Board test';
  const next = board!.gameRounds?.find((r) => r >= round);
  return next ? `Board test: ${draft ? 'draft' : 'chosen'} game ${next === round ? 'this round' : `in round ${next}`}` : `Board test: ${title}`;
}

/** What a board test does differently from an ordinary match, and exactly where. */
export function boardText({ title, draft, board }: MatchPublicPlaytest): string {
  const { rounds, gameRounds, gameCount } = board!;
  const length = `An ordinary match of ${count(rounds, 'round')}, from the opening dice to the final standings.`;
  if (!title) return `${length} Rounds that no approved minigame fits have a made-up result, and the screen says so.`;
  const where = gameRounds ? `round${gameRounds.length === 1 ? '' : 's'} ${roundsText(gameRounds)}` : `all ${gameCount} of its rounds for everyone, always with the last one. The TV lists them once the match starts`;
  return `${length} For this test only, ${title}${draft ? ', which is still a draft,' : ''} is played in ${where}. Rounds with one player from each team stay as they would be.`;
}

/** For the host, when a computer player can't go on by itself. A person who takes their time never shows here. */
export function StuckBots({ s, stuck }: { s: MatchPublicState; stuck: StuckBot[] }) {
  if (!stuck.length) return null;
  return (
    <div className="error gb-error" data-testid="bot-stuck">
      {stuck.map(({ playerId, step }) => `${nameOf(s, playerId)} is stuck on ${BOT_STEPS[step]}.`).join(' ')} Stop the program in the terminal with Ctrl+C, start it again with the same command and press Continue here. Nothing is lost.
    </div>
  );
}

/** Who takes part in a round of this format, in numbers. */
function rosterText({ mode, players, bots, sizes, format }: MatchPublicPlaytest): string {
  const seats = `${count(players, 'seat')}: ${count(players - bots, 'person', 'people')}${bots ? ` and ${count(bots, 'computer player')}` : ''}.`;
  if (mode === 'board') return seats;
  const active = format === 'onePerTeam' ? sizes.length : players;
  return `${seats} ${active === players ? 'Everyone plays every round.' : `${active} play in each round, and ${players - active} watch.`}`;
}

/** Whether every person is sure to play in this format, said as it is. */
function turnsText({ sizes, seats, format, computers }: MatchPublicPlaytest): string | null {
  if (format !== 'onePerTeam') return null;
  const people = sizes.map((_, team) => seats.filter((id, i) => id && !computers.includes(id) && teamOfSeat(sizes, i + 1) === team).length);
  return people.some((n) => n > 1) ? 'Only one per team plays. People go before computer players, and two people in one team take turns from round to round.' : 'Only one per team plays. In a team with a person, that is always the person.';
}

function Formats({ playtest, disabled, run }: { playtest: MatchPublicPlaytest; disabled: boolean; run: Run }) {
  return (
    <fieldset className="gb-formats">
      <legend>How to play it</legend>
      {playtest.formats.map((format: Format) => (
        <label key={format} className="gb-option">
          <input type="radio" name="format" checked={playtest.format === format} disabled={disabled} onChange={() => run({ type: 'playtestFormat', format })} data-testid={`format-${format}`} />
          <b>{FORMAT_TEXT[format]}</b>
        </label>
      ))}
    </fieldset>
  );
}

export function PlaytestLobby({ s, host, disabled, run }: { s: MatchPublicState; host: HostInfo; disabled: boolean; run: Run }) {
  const playtest = s.playtest!;
  const { sizes, seats, players, bots } = playtest;
  const free = players - bots - s.players.length;
  const away = s.players.filter((p) => !p.connected).map((p) => p.name);
  return (
    <main className="gb-lobby" data-testid="playtest">
      <section className="gb-card gb-join">
        <h2>Scan to join</h2>
        <img src={host.qrDataUrl} alt="QR code for phones to join" />
        <p>or open this on a phone in the same Wi-Fi:</p>
        <p className="gb-url" data-testid="join-url">
          {host.joinUrl}
        </p>
      </section>
      <section className="gb-card">
        <h2>Seats</h2>
        <div className="gb-seats">
          {sizes.map((_, team) => (
            <div key={team} className="gb-card" style={{ borderColor: teamDef(team).color }}>
              <h3>
                <TeamMark team={{ color: teamDef(team).color, shape: TEAM_SHAPES[team] }} /> {teamDef(team).name}
              </h3>
              {seats.map((id, i) =>
                teamOfSeat(sizes, i + 1) !== team ? null : (
                  <p key={i} data-testid={`seat-${i + 1}`}>
                    {id ? (
                      <>
                        <span className={`dot ${isOnline(s, id) ? 'on' : 'off'}`} /> <b className="gb-name">{nameOf(s, id)}</b>{' '}
                        <button className="btn small" disabled={disabled} onClick={() => run({ type: 'removePlayer', playerId: id })} aria-label={`Remove ${nameOf(s, id)}`}>
                          ✕
                        </button>
                      </>
                    ) : (
                      <span className="muted">{free > 0 ? 'Free' : 'Computer player'}</span>
                    )}
                  </p>
                ),
              )}
            </div>
          ))}
        </div>
      </section>
      <section className="gb-card gb-settings">
        <h2>{playtest.mode === 'board' ? 'Board test' : playtest.title}</h2>
        <p data-testid="roster">{rosterText(playtest)}</p>
        {playtest.mode !== 'board' && <Formats playtest={playtest} disabled={disabled} run={run} />}
        {turnsText(playtest) && <p data-testid="turns">{turnsText(playtest)}</p>}
        {playtest.mode === 'board' && <p data-testid="board-text">{boardText(playtest)}</p>}
        <p className="muted">{playtest.mode === 'board' ? 'Seats are chosen on the phones, so there is no team wheel. Everything after that is as in any match: get ready, roll for turn order, and play.' : playtest.mode === 'direct' ? 'No board. After each round you can play again.' : 'A short test match. The game comes at the end of round 1, and then the board goes on. Every other round has a made-up result.'}</p>
      </section>
      <footer className="gb-bar-bottom">
        <p>{free > 0 ? `Waiting for ${count(free, 'more person', 'more people')}. Computer players take the other seats.` : away.length ? `${joinNames(away)} ${away.length > 1 ? 'are' : 'is'} disconnected.` : 'Everyone is here.'}</p>
        <button className="btn primary" disabled={disabled || free > 0 || away.length > 0} onClick={() => run({ type: 'startPlaytest' })} data-testid="start-playtest">
          Start
        </button>
      </footer>
    </main>
  );
}

/** After a round of a game on its own. */
export function PlaytestResult({ s, disabled, run }: { s: MatchPublicState; disabled: boolean; run: Run }) {
  const playtest = s.playtest!;
  return (
    <main className="gb-mg" data-testid="playtest-result">
      <section className="gb-card gb-mg-stage">
        <div className="gb-mg-paid" data-testid="game-result">
          <PaidResult s={s} />
        </div>
      </section>
      <footer className="gb-bar-bottom">
        {playtest.formats.length > 1 && <Formats playtest={playtest} disabled={disabled} run={run} />}
        <p>{turnsText(playtest) ?? 'Play again with the same seats. Phones have the button too.'}</p>
        <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'finishRound', round: s.game!.round })} data-testid="play-again">
          Play again
        </button>
      </footer>
    </main>
  );
}

/** On the phone: which seat. Seats that are taken say by whom. */
export function SeatPicker({ s, seat, mine, disabled, onPick }: { s: MatchPublicState; seat: number | null; mine?: PlayerId; disabled: boolean; onPick: (seat: number) => void }) {
  const { sizes, seats } = s.playtest!;
  return (
    <fieldset className="gb-seat-picker">
      <legend>Choose a seat</legend>
      {seats.map((id, i) => {
        const { team, place } = seatName(sizes, i + 1);
        const taken = id !== null && id !== mine;
        return (
          <button key={i} type="button" className={`btn${seat === i + 1 ? ' primary' : ''}`} aria-pressed={seat === i + 1} disabled={disabled || taken} onClick={() => onPick(i + 1)} data-testid={`pick-seat-${i + 1}`}>
            <TeamMark team={{ color: teamDef(team).color, shape: TEAM_SHAPES[team] }} />
            <span>
              {teamDef(team).name} {place}
              <small>{taken ? nameOf(s, id) : seat === i + 1 ? '✓ Yours' : 'Free'}</small>
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
