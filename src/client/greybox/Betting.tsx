import { useEffect, type ReactNode } from 'react';
import { BET_RULES, betWon, type Bet, type MatchPublicBetting, type Outcome } from '../../shared/betting';
import type { Contest } from '../../shared/encounters';
import type { MatchPlayerCommand, MatchPrivateState, MatchPublicState } from '../../shared/match';
import type { TurnEvent } from '../../shared/turnEvents';
import { sfx } from '../audio';
import { For, Versus } from './Encounters';
import type { Playback } from './board/playback';
import { isOnline, joinNames, nameOf, TeamMark } from './parts';
import { betText, coinsText, contestText, eventText, gainText, outcomeText, prizeText, rateText, signless, skillText, stakeText } from './words';

/** Betting on contests between other teams: what the room follows on the TV, and what a spectator does on the phone. */

type Reveal = Extract<TurnEvent, { type: 'bets' | 'betsSettled' }>;
export const isBetEvent = (event: TurnEvent): event is Reveal => event.type === 'bets' || event.type === 'betsSettled';

const OUTCOMES: Outcome[] = [0, 1];

/** The players in the contest whose phones are away. Time to bet waits for them, unless the host goes on. */
const away = (s: MatchPublicState, { contest }: MatchPublicBetting) => contest.sides.flatMap((x) => x.players).filter((id) => !isOnline(s, id));

/** Where the rates come from, in one line. */
const rateSource = ({ quote, contest }: MatchPublicBetting) =>
  `${skillText(contest)}. ${quote.moved ? 'Earlier results in this match moved these rates.' : 'These rates only go by how hard it is.'}`;

// ---------- TV ----------

/** Both outcomes with what they pay. Set when betting opens, and never changed after that. */
function Rates({ s, betting: { quote, contest } }: { s: MatchPublicState; betting: MatchPublicBetting }) {
  return (
    <div className="gb-rates" data-testid="rates">
      {OUTCOMES.map((o) => (
        <span key={o} data-testid={`rate-${o}`}>
          {outcomeText(s, contest, o)}
          <b>pays {rateText(quote.rates[o])}</b>
        </span>
      ))}
    </div>
  );
}

/** Bets are open. Nothing here depends on whether anybody has bet yet. */
export function TvBetting({ s, play, secs }: { s: MatchPublicState; play: Playback; secs: number | null }) {
  const betting = s.betting!;
  const { contest, bettors, left } = betting;
  const shown = left !== null ? Math.ceil(left / 1000) : secs === null ? null : Math.min(secs, BET_RULES.windowMs / 1000);
  const last = left === null && shown !== null && shown <= BET_RULES.warnMs / 1000;
  useEffect(() => {
    if (last && shown) sfx.countdownBeep(shown);
  }, [last, shown]);
  return (
    <section className={`gb-card gb-moment duel betting${last ? ' last' : ''}`} data-testid="tv-betting" data-held={left !== null}>
      {shown !== null && (
        <b className={`gb-secs${last ? '' : ' calm'}`} data-testid="bet-secs">
          {shown}
        </b>
      )}
      <h2>{last ? 'Last seconds to bet!' : 'Place your bets!'}</h2>
      {contest.sides.length > 1 ? <Versus s={s} play={play} contest={contest} /> : <p className="gb-betting-on">{contestText(s, contest)}</p>}
      <For contest={contest} />
      <Rates s={s} betting={betting} />
      <p data-testid="bettors">
        {left !== null ? `Time stands still until ${joinNames(away(s, betting).map((id) => nameOf(s, id)))} is back.` : <>{joinNames(bettors.map((id) => nameOf(s, id)))} can bet, and don’t have to.</>}
      </p>
      <p className="gb-small">{rateSource(betting)}</p>
    </section>
  );
}

/** One line for each bet. Before the result what it could bring, and after it what it did. */
function BetList({ s, contest, bets, settled, mine }: { s: MatchPublicState; contest: Contest; bets: Bet[]; settled: boolean; mine?: string }) {
  return (
    <ul className="gb-bets" data-testid="bets">
      {bets.map((bet) => {
        const won = settled && betWon(bet, contest);
        const gain = won ? bet.gross - bet.amount : -bet.amount;
        return (
          <li key={bet.playerId} className={settled ? (won ? 'won' : 'lost') : ''} data-testid={`bet-${bet.playerId}`} data-mine={bet.playerId === mine}>
            <TeamMark team={s.teams[bet.team]} />
            <span>
              <b>{nameOf(s, bet.playerId)}</b> {settled ? `${coinsText(bet.amount)} on ` : `bets ${coinsText(bet.amount)} on `}
              {outcomeText(s, contest, bet.outcome)}
            </span>
            <b>{settled ? gainText(gain) : `for ${bet.gross}`}</b>
          </li>
        );
      })}
    </ul>
  );
}

/** Every bet at once, and later what each team made of it. */
export function BetEvent({ s, event }: { s: MatchPublicState; event: Reveal }) {
  const settled = event.type === 'betsSettled';
  return (
    <section className="gb-card gb-moment duel betting" data-testid="moment" data-event={event.type}>
      <h2>{eventText(s, event)}</h2>
      <BetList s={s} contest={event.contest} bets={event.bets} settled={settled} />
      {settled && (
        <p className="gb-stakes" data-testid="bet-totals">
          {event.changes.map(({ team, coins }) => (
            <b key={team}>
              {s.teams[team].name} {gainText(coins)}
            </b>
          ))}
        </p>
      )}
    </section>
  );
}

// ---------- phone ----------

/** What it is about and what each outcome pays, for everyone. */
function About({ s, betting }: { s: MatchPublicState; betting: MatchPublicBetting }) {
  const { contest } = betting;
  return (
    <p className="muted" data-testid="bet-about">
      {contestText(s, contest)}, for {contest.stake ? stakeText(contest.stake).toLowerCase() : prizeText(contest.prize!)}. {rateSource(betting)}
    </p>
  );
}

function Clock({ s, betting, secs }: { s: MatchPublicState; betting: MatchPublicBetting; secs: number | null }) {
  if (betting.left !== null)
    return (
      <p className="gb-bet-clock" data-testid="bet-held">
        Waiting for {joinNames(away(s, betting).map((id) => nameOf(s, id)))}. {Math.ceil(betting.left / 1000)} seconds stay.
      </p>
    );
  if (secs === null) return null;
  const shown = Math.min(secs, BET_RULES.windowMs / 1000);
  const last = shown <= BET_RULES.warnMs / 1000;
  return (
    <p className={`gb-bet-clock${last ? ' last' : ''}`} role={last ? 'alert' : undefined} data-testid="bet-clock">
      {last ? `Closing in ${shown}` : `${shown} seconds left`}
    </p>
  );
}

/**
 * Bets are open. One press places a bet, and another press changes it. A bet only counts once the match has accepted
 * it, which is what the line at the top says.
 */
export function PhoneBetting({ s, me, secs, disabled, act }: { s: MatchPublicState; me: MatchPrivateState; secs: number | null; disabled: boolean; act: (command: MatchPlayerCommand) => void }) {
  const betting = s.betting!;
  const { contest, quote, bettors } = betting;
  const { bet } = me;
  if (!bet) {
    const plays = contest.sides.some((x) => x.players.includes(me.playerId));
    return (
      <div data-testid="bet-info">
        <p className="big">{plays ? 'You’re in this one!' : 'Your team is in this one'}</p>
        <Clock s={s} betting={betting} secs={secs} />
        <p>{joinNames(bettors.map((id) => nameOf(s, id)))} can bet on it. Your team can’t.</p>
        <p className="muted">
          {OUTCOMES.map((o) => `${outcomeText(s, contest, o)}: ${rateText(quote.rates[o])}`).join('. ')}.
        </p>
        <About s={s} betting={betting} />
      </div>
    );
  }
  const { mine, free, reserved, options } = bet;
  const mates = s.teams[me.team!].members.length > 1;
  return (
    <div data-testid="bet-controls">
      <p className="big">{mine ? 'Your bet is in' : 'Who wins? Place a bet'}</p>
      <Clock s={s} betting={betting} secs={secs} />
      {mine ? (
        <p className="gb-accepted" data-testid="bet-accepted">
          {betText(s, contest, mine)}: {mine.gross} back, a profit of {mine.gross - mine.amount}.
        </p>
      ) : (
        <p className="muted">You don’t have to. Press again to change it.</p>
      )}
      <p data-testid="bet-funds" data-free={free} data-reserved={reserved}>
        <b>{coinsText(Math.max(0, free))} free</b>
        {reserved > 0 && `, ${reserved} reserved${mates ? ' by your team' : ''}`}
      </p>
      {options.length === 0 ? (
        <p data-testid="bet-broke">{reserved > 0 ? 'Your team has reserved all of its coins.' : 'Your team has no coins to bet with.'}</p>
      ) : (
        <div className="gb-bet-grid">
          {OUTCOMES.map((o) => (
            <div key={o} role="group" aria-label={outcomeText(s, contest, o)}>
              <p>
                <b>{outcomeText(s, contest, o)}</b> {rateText(quote.rates[o])}
              </p>
              {options.map(({ amount, returns }) => {
                const on = mine?.outcome === o && mine.amount === amount;
                return (
                  <button
                    key={amount}
                    className={`btn${on ? ' on' : ''}`}
                    aria-pressed={on}
                    disabled={disabled || on || !me.actions.includes('bet')}
                    onClick={() => act({ type: 'bet', bettingId: bet.id, outcome: o, amount })}
                    data-testid={`bet-${o}-${amount}`}
                  >
                    Bet {amount}
                    <small>
                      {returns[o]} back ({gainText(returns[o] - amount)})
                    </small>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {mine && (
        <button className="btn wide" disabled={disabled || !me.actions.includes('cancelBet')} onClick={() => act({ type: 'cancelBet', bettingId: bet.id })} data-testid="cancel-bet">
          Take my bet back
        </button>
      )}
      <About s={s} betting={betting} />
    </div>
  );
}

/** The same moment as on the TV, starting with what it means for this player. */
export function PhoneBetEvent({ s, me, event }: { s: MatchPublicState; me: MatchPrivateState; event: Reveal }) {
  const { contest, bets } = event;
  const own = bets.find((b) => b.playerId === me.playerId);
  const settled = event.type === 'betsSettled';
  const team = settled ? event.changes.find((c) => c.team === me.team) : undefined;
  const head = (): ReactNode => {
    if (!settled) return own ? 'Bets are closed. Yours is in!' : 'Bets are closed';
    if (!own) return eventText(s, event);
    return betWon(own, contest) ? `You won ${coinsText(own.gross - own.amount)}!` : `You lost ${coinsText(own.amount)}`;
  };
  return (
    <div data-testid="bet-event" data-event={event.type}>
      <p className="big" data-testid="bet-result">
        {head()}
      </p>
      {settled && own && betWon(own, contest) && (
        <p>
          {own.gross} back, with your {own.amount} in it.
        </p>
      )}
      <BetList s={s} contest={contest} bets={bets} settled={settled} mine={me.playerId} />
      {team && <p data-testid="bet-team">Your team: {signless(team.coins)} from bets.</p>}
    </div>
  );
}
