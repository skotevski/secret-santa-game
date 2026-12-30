import { useState, type ReactNode } from 'react';
import { kindNow, KINDS, LEVER_NAMES, START, type LeverId } from '../../shared/board';
import { CONTEST_CHANCE, isEncounterStep, SOLO_RULES, type Contest, type EncounterDecision, type Side, type Stake } from '../../shared/encounters';
import { ITEMS } from '../../shared/items';
import { pawnLetter, type MatchDecision, type MatchPrivateState, type MatchPublicState } from '../../shared/match';
import type { TurnEvent } from '../../shared/turnEvents';
import { LeverCompare } from './board/PhoneBoard';
import type { Playback } from './board/playback';
import { nameOf, TeamMark } from './parts';
import { ForMate, Item } from './PhoneItems';
import { coinsText, eventText, itemName, pawnName, prizeText, sideNames, signless, SIMULATED, stakeEffect, stakeText, winnerOf } from './words';

/** Duels and Solo challenges on both screens: what the room follows on the TV, and what a player decides on the phone. */

type Question = NonNullable<MatchPrivateState['choice']>;
type EncounterQuestion = Extract<Question, { kind: EncounterDecision['kind'] }>;
type Moment = Extract<TurnEvent, { type: 'duel' | 'rival' | 'stake' | 'raise' | 'reply' | 'solo' | 'ready' | 'outcome' | 'left' | 'drain' | 'drained' | 'steps' }>;

const MOMENTS: string[] = ['duel', 'rival', 'stake', 'raise', 'reply', 'solo', 'ready', 'outcome', 'left', 'drain', 'drained', 'steps'] satisfies Moment['type'][];
export const isEncounterEvent = (event: TurnEvent): event is Moment => MOMENTS.includes(event.type);
export const isEncounterQuestion = (choice: Question): choice is EncounterQuestion => isEncounterStep(choice.kind);
const isEncounterDecision = (choice: MatchDecision): choice is Extract<MatchDecision, { kind: EncounterDecision['kind'] }> => isEncounterStep(choice.kind);

/** The TV's line for a decision here, or null for any other. */
export function encounterHeadline(s: MatchPublicState, choice: NonNullable<MatchPublicState['choice']>): string | null {
  const who = nameOf(s, choice.playerId);
  switch (choice.kind) {
    case 'rival':
      return `${who}: which rival?`;
    case 'stake':
      return `${who}: what is the Duel for?`;
    case 'raise':
      return `${who}: raise it, or play for ${coinsText(choice.contest.stake!.amount)}?`;
    case 'reply':
      return `${who}: agree to ${coinsText(choice.contest.raise!.to)}?`;
    case 'solo':
      return `${who}: standard or hard?`;
    case 'places':
      return `${who} won: swap places?`;
    case 'remote':
      return `${who} won: pull a lever?`;
    case 'room':
      return `${who}: make room for the prize?`;
    default:
      return null;
  }
}

// ---------- TV ----------

/** One team with the people who play for it. Coins and stars are as the board has shown them so far. */
function Team({ s, side, play: { scene }, picked }: { s: MatchPublicState; side: Side; play: Playback; picked?: boolean }) {
  const team = s.teams[side.team];
  return (
    <span className={`gb-fighter${picked ? ' picked' : ''}`} style={{ borderColor: team.color }} data-testid={`side-${side.team}`} data-picked={picked}>
      <TeamMark team={team} />
      <b>{team.name}</b>
      <span>{sideNames(s, side)}</span>
      <small>
        ★ {scene.stars[side.team]} · {coinsText(scene.coins[side.team])}
      </small>
    </span>
  );
}

export function Versus({ s, play, contest: { sides } }: { s: MatchPublicState; play: Playback; contest: Contest }) {
  return (
    <div className="gb-versus" data-testid="versus">
      {sides.map((side, i) => (
        <span key={side.team}>
          {i > 0 && <i>against</i>}
          <Team s={s} side={side} play={play} />
        </span>
      ))}
    </div>
  );
}

const Rivals = ({ s, play, rivals, picked }: { s: MatchPublicState; play: Playback; rivals: Side[]; picked?: number }) => (
  <div className="gb-versus" data-testid="rivals">
    {rivals.map((side) => (
      <Team key={side.team} s={s} side={side} play={play} picked={side.team === picked} />
    ))}
  </div>
);

/** What a contest is for, in large letters, and what that means. */
export const For = ({ contest: { stake, prize, hard } }: { contest: Contest }) => (
  <>
    <p className="gb-stakes" data-testid="playing-for">
      <b>{stake ? stakeText(stake) : prizeText(prize!)}</b>
    </p>
    {stake && <p>{stakeEffect(stake)}</p>}
    {hard && <p>Losing costs {coinsText(SOLO_RULES.hardLoss)}.</p>}
  </>
);

/** How much of a spin goes by before it settles on the rival that the match has already drawn. */
const SPIN_UNTIL = 0.65;

/** What just happened in a Duel or a Solo challenge. */
export function EncounterEvent({ s, play, event }: { s: MatchPublicState; play: Playback; event: Moment }) {
  const body = (): ReactNode => {
    switch (event.type) {
      case 'duel':
        return (
          <>
            <Rivals s={s} play={play} rivals={event.rivals} />
            <p>{event.rivals.length > 1 ? 'One of them will play. Then we see what it is for.' : 'They are the only rival who can be challenged now.'}</p>
          </>
        );
      case 'rival': {
        const rival = event.contest.sides[1].team;
        if (event.how !== 'spun') return <Versus s={s} play={play} contest={event.contest} />;
        const settled = play.progress >= SPIN_UNTIL;
        const shown = settled ? rival : event.rivals[Math.floor(play.progress * 18) % event.rivals.length].team;
        return (
          <>
            <Rivals s={s} play={play} rivals={event.rivals} picked={shown} />
            <p>{settled ? `It is ${s.teams[rival].name}!` : 'Each is as likely.'}</p>
          </>
        );
      }
      case 'stake':
        return <p>{stakeEffect(event.contest.stake!)}</p>;
      case 'raise': {
        const { from, team } = event.contest.raise!;
        const other = event.contest.sides.find((x) => x.team !== team)!;
        return (
          <p>
            It is {coinsText(from)} now. {s.teams[other.team].name} can agree or keep it there.
          </p>
        );
      }
      case 'solo': {
        const { prize } = event.contest;
        return (
          <>
            <For contest={event.contest} />
            <p>{event.hard ? `The hard version wins ${prizeText({ ...prize!, amount: 2 * prize!.amount })}. Losing that costs ${coinsText(SOLO_RULES.hardLoss)}.` : 'Losing costs nothing.'}</p>
          </>
        );
      }
      case 'ready':
        return (
          <>
            {event.contest.type === 'duel' && <Versus s={s} play={play} contest={event.contest} />}
            <For contest={event.contest} />
          </>
        );
      case 'outcome': {
        const { contest } = event;
        if (contest.type === 'solo') return <p>{contest.won ? `The prize: ${prizeText(contest.prize!)}` : contest.hard ? `That costs ${coinsText(SOLO_RULES.hardLoss)}.` : 'It costs nothing.'}</p>;
        return (
          <p>
            {sideNames(s, winnerOf(contest))} played for: {stakeText(contest.stake!)}
          </p>
        );
      }
      case 'drain':
        return <p>The loser always keeps at least 1 step.</p>;
      default:
        return null;
    }
  };
  return (
    <section className="gb-card gb-moment duel" data-testid="moment" data-event={event.type}>
      {event.type === 'outcome' && <p className="gb-simulated">{SIMULATED}</p>}
      <h2>{eventText(s, event)}</h2>
      {body()}
    </section>
  );
}

/** What is being decided in a Duel or a Solo challenge, so the room can follow. */
export function EncounterChoice({ s, play }: { s: MatchPublicState; play: Playback }) {
  const { choice } = s;
  if (!choice || !isEncounterDecision(choice)) return null;
  const { contest } = choice;
  const body = (): ReactNode => {
    switch (choice.kind) {
      case 'rival':
        return (
          <>
            <Rivals s={s} play={play} rivals={choice.rivals} />
            <p>Pick one, or spin for one of these.</p>
          </>
        );
      case 'stake':
        return (
          <>
            <Versus s={s} play={play} contest={contest} />
            <p className="gb-stakes">
              {choice.stakes.map((stake) => (
                <b key={stake.kind}>{stakeText(stake)}</b>
              ))}
            </p>
          </>
        );
      case 'raise':
        return (
          <>
            <Versus s={s} play={play} contest={contest} />
            <p className="gb-stakes">
              <b>{coinsText(contest.stake!.amount)}</b>
            </p>
            <p>It can be raised once, to {choice.most} at most, if both sides agree.</p>
          </>
        );
      case 'reply':
        return (
          <>
            <Versus s={s} play={play} contest={contest} />
            <p className="gb-stakes">
              <b>
                {contest.raise!.from} → {coinsText(contest.raise!.to)}
              </b>
            </p>
            <p>If not, it stays at {coinsText(contest.raise!.from)}.</p>
          </>
        );
      case 'solo':
        return (
          <>
            <p className="gb-stakes">
              <b>Standard: {prizeText(contest.prize!)}</b>
              <b>Hard: {prizeText({ ...contest.prize!, amount: 2 * contest.prize!.amount })}</b>
            </p>
            <p>Losing the hard version costs {coinsText(SOLO_RULES.hardLoss)}. Losing the standard one costs nothing.</p>
          </>
        );
      case 'places':
        return (
          <p>
            {pawnName(s, choice.pawns[0])} and {pawnName(s, choice.pawns[1])} would trade places.
          </p>
        );
      case 'remote':
        return <p>Any lever that isn’t locked.</p>;
      case 'room':
        return <p>They can throw one item out for it, or leave it.</p>;
    }
  };
  const TITLES: Record<typeof choice.kind, string> = {
    rival: contest.format === 'team' ? 'Duel! Two against two' : 'Duel! One against one',
    stake: 'What is the Duel for?',
    raise: 'Play for more?',
    reply: 'Agree to the raise?',
    solo: 'Solo challenge: how hard?',
    places: 'Swap places?',
    remote: 'Pull a lever?',
    room: 'No room for the prize',
  };
  return (
    <section className="gb-card gb-moment duel" data-testid="tv-encounter" data-kind={choice.kind}>
      <h2>{TITLES[choice.kind]}</h2>
      {body()}
    </section>
  );
}

// ---------- phone ----------

/** What a team's coins become, and what follows if that is a debt. */
const balance = (coins: number) => (coins < 0 ? `you’d owe ${coinsText(-coins)}` : `you’d have ${signless(coins)}`);

/** Every decision in a Duel or a Solo challenge. Each answer says what it can bring before it is pressed. */
export function EncounterAnswer({ s, me, choice, disabled, onAnswer }: { s: MatchPublicState; me: MatchPrivateState; choice: EncounterQuestion; disabled: boolean; onAnswer: (option: string) => void }) {
  const { coins } = s.teams[me.team!];
  const { contest } = choice;
  const forMate = <ForMate s={s} me={me} choice={choice} />;
  const answer = (option: string, label: ReactNode, detail: ReactNode, testId: string, primary = false) => (
    <button key={option} className={`btn huge${primary ? ' primary' : ''}`} disabled={disabled} onClick={() => onAnswer(option)} data-testid={testId}>
      {label}
      {detail && <small>{detail}</small>}
    </button>
  );
  /** Your own team, against whom, for everything about a Duel after the rival is settled. */
  const against = contest.sides.find((x) => x.team !== me.team);
  const versus = against && (
    <p className="muted" data-testid="against">
      {sideNames(s, contest.sides.find((x) => x.team === me.team)!)} against {sideNames(s, against)} of {s.teams[against.team].name}. They have {coinsText(s.teams[against.team].coins)}.
    </p>
  );

  switch (choice.kind) {
    case 'rival':
      return (
        <div data-testid="rival-choice">
          {forMate}
          <p className="big">Duel! Pick a rival</p>
          <p className="muted">
            {contest.format === 'team' ? 'Two against two, if they have two players.' : 'One against one.'} You have to play. What it is for comes after this.
          </p>
          <div className="gb-buttons">
            {choice.rivals.map((side) => {
              const team = s.teams[side.team];
              return (
                <button key={side.team} className="btn gb-target" disabled={disabled} onClick={() => onAnswer(`pick/${side.team}`)} data-testid={`rival-${side.team}`}>
                  <TeamMark team={team} />
                  <span>
                    <b>{team.name}</b>
                    <small>
                      {sideNames(s, side)} · ★ {team.stars} · {coinsText(team.coins)}
                    </small>
                  </span>
                </button>
              );
            })}
            {answer('spin', 'Spin for one', 'Each of these is as likely.', 'spin-rival')}
          </div>
        </div>
      );
    case 'stake':
      return (
        <div data-testid="stake-choice">
          {forMate}
          <p className="big">What is it for?</p>
          {versus}
          <div className="gb-buttons">{choice.stakes.map((stake) => answer(`stake/${stake.kind}`, stakeText(stake), stakeDetail(stake, coins), `stake-${stake.kind}`))}</div>
        </div>
      );
    case 'raise':
      return <Raise choice={choice} coins={coins} disabled={disabled} onAnswer={onAnswer} head={forMate} versus={versus} />;
    case 'reply': {
      const { from, to, team } = contest.raise!;
      return (
        <div data-testid="reply-choice">
          {forMate}
          <p className="big">Raise it to {coinsText(to)}?</p>
          <p className="muted">
            {s.teams[team].name} asked. Your team has {coinsText(coins)}. The result is made up for now, and as likely either way.
          </p>
          <div className="gb-buttons">
            {answer('accept', `Agree to ${to}`, `Win and you’d have ${coins + to}. Lose and you’d have ${coins - to}.`, 'accept-raise')}
            {answer('keep', `Keep it at ${from}`, `Win and you’d have ${coins + from}. Lose and you’d have ${coins - from}.`, 'refuse-raise')}
          </div>
        </div>
      );
    }
    case 'solo': {
      const prize = contest.prize!;
      return (
        <div data-testid="solo-choice">
          {forMate}
          <p className="big">Solo challenge</p>
          <p className="muted">Your team has {coinsText(coins)}. Results are made up for now.</p>
          <div className="gb-buttons">
            {answer('standard', `Standard: ${prizeText(prize)}`, `Won about ${CONTEST_CHANCE.solo}% of the time. Losing costs nothing.`, 'solo-standard')}
            {answer('hard', `Hard: ${prizeText({ ...prize, amount: 2 * prize.amount })}`, `Won about ${CONTEST_CHANCE.hardSolo}% of the time. Losing costs ${coinsText(SOLO_RULES.hardLoss)}.`, 'solo-hard')}
          </div>
        </div>
      );
    }
    case 'places': {
      const [mine, theirs] = choice.pawns.map((p) => ({ p, space: s.teams[p >> 1].pawns[p & 1].space }));
      const where = (space: string) => (space === START ? 'Start' : `${KINDS[kindNow(s.board!, space)].name} space`);
      return (
        <div data-testid="places-choice">
          {forMate}
          <p className="big">You won. Swap places?</p>
          <p className="muted">
            {pawnName(s, mine.p)} is on a {where(mine.space)}, and {pawnName(s, theirs.p)} is on {theirs.space === START ? '' : 'a '}
            {where(theirs.space)}. Look at the board below to compare.
          </p>
          <div className="gb-buttons">
            {answer('swap', 'Swap them', contest.won ? 'If yours arrives on the star, you can buy it now.' : 'A pawn that arrives on the star can buy it on its next turn.', 'swap-places')}
            {answer('leave', 'Leave them', null, 'keep-places')}
          </div>
        </div>
      );
    }
    case 'remote':
      return <Remote s={s} me={me} choice={choice} disabled={disabled} onAnswer={onAnswer} head={forMate} />;
    case 'room': {
      const { item, to } = choice;
      const bag = me.bags.find((b) => b.pawn === to)!.items;
      return (
        <div data-testid="room-choice">
          {forMate}
          <p className="big">{winnerOf(contest).players.includes(me.playerId) ? 'You' : 'Your team'} won {itemName(item)}</p>
          <p className="muted">
            {ITEMS[item].text} {choice.options.includes('take') ? `Pawn ${pawnLetter(to)} has room for it now.` : `Both bags are full. Throw one item out of pawn ${pawnLetter(to)}’s bag for it, or leave it. What you throw out is gone for good.`}
          </p>
          {choice.options.includes('take') ? (
            <div className="gb-buttons">{answer('take', `Take ${itemName(item)}`, null, 'take-prize', true)}</div>
          ) : (
            <ul className="gb-items">
              {bag.map((x) => (
                <Item key={x.uid} id={x.item}>
                  <button className="btn small" disabled={disabled} onClick={() => onAnswer(`swap/${x.uid}`)} data-testid={`throw-${x.item}`}>
                    Throw out
                  </button>
                </Item>
              ))}
            </ul>
          )}
          <button className="btn wide" disabled={disabled} onClick={() => onAnswer('leave')} data-testid="leave-prize">
            Leave it
          </button>
        </div>
      );
    }
  }
}

function stakeDetail(stake: Stake, coins: number): string {
  if (stake.kind !== 'coins') return stakeEffect(stake);
  const lost = coins - stake.amount;
  const credit = lost < 0 && coins >= 0 ? ' You’d then get one bet on credit.' : '';
  return `Win and ${balance(coins + stake.amount)}. Lose and ${balance(lost)}.${credit}`;
}

function Raise({ choice, coins, disabled, onAnswer, head, versus }: { choice: Extract<EncounterQuestion, { kind: 'raise' }>; coins: number; disabled: boolean; onAnswer: (option: string) => void; head: ReactNode; versus: ReactNode }) {
  const { amount } = choice.contest.stake!;
  const { most } = choice;
  const [to, setTo] = useState(amount + 1);
  const step = (label: string, next: number, testId: string, name: string) => (
    <button className="btn small" aria-label={name} disabled={disabled || next <= amount || next > most || next === to} onClick={() => setTo(next)} data-testid={testId}>
      {label}
    </button>
  );
  return (
    <div data-testid="raise-choice">
      {head}
      <p className="big">Play for more than {amount}?</p>
      {versus}
      <p className="muted">You can ask for one raise, up to {most}. They may agree, or keep it at {amount}. The result is made up for now, and as likely either way.</p>
      <div className="gb-stake" role="group" aria-label="Coins to play for">
        {step('−', to - 1, 'raise-less', 'One less')}
        <output data-testid="raise-to">{to}</output>
        {step('+', to + 1, 'raise-more', 'One more')}
        {step(`Most: ${most}`, most, 'raise-most', `The most, ${most}`)}
      </div>
      <div className="gb-buttons">
        <button className="btn huge" disabled={disabled} onClick={() => onAnswer(`raise/${to}`)} data-testid="ask-raise">
          Ask for {to}
          <small>
            Win and you’d have {coins + to}. Lose and you’d have {coins - to}.
          </small>
        </button>
        <button className="btn huge" disabled={disabled} onClick={() => onAnswer('keep')} data-testid="no-raise">
          Play for {amount}
          <small>
            Win and you’d have {coins + amount}. Lose and you’d have {coins - amount}.
          </small>
        </button>
      </div>
    </div>
  );
}

function Remote({ s, me, choice, disabled, onAnswer, head }: { s: MatchPublicState; me: MatchPrivateState; choice: EncounterQuestion; disabled: boolean; onAnswer: (option: string) => void; head: ReactNode }) {
  const [lever, setLever] = useState<LeverId | null>(null);
  const levers = choice.options.flatMap((o) => (o.startsWith('pull/') ? [o.slice(5) as LeverId] : []));
  return (
    <div data-testid="remote-choice">
      {head}
      <p className="big">{lever ? `Pull the ${LEVER_NAMES[lever].name}?` : 'You won. Pull a lever?'}</p>
      {lever && <LeverCompare s={s} me={me} lever={lever} />}
      <div className="gb-buttons">
        {lever ? (
          <>
            <button className="btn huge primary" disabled={disabled} onClick={() => onAnswer(`pull/${lever}`)} data-testid="pull-prize">
              {LEVER_NAMES[lever].pull}
            </button>
            <button className="btn wide" onClick={() => setLever(null)} data-testid="remote-back">
              Go back
            </button>
          </>
        ) : (
          <>
            {levers.map((l) => (
              <button key={l} className="btn huge" disabled={disabled} onClick={() => setLever(l)} data-testid={`remote-${l}`}>
                The {LEVER_NAMES[l].name}
              </button>
            ))}
            <button className="btn huge" disabled={disabled} onClick={() => onAnswer('leave')} data-testid="leave-levers">
              Leave them alone
            </button>
          </>
        )}
      </div>
    </div>
  );
}
