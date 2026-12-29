import { useState, type ReactNode } from 'react';
import { STOPS } from '../../shared/board';
import { CASINO_GAMES, CASINO_RULES, CREDIT_RISKS, netReturns, stakeLadder } from '../../shared/casino';
import { ITEM } from '../../shared/items';
import { pawnLetter, type CasinoDecision, type MatchDecision, type MatchPrivateState, type MatchPublicState, type MatchPublicTeam } from '../../shared/match';
import type { TurnEvent } from '../../shared/turnEvents';
import type { Playback } from './board/playback';
import { nameOf } from './parts';
import { ForMate } from './PhoneItems';
import { coinsText, doorText, eventText, signless, SIMULATED, starsText } from './words';

/** The casino on both screens: what the room follows on the TV, and what the player decides on the phone. */

type Question = NonNullable<MatchPrivateState['choice']>;
type CasinoQuestion = Extract<Question, { kind: CasinoDecision['kind'] }>;
type CasinoMoment = Extract<TurnEvent, { type: 'casino' | 'casinoGame' | 'invite' | 'wager' | 'opened' | 'starWager' | 'refund' | 'ticket' }>;

const QUESTIONS: string[] = ['wager', 'invite', 'vault', 'swap', 'again', 'credit'] satisfies CasinoQuestion['kind'][];
const MOMENTS: string[] = ['casino', 'casinoGame', 'invite', 'wager', 'opened', 'starWager', 'refund', 'ticket'] satisfies CasinoMoment['type'][];
export const isCasinoQuestion = (choice: Question): choice is CasinoQuestion => QUESTIONS.includes(choice.kind);
export const isCasinoEvent = (event: TurnEvent): event is CasinoMoment => MOMENTS.includes(event.type);

/** The TV's line for a decision here. */
export function casinoHeadline(s: MatchPublicState, choice: NonNullable<MatchPublicState['choice']>): string {
  const who = nameOf(s, choice.playerId);
  switch (choice.kind) {
    case 'wager':
      return choice.wager === 1 ? `${who}: how much to bet?` : `${who}: bet again, or leave?`;
    case 'invite':
      return `${who}: bet a star instead of coins?`;
    case 'vault':
      return `${who}: which vault?`;
    case 'swap':
      return `${who}: keep vault ${choice.picked + 1}, or change?`;
    case 'again':
      return `${who}: bet one more star?`;
    case 'credit':
      return `${who}: how to bet on credit?`;
    default:
      return `${who} is at the casino`;
  }
}

const oddsText = (game: keyof typeof CASINO_GAMES) => {
  const { pays, wins } = CASINO_GAMES[game];
  return `A win pays ${pays === 1 ? 'the stake' : `${pays} times the stake`}, about ${wins}% of the time.${game === 'blackjack' ? ' A tie gives the stake back.' : ''}`;
};

// ---------- vaults ----------

type VaultLook = 'shut' | 'picked' | 'empty' | 'star';
const VAULT_TEXT: Record<VaultLook, string> = { shut: 'Shut', picked: 'Picked', empty: 'Empty', star: 'Full' };

/** Each vault says in words how it stands, so nobody has to go by its colour. */
function Vaults({ looks, onPick, disabled }: { looks: VaultLook[]; onPick?: (vault: number) => void; disabled?: boolean }) {
  const face = (look: VaultLook, i: number) => (
    <>
      <b aria-hidden="true">{look === 'star' ? '★' : look === 'empty' ? '–' : i + 1}</b>
      <small>{onPick ? `Vault ${i + 1}` : VAULT_TEXT[look]}</small>
    </>
  );
  return (
    <div className="gb-vaults" data-testid="vaults">
      {looks.map((look, i) =>
        onPick ? (
          <button key={i} className="gb-vault shut" disabled={disabled} onClick={() => onPick(i)} data-testid={`vault-${i + 1}`}>
            {face(look, i)}
          </button>
        ) : (
          <span key={i} className={`gb-vault ${look}`} data-testid={`vault-${i + 1}`} data-look={look} aria-label={`Vault ${i + 1}: ${VAULT_TEXT[look].toLowerCase()}`}>
            {face(look, i)}
          </span>
        ),
      )}
    </div>
  );
}

const looksOf = (count: number, look: (vault: number) => VaultLook): VaultLook[] => Array.from({ length: count }, (_, i) => look(i));

// ---------- TV ----------

const FORK = STOPS.find((stop) => stop.id === 'casino')!.from;
/** The casino is at the top of the board, so what happens there is told below it. */
const place = (s: MatchPublicState, play: Playback) => (s.turn && play.scene.pawns[s.turn.pawn] === FORK ? ' low' : '');

/** What just happened at the casino. Coins and stars change on the score once it has been up. */
export function CasinoEvent({ s, play, event }: { s: MatchPublicState; play: Playback; event: CasinoMoment }) {
  const simulated = event.type === 'wager' || event.type === 'ticket';
  const body = (): ReactNode => {
    switch (event.type) {
      case 'casinoGame':
        return <p>{event.game === 'luckyNumber' ? 'Pays 4 times the stake.' : `A win pays ${CASINO_GAMES[event.game].pays === 1 ? 'the stake' : `${CASINO_GAMES[event.game].pays} times the stake`}.`}</p>;
      case 'invite':
        return <p>Or they keep the star and bet coins.</p>;
      case 'wager': {
        const coins = play.scene.coins[event.team];
        return (
          <p>
            {coinsText(event.stake)} on {CASINO_GAMES[event.game].name}
            {event.credit && ', on credit'}. {coinsText(coins)} becomes <b>{coinsText(coins + event.coins)}</b>.
          </p>
        );
      }
      case 'opened':
        return <Vaults looks={looksOf(3, (v) => (v !== event.vault ? 'shut' : event.prize ? 'star' : 'empty'))} />;
      case 'starWager':
        return <Vaults looks={looksOf(event.vaults, (v) => (v === event.prize ? 'star' : v === event.picked ? 'empty' : 'shut'))} />;
      case 'ticket':
        return <p>The bank bet {coinsText(event.stake)} for them.</p>;
      default:
        return null;
    }
  };
  const good = (event.type === 'wager' && event.coins > 0) || (event.type === 'starWager' && event.stars > 0) || event.type === 'refund';
  const bad = (event.type === 'wager' && event.coins < 0) || (event.type === 'starWager' && event.stars < 0);
  return (
    <section className={`gb-card gb-moment casino${place(s, play)}${good ? ' good' : bad ? ' bad' : ''}`} data-testid="moment" data-event={event.type}>
      {simulated && <p className="gb-simulated">{SIMULATED}</p>}
      <h2>{eventText(s, event)}</h2>
      {body()}
    </section>
  );
}

/** What is being decided at the casino, or beside it, so the room can follow. */
export function CasinoChoice({ s, play }: { s: MatchPublicState; play: Playback }) {
  const { choice, teams } = s;
  if (!choice) return null;
  const team = teams.find((t) => t.members.includes(choice.playerId))!;
  const text = casinoCard(choice, team);
  if (!text) return null;
  return (
    <section className={`gb-card gb-moment casino${place(s, play)}`} data-testid="tv-casino" data-kind={choice.kind}>
      <h2>{text.title}</h2>
      {text.body}
    </section>
  );
}

function casinoCard(choice: MatchDecision, { name, coins, stars }: MatchPublicTeam): { title: string; body: ReactNode } | null {
  switch (choice.kind) {
    case 'route':
      return choice.casino && { title: 'Casino road', body: <p>{doorText(choice.casino, 'They')} It is one step longer.</p> };
    case 'wager':
      return {
        title: `${CASINO_GAMES[choice.game].name}, bet ${choice.wager} of up to ${CASINO_RULES.wagers}`,
        body: (
          <>
            <p>{oddsText(choice.game)}</p>
            <p className="gb-stakes">
              {choice.stakes.map((stake) => (
                <b key={stake}>{stake === coins ? `All in: ${stake}` : stake}</b>
              ))}
            </p>
          </>
        ),
      };
    case 'invite':
      return { title: 'Bet a star instead?', body: <p>Two vaults to win 1 star, or three to win 2. Or bet coins as usual.</p> };
    case 'vault':
      return { title: `One vault holds ${choice.wins === 1 ? 'a star' : '2 stars'}`, body: <Vaults looks={looksOf(choice.vaults, () => 'shut')} /> };
    case 'swap':
      return { title: 'Keep it, or change?', body: <Vaults looks={looksOf(3, (v) => (v === choice.picked ? 'picked' : v === choice.opened ? 'empty' : 'shut'))} /> };
    case 'again':
      return { title: `They have ${starsText(stars)}. One more bet?`, body: <p>Two vaults, for exactly one star either way.</p> };
    case 'credit':
      return { title: 'One bet on credit', body: <p>{name} owes {coinsText(-coins)}. It can bet up to {coinsText(choice.most)}, and never owe more than {-CASINO_RULES.debtFloor}.</p> };
    default:
      return null;
  }
}

// ---------- phone ----------

/** Every decision at the casino. Each answer says what it can bring before it is pressed. */
export function CasinoAnswer({ s, me, choice, disabled, onAnswer }: { s: MatchPublicState; me: MatchPrivateState; choice: CasinoQuestion; disabled: boolean; onAnswer: (option: string) => void }) {
  const { coins, stars } = s.teams[me.team!];
  const forMate = <ForMate s={s} me={me} choice={choice} />;
  const answer = (option: string, label: string, detail: ReactNode, testId: string, primary = false) => (
    <button className={`btn huge${primary ? ' primary' : ''}`} disabled={disabled} onClick={() => onAnswer(option)} data-testid={testId}>
      {label}
      {detail && <small>{detail}</small>}
    </button>
  );
  switch (choice.kind) {
    case 'wager':
      return <Wager s={s} me={me} choice={choice} coins={coins} disabled={disabled} onAnswer={onAnswer} forMate={forMate} />;
    case 'credit':
      return <Credit s={s} me={me} choice={choice} coins={coins} disabled={disabled} onAnswer={onAnswer} forMate={forMate} />;
    case 'invite':
      return (
        <div data-testid="invite-choice">
          {forMate}
          <p className="big">Bet a star instead of coins?</p>
          <p className="muted">Your team has {starsText(stars)}. You would risk one of them.</p>
          <div className="gb-buttons">
            {answer('vaults/2', 'Two vaults', 'Find the star to win 1. Even chances.', 'two-vaults')}
            {answer('vaults/3', 'Three vaults', 'Win 2 stars, 1 time in 3. An unpicked vault is opened blind first.', 'three-vaults')}
            {answer('decline', 'Keep the star', 'You then have to bet coins as usual.', 'decline-star')}
          </div>
        </div>
      );
    case 'vault':
      return (
        <div data-testid="vault-choice">
          {forMate}
          <p className="big">Pick a vault</p>
          <p className="muted">
            One holds {choice.wins === 1 ? 'a star' : '2 stars'}. Pick another and you lose one star.
            {choice.vaults === 3 && ' One of the others is then opened. If the stars were in there, you lose at once.'}
          </p>
          <Vaults looks={looksOf(choice.vaults, () => 'shut')} disabled={disabled} onPick={(v) => onAnswer(`pick/${v}`)} />
        </div>
      );
    case 'swap': {
      const other = [0, 1, 2].find((v) => v !== choice.picked && v !== choice.opened)!;
      return (
        <div data-testid="swap-choice">
          {forMate}
          <p className="big">Vault {choice.opened + 1} was empty</p>
          <p className="muted">It was opened at random, so both others are as likely to hold the 2 stars.</p>
          <Vaults looks={looksOf(3, (v) => (v === choice.picked ? 'picked' : v === choice.opened ? 'empty' : 'shut'))} />
          <div className="gb-buttons gb-either">
            {answer('keep', `Keep vault ${choice.picked + 1}`, null, 'keep-vault')}
            {answer('switch', `Change to vault ${other + 1}`, null, 'change-vault')}
          </div>
        </div>
      );
    }
    case 'again':
      return (
        <div data-testid="again-choice">
          {forMate}
          <p className="big">Bet one more star?</p>
          <p className="muted">
            Two new vaults, even chances. Your team has {starsText(stars)}: a win makes it {stars + 1}, a loss {stars - 1}. This is the last bet.
          </p>
          <div className="gb-buttons gb-either">
            {answer('stop', 'Leave', null, 'stop-stars')}
            {answer('risk', 'Bet a star', null, 'risk-star')}
          </div>
        </div>
      );
  }
}

/** The Safety Net that would cover a bet with this answer, as it is written in `options`. */
const netFor = (options: string[], bet: string) => options.find((o) => o.startsWith(`${bet}/`));

/** The pawn whose Safety Net these answers would use up. The match picks it, and only this team's phones hear which. */
function netPawn(me: MatchPrivateState, options: string[]): number | undefined {
  const uid = options.map((o) => /^(?:bet\/\d+|credit\/\d+\/\d+)\/(\d+)$/.exec(o)?.[1]).find((x) => x !== undefined);
  return uid === undefined ? undefined : me.bags.find((b) => b.items.some((i) => i.uid === Number(uid)))?.pawn;
}

/**
 * Whether to use a Safety Net if the bet loses (Q377). Only this phone shows it: the room hears of a net once it pays.
 * `needed` is whether any bet here could use one. With a single `stake` it says what that one would get back.
 */
function NetChoice({ s, me, needed, options, stake, on, disabled, onChange }: { s: MatchPublicState; me: MatchPrivateState; needed: boolean; options: string[]; stake?: number; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  if (!needed) return null;
  const pawn = netPawn(me, options);
  if (pawn !== undefined) {
    const back = stake === undefined ? null : netReturns(stake);
    return (
      <label className="gb-net">
        <input type="checkbox" checked={on && back !== 0} disabled={disabled || back === 0} onChange={(e) => onChange(e.target.checked)} data-testid="use-net" />
        <span>
          Use pawn {pawnLetter(pawn)}’s Safety Net if this loses
          <small>
            {back === 0 ? 'It gives nothing back for a bet of 1 coin, so it stays in the bag.' : `You get ${back === null ? 'half of the bet' : coinsText(back)} back, and keep the net if you don’t lose.`} Only your team can see this.
          </small>
        </span>
      </label>
    );
  }
  // A net in the other bag can still be passed over, if this is the team's own turn.
  const other = s.turn?.team === me.team && me.bags.find((b) => b.pawn !== s.turn!.pawn && b.items.some((i) => i.item === ITEM.safetyNet));
  if (!other) return null;
  return (
    <p className="muted" data-testid="net-elsewhere">
      Your other pawn carries a Safety Net. To use it, {other.playerId === me.playerId ? 'pass it over further down this page' : `ask ${nameOf(s, other.playerId)} to pass it over`} before you bet.
    </p>
  );
}

/** The team’s coins after a bet, either way. */
const outcome = (won: number, lost: number) => `Up to ${signless(won)}, or down to ${signless(lost)}`;

function Wager({ s, me, choice, coins, disabled, onAnswer, forMate }: { s: MatchPublicState; me: MatchPrivateState; choice: Extract<CasinoQuestion, { kind: 'wager' }>; coins: number; disabled: boolean; onAnswer: (option: string) => void; forMate: ReactNode }) {
  const [sure, setSure] = useState(false);
  const [net, setNet] = useState(false);
  const { game, wager, stakes, options } = choice;
  const { name, pays } = CASINO_GAMES[game];
  const covered = (stake: number) => (net ? netFor(options, `bet/${stake}`) : undefined);
  const place = (stake: number) => onAnswer(covered(stake) ?? `bet/${stake}`);
  const useNet = <NetChoice s={s} me={me} needed={stakes.some((stake) => netReturns(stake) > 0)} options={options} stake={sure ? coins : undefined} on={net} disabled={disabled} onChange={setNet} />;
  const bet = (stake: number, label: string, press: () => void, testId: string) => (
    <button key={stake} className="btn huge" disabled={disabled} onClick={press} data-testid={testId}>
      {label}
      <small>
        {outcome(coins + stake * pays, coins - stake + (covered(stake) ? netReturns(stake) : 0))}
      </small>
    </button>
  );
  if (sure)
    return (
      <div data-testid="all-in">
        <p className="big">Bet everything?</p>
        <p className="muted">These are your whole team’s coins.</p>
        {useNet}
        <div className="gb-buttons">
          {bet(coins, `Bet all ${coins}`, () => place(coins), 'bet-all')}
          <button className="btn wide" onClick={() => setSure(false)} data-testid="not-all">
            Go back
          </button>
        </div>
      </div>
    );
  const sizes = ['Small', 'Medium', 'Large'];
  const ladder: number[] = stakeLadder(s.star!.ordinary);
  return (
    <div data-testid="wager-choice">
      {forMate}
      <p className="big">{name}</p>
      <p className="muted">
        Your team has <b data-testid="casino-coins">{coinsText(coins)}</b>. {oddsText(game)} Results are made up for now.
      </p>
      <p className="muted">
        Bet {wager} of up to {CASINO_RULES.wagers}.{wager === 1 && ' You have to make this one.'}
      </p>
      {useNet}
      <div className="gb-buttons">
        {stakes.map((stake) => {
          const all = stake === coins;
          const size = sizes[ladder.indexOf(stake)];
          // Betting everything takes a second press, unless it is the only thing the player may do.
          const only = stakes.length === 1 && !options.includes('leave');
          return bet(stake, all ? `All in: ${stake}` : `${size} bet: ${stake}`, all && !only ? () => setSure(true) : () => place(stake), `bet-${stake}`);
        })}
        {options.includes('leave') && (
          <button className="btn huge" disabled={disabled} onClick={() => onAnswer('leave')} data-testid="leave-casino">
            Leave with {coinsText(coins)}
          </button>
        )}
      </div>
    </div>
  );
}

function Credit({ s, me, choice, coins, disabled, onAnswer, forMate }: { s: MatchPublicState; me: MatchPrivateState; choice: Extract<CasinoQuestion, { kind: 'credit' }>; coins: number; disabled: boolean; onAnswer: (option: string) => void; forMate: ReactNode }) {
  const [stake, setStake] = useState(choice.most);
  const [net, setNet] = useState(false);
  const covered = (pays: number) => (net ? netFor(choice.options, `credit/${pays}/${stake}`) : undefined);
  return (
    <div data-testid="credit-choice">
      {forMate}
      <p className="big">One bet on credit</p>
      <p className="muted">Your team owes {coinsText(-coins)}. You get one such bet until the debt is paid. Losing it adds to what you owe.</p>
      <div className="gb-stake" role="group" aria-label="Coins to bet">
        <span>Bet</span>
        {Array.from({ length: choice.most }, (_, i) => i + 1).map((n) => (
          <button key={n} className={`btn small${n === stake ? ' primary' : ''}`} aria-pressed={n === stake} disabled={disabled} onClick={() => setStake(n)} data-testid={`stake-${n}`}>
            {n}
          </button>
        ))}
      </div>
      <NetChoice s={s} me={me} needed={netReturns(choice.most) > 0} options={choice.options} stake={stake} on={net} disabled={disabled} onChange={setNet} />
      <p className="muted">Now choose how much risk. The game is drawn after that, and its result is made up for now.</p>
      <div className="gb-buttons">
        {CREDIT_RISKS.map(({ pays, name, odds }) => (
          <button key={pays} className="btn huge" disabled={disabled} onClick={() => onAnswer(covered(pays) ?? `credit/${pays}/${stake}`)} data-testid={`credit-${pays}`}>
            {name}: +{pays * stake}
            <small>
              {odds} · {outcome(coins + pays * stake, coins - stake + (covered(pays) ? netReturns(stake) : 0))}
            </small>
          </button>
        ))}
        {choice.later && (
          <button className="btn huge" disabled={disabled} onClick={() => onAnswer('later')} data-testid="credit-later">
            Not now
            <small>Keep it for a walk to the casino</small>
          </button>
        )}
      </div>
    </div>
  );
}
