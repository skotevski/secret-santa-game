import { useState, type ReactNode } from 'react';
import { initialBoard, kindNow, KINDS, LEVER_NAMES, START, STOP_NAMES, type LeverId } from '../../shared/board';
import { ITEM, ITEM_RULES, ITEMS, SHOP_THEMES, type ItemId } from '../../shared/items';
import { REGION_RULES } from '../../shared/regions';
import { pawnLetter, type BagItem, type MatchPlayerCommand, type MatchPrivateState, type MatchPublicState } from '../../shared/match';
import { useCountdown } from '../countdown';
import { LeverCompare } from './board/PhoneBoard';
import { shownPawn, type Playback } from './board/playback';
import { nameOf, TeamMark } from './parts';
import { coinsText, itemName, pawnEffects, pawnName, threatText, TYPE_TEXT } from './words';

type Choice = NonNullable<MatchPrivateState['choice']>;
type Act = (command: MatchPlayerCommand) => void;

/** Says so when this is a missing teammate's decision. */
export const ForMate = ({ s, me, choice }: { s: MatchPublicState; me: MatchPrivateState; choice: Choice }) =>
  choice.playerId === me.playerId ? null : (
    <p className="gb-for" data-testid="for-mate">
      Decide for {nameOf(s, choice.playerId)}
    </p>
  );

interface Props {
  s: MatchPublicState;
  me: MatchPrivateState;
  disabled: boolean;
  act: Act;
}

/** An item with what it does. Its actions, if any, go beside it. */
export function Item({ id, extra, children, testId }: { id: ItemId; extra?: ReactNode; children?: ReactNode; testId?: string }) {
  const { name, type, text } = ITEMS[id];
  return (
    <li className="gb-item" data-testid={testId ?? `item-${id}`}>
      <div>
        <b>{name}</b> <small className={`gb-type ${type}`}>{TYPE_TEXT[type]}</small>
        <p>{text}</p>
        {extra}
      </div>
      {children}
    </li>
  );
}

const bagOf = (me: MatchPrivateState, pawn: number): BagItem[] => me.bags.find((b) => b.pawn === pawn)?.items ?? [];

/** Picking what to throw out of a full bag. Nothing changes until one is pressed. */
function MakeRoom({ me, pawn, wanted, disabled, onPick, onBack }: { me: MatchPrivateState; pawn: number; wanted: ItemId; disabled: boolean; onPick: (uid: number) => void; onBack: () => void }) {
  return (
    <div data-testid="make-room">
      <p className="big">Pawn {pawnLetter(pawn)}’s bag is full</p>
      <p className="muted">Throw one item out to make room for {itemName(wanted)}. It is gone for good.</p>
      <ul className="gb-items">
        {bagOf(me, pawn).map(({ uid, item }) => (
          <Item key={uid} id={item}>
            <button className="btn small" disabled={disabled} onClick={() => onPick(uid)} data-testid={`throw-${item}`}>
              Throw out
            </button>
          </Item>
        ))}
      </ul>
      <button className="btn wide" onClick={onBack} data-testid="keep-bag">
        Keep my bag as it is
      </button>
    </div>
  );
}

type ShopChoice = Extract<Choice, { kind: 'shop' }>;

/** Everything that changes the prices of this visit, one line each. Together they give the price on each button. */
function Terms({ choice: { shop, change, coupon } }: { choice: ShopChoice }) {
  const market = shop === 'market';
  if (!market && !change && !coupon) return null;
  return (
    <ul className="gb-price-terms" data-testid="price-terms">
      {market && <li>Market: {coinsText(REGION_RULES.marketOff)} off everything, but never less than {coinsText(REGION_RULES.marketLeast)}. You can buy one item, and then you walk on.</li>}
      {change < 0 && <li>Lucky wheel: {coinsText(-change)} off everything on this visit. It is used up when you leave, even if you buy nothing.</li>}
      {change > 0 && <li>Unlucky wheel: everything costs {coinsText(change)} more on this visit. Afterwards prices are normal again.</li>}
      {coupon && <li>Loyalty Card: up to {coinsText(ITEM_RULES.couponCoins)} off the next item. You keep the card if it saves nothing.</li>}
    </ul>
  );
}

/** What a price really saves, compared with the ordinary one, and whether a Loyalty Card goes into it. */
function Saving({ item, price, card, left, coupon }: { item: ItemId; price: number; card: number; left: number | null; coupon: boolean }) {
  const ordinary = ITEMS[item].price;
  return (
    <>
      <small>{left === null ? 'Always in stock' : left ? `${left} left` : 'Sold out'}</small>
      {left !== 0 && price !== ordinary && (
        <small className={`gb-saving${price > ordinary ? ' more' : ''}`} data-testid={`saving-${item}`}>
          Usually {ordinary}. {price < ordinary ? `You save ${coinsText(ordinary - price)}.` : `${coinsText(price - ordinary)} more.`}
        </small>
      )}
      {left !== 0 && coupon && <small data-testid={`card-${item}`}>{card ? `Uses your Loyalty Card, which takes ${card} off.` : 'Your Loyalty Card would save nothing here, so you keep it.'}</small>}
    </>
  );
}

/** Decisions about items: shopping, a free item, defending, and an item from a teammate. */
export function ItemDecision({ s, me, choice, disabled, onAnswer }: { s: MatchPublicState; me: MatchPrivateState; choice: Choice; disabled: boolean; onAnswer: (option: string) => void }) {
  const [wanted, setWanted] = useState<ItemId | null>(null);
  const secs = useCountdown(s.endsAt, s.serverNow, s.pausedAt);
  const { coins } = s.teams[me.team!];
  const swap = (what: string) =>
    wanted !== null && <MakeRoom me={me} pawn={choice.pawn} wanted={wanted} disabled={disabled} onPick={(uid) => onAnswer(`${what}/${wanted}/${uid}`)} onBack={() => setWanted(null)} />;
  /** Takes the item at once, or asks what has to go first. */
  const get = (what: string, id: ItemId) => (choice.options.includes(`${what}/${id}`) ? onAnswer(`${what}/${id}`) : setWanted(id));
  const possible = (what: string, id: ItemId) => choice.options.some((o) => o === `${what}/${id}` || o.startsWith(`${what}/${id}/`));

  switch (choice.kind) {
    case 'shop':
      return (
        swap('buy') || (
          <div data-testid="shop-choice">
            <ForMate s={s} me={me} choice={choice} />
            <p className="big">{STOP_NAMES[choice.shop]}</p>
            <p className="muted">
              Your team has <b data-testid="shop-coins">{coinsText(coins)}</b>. Pawn {pawnLetter(choice.pawn)} carries {bagOf(me, choice.pawn).length} of {ITEM_RULES.bagSize} items.
            </p>
            <Terms choice={choice} />
            <ul className="gb-items">
              {choice.offers.map(({ item, price, card, left }) => (
                <Item key={item} id={item} testId={`offer-${item}`} extra={<Saving item={item} price={price} card={card} left={left} coupon={choice.coupon} />}>
                  <button className="btn small primary" disabled={disabled || !possible('buy', item)} onClick={() => get('buy', item)} data-testid={`buy-${item}`}>
                    {left === 0 ? 'Sold out' : price > coins ? `${price} · too much` : `Buy · ${price}`}
                  </button>
                </Item>
              ))}
            </ul>
            <button className="btn wide" disabled={disabled} onClick={() => onAnswer('leave')} data-testid="leave-shop">
              Leave and walk on ({s.turn!.stepsLeft} left)
            </button>
          </div>
        )
      );
    case 'item':
      return (
        swap('take') || (
          <div data-testid="item-choice">
            <ForMate s={s} me={me} choice={choice} />
            <p className="big">Pick a free item</p>
            <p className="muted">It goes to pawn {pawnLetter(choice.pawn)}. Only your team sees these.</p>
            <ul className="gb-items">
              {choice.items.map((id) => (
                <Item key={id} id={id}>
                  <button className="btn small primary" disabled={disabled} onClick={() => get('take', id)} data-testid={`take-${id}`}>
                    Take
                  </button>
                </Item>
              ))}
            </ul>
            <button className="btn wide" disabled={disabled} onClick={() => onAnswer('pass')} data-testid="no-item">
              Take nothing
            </button>
          </div>
        )
      );
    case 'defend': {
      const { threat } = choice;
      const blocks = choice.options.filter((o) => o.startsWith('block/'));
      const pawnWith = (uid: number) => me.bags.find((b) => b.items.some((i) => i.uid === uid))!.pawn;
      return (
        <div data-testid="defend-choice">
          <p className="big">
            {threat.item === 'duel' ? 'Your star is at stake' : itemName(threat.item)}! {secs !== null && <span className="gb-left">{Math.min(secs, ITEM_RULES.defendMs / 1000)}</span>}
          </p>
          <p className="muted">{threatText(s, threat)}</p>
          <div className="gb-buttons">
            {blocks.map((o) => (
              <button key={o} className="btn huge primary" disabled={disabled} onClick={() => onAnswer(o)} data-testid="block">
                Use {itemName(threat.stoppedBy)} <small>from pawn {pawnLetter(pawnWith(Number(o.split('/')[1])))}</small>
              </button>
            ))}
            {!blocks.length && <p className="muted">You have no {itemName(threat.stoppedBy)}, so you can’t stop this one.</p>}
            <button className="btn huge" disabled={disabled} onClick={() => onAnswer('take')} data-testid="let-happen">
              {blocks.length ? 'Let it happen' : 'OK'}
            </button>
          </div>
          {blocks.length > 0 && <p className="muted">If time runs out, you keep your {itemName(threat.stoppedBy)}.</p>}
        </div>
      );
    }
    case 'transfer': {
      const to = choice.from ^ 1;
      return (
        <div data-testid="transfer-choice">
          <ForMate s={s} me={me} choice={choice} />
          <p className="big">Make room for {itemName(choice.item)}?</p>
          <p className="muted">
            It comes from pawn {pawnLetter(choice.from)}: {ITEMS[choice.item].text} Pawn {pawnLetter(to)}’s bag is full, so one item would have to go for good.
          </p>
          <ul className="gb-items">
            {bagOf(me, to).map(({ uid, item }) => (
              <Item key={uid} id={item}>
                <button className="btn small" disabled={disabled} onClick={() => onAnswer(`swap/${uid}`)} data-testid={`throw-${item}`}>
                  Throw out
                </button>
              </Item>
            ))}
          </ul>
          <button className="btn wide" disabled={disabled} onClick={() => onAnswer('decline')} data-testid="decline">
            No, keep the bag as it is
          </button>
        </div>
      );
    }
    default:
      return null;
  }
}

/** The sender's side of an item that waits for room. */
export function Sending({ s, me, disabled, act }: Props) {
  const { choiceId, item, playerId } = me.sending!;
  return (
    <div data-testid="sending">
      <p className="big">Waiting for {nameOf(s, playerId)}</p>
      <p className="muted">Their bag is full. {itemName(item)} stays with you until they make room for it.</p>
      <button className="btn wide" disabled={disabled} onClick={() => act({ type: 'withdraw', choiceId })} data-testid="withdraw">
        Keep it after all
      </button>
    </div>
  );
}

/** Items that can be used right now, as buttons under the main action. */
export function UsableItems({ me, disabled, onPick }: { me: MatchPrivateState; disabled: boolean; onPick: (uid: number) => void }) {
  if (!me.usable.length) return null;
  const items = me.bags.flatMap((b) => b.items);
  return (
    <div className="gb-usable" data-testid="usable">
      <p className="muted">Or use one item first:</p>
      {me.usable.map(({ uid }) => {
        const { item } = items.find((i) => i.uid === uid)!;
        return (
          <button key={uid} className="btn" disabled={disabled} onClick={() => onPick(uid)} data-testid={`use-${item}`}>
            {itemName(item)}
          </button>
        );
      })}
    </div>
  );
}

/** One item, what it does, and who or what to use it on. */
export function UseItem({ s, me, uid, disabled, act, onBack }: Props & { uid: number; onBack: () => void }) {
  const [lever, setLever] = useState<LeverId | null>(null);
  const { targets } = me.usable.find((u) => u.uid === uid)!;
  const { item } = me.bags.flatMap((b) => b.items).find((i) => i.uid === uid)!;
  const use = (target: string) => act({ type: 'useItem', turnId: s.turn!.turnId, uid, target });
  const back = (
    <button className="btn wide" onClick={lever ? () => setLever(null) : onBack} data-testid="use-back">
      Go back
    </button>
  );
  if (lever)
    return (
      <div data-testid="use-item">
        <p className="big">Pull the {LEVER_NAMES[lever].name}?</p>
        <LeverCompare s={s} me={me} lever={lever} />
        <button className="btn huge primary" disabled={disabled} onClick={() => use(`lever/${lever}`)} data-testid="use-now">
          {LEVER_NAMES[lever].pull}
        </button>
        {back}
      </div>
    );
  const [kind] = targets[0].split('/');
  return (
    <div data-testid="use-item">
      <p className="big">{itemName(item)}</p>
      <p className="muted">
        {ITEMS[item].text} You can use one item each turn.
        {item === ITEM.heist && ' Whether the star Heist works is made up for now: about 5 in 6 do.'}
        {item === ITEM.starChallenge && ' The result is made up for now, and as likely either way. You can lose your own star.'}
      </p>
      <div className={kind === 'face' ? 'gb-faces' : 'gb-buttons'}>
        {targets.map((target) => (
          <button
            key={target}
            className={`btn gb-target${target === '' ? ' primary' : ''}`}
            disabled={disabled}
            onClick={() => (item === ITEM.remoteLever ? setLever(target.split('/')[1] as LeverId) : use(target))}
            data-testid={target === '' ? 'use-now' : `target-${target.replace('/', '-')}`}
          >
            <Target s={s} item={item} target={target} />
          </button>
        ))}
      </div>
      {back}
    </div>
  );
}

function Target({ s, item, target }: { s: MatchPublicState; item: ItemId; target: string }) {
  const [what, value] = target.split('/');
  switch (what) {
    case 'pawn': {
      const pawn = Number(value);
      const { space, items } = s.teams[pawn >> 1].pawns[pawn & 1];
      const effects = pawnEffects(s, pawn);
      return (
        <>
          <TeamMark team={s.teams[pawn >> 1]} pawn={pawn} />
          <span>
            <b>{pawnName(s, pawn)}</b>
            <small>
              {item === ITEM.bagSnatch ? `Carries ${items} ${items === 1 ? 'item' : 'items'}` : `On ${space === START ? 'Start' : KINDS[kindNow(s.board!, space)].name}`}
              {effects.length > 0 && ` · ${effects.join(', ')}`}
            </small>
          </span>
        </>
      );
    }
    case 'coins':
    case 'star': {
      const team = s.teams[Number(value)];
      return (
        <>
          <TeamMark team={team} />
          <span>
            <b>
              {what === 'coins' ? `Take ${Math.min(ITEM_RULES.heistCoins, team.coins)} coins from` : item === ITEM.heist ? `Pay ${ITEM_RULES.heistFee} to go for a star of` : 'Challenge'} {team.name}
            </b>
            <small>
              They have ★ {team.stars} · {coinsText(team.coins)}
            </small>
          </span>
        </>
      );
    }
    case 'lever':
      return <b>The {LEVER_NAMES[value as LeverId].name}</b>;
    case 'face':
      return <b>{value}</b>;
    default:
      return <b>Use it now</b>;
  }
}

/** Both of the team's bags, who decides for each, and what is waiting to happen to the team. */
export function Bags({ s, me, play, disabled, act }: Props & { play: Playback }) {
  const team = s.teams[me.team!];
  const { nextStar, traps, capsules } = me.secrets;
  const waiting = [
    ...(nextStar ? [`Star Compass: the next star will be on the ${KINDS[kindNow(s.board ?? initialBoard(), nextStar)].name} space marked on your board above.`] : []),
    ...traps.map((l) => `Your trap waits on the ${LEVER_NAMES[l].name}.`),
    ...capsules.map((round) => `Time Capsule: ${ITEM_RULES.capsulePays} coins in round ${round}.`),
  ];
  return (
    <section className="gb-card" data-testid="bags">
      <h2>Your team’s items</h2>
      {me.bags.map(({ pawn, playerId, items }) => (
        <div key={pawn} className="gb-bag" data-testid={`bag-${pawnLetter(pawn)}`}>
          <h3>
            <TeamMark team={team} pawn={pawn} /> Pawn {pawnLetter(pawn)}
            <span className="gb-yours">{playerId === me.playerId ? 'You decide' : `${nameOf(s, playerId)} decides`}</span>
            <small>
              {items.length}/{ITEM_RULES.bagSize}
            </small>
          </h3>
          {pawnEffects(s, pawn, shownPawn(s, play, pawn)).map((e) => (
            <p key={e} className="gb-effect">
              {e}
            </p>
          ))}
          <ul className="gb-items">
            {items.map(({ uid, item, sends }) => (
              <Item key={uid} id={item}>
                {playerId === me.playerId && me.actions.includes('sendItem') && (
                  <button className="btn small" disabled={disabled} onClick={() => act({ type: 'sendItem', turnId: s.turn!.turnId, from: pawn, uid, sends })} data-testid={`send-${item}`}>
                    Pass to {pawnLetter(pawn ^ 1)}
                  </button>
                )}
              </Item>
            ))}
            {!items.length && <li className="gb-none">Nothing yet. Buy items by walking past a shop, or land on an Item space.</li>}
          </ul>
        </div>
      ))}
      {waiting.map((w) => (
        <p key={w} className="gb-effect" data-testid="secret">
          {w}
        </p>
      ))}
      {me.bagLog.length > 0 && (
        <details>
          <summary>What happened to your items</summary>
          <ul className="gb-how" data-testid="bag-log">
            {[...me.bagLog].reverse().map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** What every shop has out. Looking is free at any time, and buying needs a pawn that walks past. */
export function Shops({ s }: { s: MatchPublicState }) {
  return (
    <details className="gb-card" data-testid="shops">
      <summary>Look in the shops</summary>
      <p>{s.newStock ? `New items come in at round ${s.newStock}.` : 'These items stay until the end.'} To buy, a pawn has to walk past.</p>
      {s.board?.effects.some((e) => e.kind === 'market') && <p data-testid="market-note">The market is open. It sells what the west shop has, {coinsText(REGION_RULES.marketOff)} cheaper, one item each time.</p>}
      {s.shops.map(({ shop, items }) => (
        <div key={shop} className="gb-bag">
          <h3>
            {STOP_NAMES[shop]} <small>{SHOP_THEMES[shop]}</small>
          </h3>
          <ul className="gb-items">
            {items.map(({ item, left }) => (
              <Item key={item} id={item} testId={`stock-${item}`}>
                <span className="gb-cost">
                  {ITEMS[item].price}
                  <small>{left === null ? 'plenty' : left ? `${left} left` : 'sold out'}</small>
                </span>
              </Item>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}
