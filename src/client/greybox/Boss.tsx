import { useEffect, type ReactNode } from 'react';
import { AUCTION_RULES, BOSS_CARDS, type BossCard, type BossDecision, type OpenCard, type Toss } from '../../shared/boss';
import type { MatchDecision, MatchPlayerCommand, MatchPrivateState, MatchPublicState } from '../../shared/match';
import type { TurnEvent } from '../../shared/turnEvents';
import { sfx } from '../audio';
import type { Playback } from './board/playback';
import { joinNames, nameOf, TeamMark } from './parts';
import { ForMate } from './PhoneItems';
import { coinsText, detailText, gainText, itemName, liveText, SIMULATED } from './words';

/** The Boss and its auction: what the room follows on the TV, and what a player does on the phone. */

type Question = NonNullable<MatchPrivateState['choice']>;
type BossQuestion = Extract<Question, { kind: BossDecision['kind'] }>;
type Moment = Extract<TurnEvent, { type: 'boss' | 'bossShown' | 'bossCard' | 'survival' | 'surge' | 'bounty' | 'donation' | 'purge' | 'fizzle' | 'auction' | 'bids' | 'tosses' | 'penalty' | 'slowed' | 'missShop' }>;

const MOMENTS: string[] = ['boss', 'bossShown', 'bossCard', 'survival', 'surge', 'bounty', 'donation', 'purge', 'fizzle', 'auction', 'bids', 'tosses', 'penalty', 'slowed', 'missShop'] satisfies Moment['type'][];
export const isBossEvent = (event: TurnEvent): event is Moment => MOMENTS.includes(event.type);
const isBossStep = (kind: string): kind is BossDecision['kind'] => kind === 'bossCard' || kind === 'bossSwitch';
export const isBossQuestion = (choice: Question): choice is BossQuestion => isBossStep(choice.kind);
const isBossDecision = (choice: MatchDecision): choice is BossDecision => isBossStep(choice.kind);

const awaited = (s: MatchPublicState) => joinNames(s.waitingFor.map((id) => nameOf(s, id)));

/** The hand on the table. A card without a face is still hidden. */
function Hand({ faces, picked }: { faces: (BossCard | null)[]; picked?: number }) {
  return (
    <ol className="gb-hand" data-testid="boss-hand">
      {faces.map((face, i) => (
        <li key={i} className={`gb-boss-card${face ? ' open' : ''}${face === 'gift' ? ' gift' : ''}${i === picked ? ' picked' : ''}`} data-testid={`boss-card-${i}`} data-face={face ?? undefined}>
          <b>{face ? BOSS_CARDS[face].name : i + 1}</b>
          {i === picked && <small>Picked</small>}
        </li>
      ))}
    </ol>
  );
}

const hidden = (cards: number, open?: OpenCard): (BossCard | null)[] => Array.from({ length: cards }, (_, i) => (i === open?.at ? open.card : null));

// ---------- TV ----------

/** A line for each team, with what it did or what it costs. */
export function TeamLines({ s, lines, testId }: { s: MatchPublicState; lines: { team: number; text: ReactNode; good?: boolean }[]; testId: string }) {
  return (
    <ul className="gb-bets" data-testid={testId}>
      {lines.map(({ team, text, good }) => (
        <li key={team} className={good === undefined ? '' : good ? 'won' : 'lost'} data-testid={`${testId}-${team}`}>
          <TeamMark team={s.teams[team]} />
          <span>{s.teams[team].name}</span>
          <b>{text}</b>
        </li>
      ))}
    </ul>
  );
}

/** One row for each toss that has been thrown so far, with a coin for everyone who was still tied. */
function Tosses({ s, tosses, thrown }: { s: MatchPublicState; tosses: Toss[]; thrown: number }) {
  // The last few are enough to follow it, however long it takes.
  const from = Math.max(0, thrown - 4);
  return (
    <ol className="gb-tosses" data-testid="tosses" data-thrown={thrown}>
      {tosses.slice(from, thrown).map(({ tied, tails }, i) => {
        const nothing = tails.length === 0 || tails.length === tied.length;
        return (
          <li key={from + i} data-testid={`toss-${from + i}`}>
            <b>{from + i + 1}</b>
            {tied.map((team) => (
              <span key={team} className={tails.includes(team) ? 'tails' : 'heads'}>
                <TeamMark team={s.teams[team]} /> {tails.includes(team) ? 'Tails' : 'Heads'}
              </span>
            ))}
            {nothing && <small>All the same. Again!</small>}
          </li>
        );
      })}
    </ol>
  );
}

export function BossEvent({ s, play, event }: { s: MatchPublicState; play: Playback; event: Moment }) {
  const body = (): ReactNode => {
    switch (event.type) {
      case 'boss':
        return <Hand faces={hidden(event.cards)} />;
      case 'bossShown':
        return <Hand faces={hidden(event.cards, event.shown)} picked={event.picked} />;
      case 'bossCard':
        return <Hand faces={event.faces} picked={event.picked} />;
      case 'survival':
        return <TeamLines s={s} testId="survival" lines={event.teams.map(({ team, through }) => ({ team, text: through ? 'Through!' : 'Caught', good: through }))} />;
      case 'bounty':
        return (
          <p className="gb-stakes" data-testid="marked">
            {event.marked.map((team) => (
              <b key={team}>
                <TeamMark team={s.teams[team]} /> {s.teams[team].name}
              </b>
            ))}
          </p>
        );
      case 'auction':
        return (
          <p className="gb-stakes">
            <b>Penalty: hidden</b>
          </p>
        );
      case 'bids': {
        const lowest = Math.min(...event.bids);
        return <TeamLines s={s} testId="bid" lines={s.order.map((team) => ({ team, text: `${event.bids[team]}${event.bids[team] === lowest ? ' · lowest' : ''}`, good: event.bids[team] !== lowest }))} />;
      }
      case 'tosses':
        return <Tosses s={s} tosses={event.tosses} thrown={Math.max(1, Math.min(event.tosses.length, Math.ceil(event.tosses.length * (play.progress / 0.75))))} />;
      default:
        return null;
    }
  };
  const detail = detailText(s, event, play.progress);
  return (
    <section className={`gb-card gb-moment boss${event.type === 'bossCard' && event.faces[event.picked] === 'gift' ? ' good' : ''}`} data-testid="moment" data-event={event.type}>
      {event.type === 'survival' && <p className="gb-simulated">{SIMULATED}</p>}
      <h2>{liveText(s, event, play.progress)}</h2>
      {body()}
      {detail && <p>{detail}</p>}
    </section>
  );
}

export function BossChoice({ s }: { s: MatchPublicState }) {
  const { choice } = s;
  if (!choice || !isBossDecision(choice)) return null;
  const who = nameOf(s, choice.playerId);
  return (
    <section className="gb-card gb-moment boss" data-testid="tv-boss" data-kind={choice.kind}>
      {choice.kind === 'bossCard' ? (
        <>
          <h2>{who}, pick a card!</h2>
          <Hand faces={hidden(choice.cards)} />
          <p>Then another one opens, and {who} can change cards.</p>
        </>
      ) : (
        <>
          <h2>Keep card {choice.picked + 1}, or change?</h2>
          <Hand faces={hidden(choice.cards, choice.shown)} picked={choice.picked} />
          <p>
            {BOSS_CARDS[choice.shown.card].name} is out of the game. {choice.shown.card === 'gift' ? 'Only punishments are left!' : BOSS_CARDS[choice.shown.card].text}
          </p>
        </>
      )}
    </section>
  );
}

/** Bids are open. Nothing here depends on whether anybody has bid. */
export function TvAuction({ s, secs }: { s: MatchPublicState; secs: number | null }) {
  const { left } = s.auction!;
  const shown = left !== null ? Math.ceil(left / 1000) : secs === null ? null : Math.min(secs, AUCTION_RULES.windowMs / 1000);
  const last = left === null && shown !== null && shown <= AUCTION_RULES.warnMs / 1000;
  useEffect(() => {
    if (last && shown) sfx.countdownBeep(shown);
  }, [last, shown]);
  return (
    <section className={`gb-card gb-moment boss auction${last ? ' last' : ''}`} data-testid="tv-auction" data-held={left !== null}>
      {shown !== null && (
        <b className={`gb-secs${last ? '' : ' calm'}`} data-testid="bid-secs">
          {shown}
        </b>
      )}
      <h2>{last ? 'Last seconds to bid!' : 'Boss Auction: bid in secret!'}</h2>
      <p className="gb-stakes">
        <b>Penalty: hidden</b>
      </p>
      <p>The lowest bid keeps its coins, and gets the penalty. All the others pay what they bid.</p>
      <p data-testid="bidders">
        {left !== null ? `Time stands still until someone from ${joinNames([...new Set(s.waitingFor.map((id) => s.teams.find((t) => t.members.includes(id))!.name))])} is back.` : 'Every team shares one bid. Without one, it is 0. A tie is tossed for.'}
      </p>
    </section>
  );
}

// ---------- phone ----------

export function BossAnswer({ s, me, choice, disabled, onAnswer }: { s: MatchPublicState; me: MatchPrivateState; choice: BossQuestion; disabled: boolean; onAnswer: (option: string) => void }) {
  if (choice.kind === 'bossCard')
    return (
      <div data-testid="boss-choice">
        <ForMate s={s} me={me} choice={choice} />
        <p className="big">Pick a card</p>
        <div className="gb-hand">
          {hidden(choice.cards).map((_, i) => (
            <button key={i} className="gb-boss-card" disabled={disabled} aria-label={`Card ${i + 1}`} onClick={() => onAnswer(`pick/${i}`)} data-testid={`pick-${i}`}>
              <b>{i + 1}</b>
            </button>
          ))}
        </div>
        <p className="muted">Most of them hurt. Then one of the others opens, and you can keep yours or change.</p>
      </div>
    );
  const { picked, shown, options } = choice;
  return (
    <div data-testid="bossSwitch-choice">
      <ForMate s={s} me={me} choice={choice} />
      <p className="big">Keep card {picked + 1}?</p>
      <p className="muted" data-testid="boss-shown">
        Card {shown.at + 1} was <b>{BOSS_CARDS[shown.card].name}</b>, so it can’t be that one any more. The others are still hidden.
      </p>
      <div className="gb-buttons">
        <button className="btn huge" disabled={disabled} onClick={() => onAnswer('keep')} data-testid="keep-card">
          Keep card {picked + 1}
        </button>
        {options
          .filter((o) => o !== 'keep')
          .map((o) => (
            <button key={o} className="btn huge" disabled={disabled} onClick={() => onAnswer(o)} data-testid={`pick-${o.slice(5)}`}>
              Change to card {Number(o.slice(5)) + 1}
            </button>
          ))}
      </div>
    </div>
  );
}

const LADDER = [1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100, 150, 200];

/**
 * Bids are open. One press sets the team's bid, and any teammate can change it. A bid only counts once the match has
 * accepted it, which is what the line at the top says.
 */
export function PhoneAuction({ s, me, secs, disabled, act }: { s: MatchPublicState; me: MatchPrivateState; secs: number | null; disabled: boolean; act: (command: MatchPlayerCommand) => void }) {
  const { left } = s.auction!;
  const { id, bid, by, most } = me.auction!;
  const now = bid ?? 0;
  const mates = s.teams[me.team!].members.length > 1;
  const shown = secs === null ? null : Math.min(secs, AUCTION_RULES.windowMs / 1000);
  const last = shown !== null && shown <= AUCTION_RULES.warnMs / 1000;
  const set = (amount: number, label: string, testId: string, name?: string) => {
    const on = bid === amount;
    return (
      <button
        key={testId}
        className={`btn${on ? ' on' : ''}`}
        aria-label={name}
        aria-pressed={name ? undefined : on}
        disabled={disabled || on || amount < 0 || amount > most || !me.actions.includes('bid')}
        onClick={() => act({ type: 'bid', auctionId: id, amount })}
        data-testid={testId}
      >
        {label}
      </button>
    );
  };
  return (
    <div data-testid="auction-controls">
      <p className="big">Boss Auction</p>
      {left !== null ? (
        <p className="gb-bet-clock" data-testid="bid-held">
          Waiting for {awaited(s)}. {Math.ceil(left / 1000)} seconds stay.
        </p>
      ) : (
        shown !== null && (
          <p className={`gb-bet-clock${last ? ' last' : ''}`} role={last ? 'alert' : undefined} data-testid="bid-clock">
            {last ? `Closing in ${shown}` : `${shown} seconds left`}
          </p>
        )
      )}
      <p className={bid === null ? 'muted' : 'gb-accepted'} data-testid="my-bid" data-bid={bid ?? ''}>
        {bid === null ? 'No bid yet, which counts as 0.' : `Your team bids ${coinsText(bid)}.${mates && by !== me.playerId ? ` ${nameOf(s, by)} set it.` : ''}`}
      </p>
      <p data-testid="bid-most">
        <b>{most > 0 ? `You can bid up to ${most}.` : 'Your team has no coins, so it can only bid 0.'}</b>
      </p>
      <div className="gb-bids">
        {set(0, '0', 'bid-0')}
        {LADDER.filter((n) => n < most)
          .slice(-7)
          .map((n) => set(n, String(n), `bid-${n}`))}
        {most > 0 && set(most, `All ${most}`, 'bid-all')}
      </div>
      {most > 0 && (
        <div className="gb-bids fine">
          {set(now - 1, '−1', 'bid-less', 'One coin less')}
          {set(now + 1, '+1', 'bid-more', 'One coin more')}
        </div>
      )}
      <p className="muted">The lowest bid keeps its coins, and gets a hidden penalty. All the others pay. {mates ? 'Your team shares this bid.' : ''}</p>
    </div>
  );
}

/** What an event did to this player's own team, for the phone. */
export function ownPart(s: MatchPublicState, me: MatchPrivateState, event: TurnEvent): string | null {
  const own = me.team!;
  switch (event.type) {
    case 'survival':
      return event.teams.find((t) => t.team === own)?.through ? 'Your team got through!' : 'Your team didn’t get through.';
    case 'bids':
      return `Your team bid ${coinsText(event.bids[own])}.`;
    case 'bounty':
      return event.marked.includes(own) ? 'Your team is marked!' : 'Beat a marked team to collect.';
    case 'coins': {
      if (event.changes.length < 3) return null;
      const change = event.changes.find((c) => c.team === own);
      return `Your team: ${change ? gainText(change.coins) : 'no change'}.`;
    }
    case 'bags': {
      const named = event.named.filter((x) => x.pawn >> 1 === own).map((x) => itemName(x.item));
      return event.pawns.flat().some((p) => p >> 1 === own) ? `Look at your items below.${named.length ? ` You got ${joinNames(named)}.` : ''}` : null;
    }
    case 'charge':
      return event.to === own ? `Your team gets ${coinsText(event.coins)}.` : null;
    case 'boosted':
      return event.pawns.some((p) => p >> 1 === own) ? 'Your team is on it!' : null;
    case 'purge':
      return event.pawns.some((p) => p >> 1 === own) ? 'Look at your items below.' : 'Your team lost nothing.';
    default:
      return null;
  }
}
