import { STOP_NAMES } from '../../shared/board';
import { isEncounterStep } from '../../shared/encounters';
import { ITEM, ITEM_RULES, ITEMS, SHOP_THEMES, shelfOf, type Counter, type ItemId } from '../../shared/items';
import type { MatchPublicState } from '../../shared/match';
import { costOf } from '../../shared/prices';
import { REGION_RULES } from '../../shared/regions';
import type { TurnEvent } from '../../shared/turnEvents';
import type { Playback } from './board/playback';
import { BetEvent, isBetEvent, TvBetting } from './Betting';
import { BossChoice, BossEvent, isBossEvent, TeamLines, TvAuction } from './Boss';
import { CasinoChoice, CasinoEvent, isCasinoEvent } from './Casino';
import { EncounterChoice, EncounterEvent, isEncounterEvent } from './Encounters';
import { FortuneEvent, isFortuneEvent } from './Fortunes';
import { joinNames, nameOf } from './parts';
import { ChanceChoice, isWheelEvent, WheelEvent } from './Wheels';
import { coinsText, eventText, gainText, itemName, SIMULATED, threatText } from './words';

/** What the TV shows over the board while someone shops, uses an item or is under attack. */
export function TvMoments({ s, play, secs, clock }: { s: MatchPublicState; play: Playback; secs: number | null; clock: () => number }) {
  const { event, busy } = play;
  if (busy && event) {
    if (event.type === 'shop' && event.open) return <ShopPanel s={s} shop={event.shop} />;
    if (isCasinoEvent(event)) return <CasinoEvent s={s} play={play} event={event} />;
    if (isBetEvent(event)) return <BetEvent s={s} event={event} />;
    if (isEncounterEvent(event)) return <EncounterEvent s={s} play={play} event={event} />;
    if (isBossEvent(event)) return <BossEvent s={s} play={play} event={event} />;
    if (isWheelEvent(event)) return <WheelEvent s={s} play={play} event={event} clock={clock} />;
    if (isFortuneEvent(event)) return <FortuneEvent s={s} play={play} event={event} />;
    const item = shownItem(event);
    if (item === undefined) return null;
    return (
      <section className={`gb-card gb-moment ${event.type}`} data-testid="moment" data-event={event.type}>
        {event.type === 'contest' && <p className="gb-simulated">{SIMULATED}</p>}
        <h2>{eventText(s, event)}</h2>
        {event.type === 'coins' && (event.changes.length > 2 || event.why === 'event') && <TeamLines s={s} testId="changes" lines={event.changes.map(({ team, coins }) => ({ team, text: gainText(coins), good: coins > 0 }))} />}
        {item !== null && ['use', 'buy', 'gain', 'snatch'].includes(event.type) && <p>{ITEMS[item].text}</p>}
      </section>
    );
  }
  // After a restart nothing is played back, but the bets still stay up until the result.
  if (s.betting?.bets) return <BetEvent s={s} event={{ type: 'bets', contest: s.betting.contest, bets: s.betting.bets }} />;
  if (s.betting) return <TvBetting s={s} play={play} secs={secs} />;
  if (s.auction) return <TvAuction s={s} secs={secs} />;
  if (s.choice?.kind === 'bossCard' || s.choice?.kind === 'bossSwitch') return <BossChoice s={s} />;
  if (s.choice?.kind === 'reel' || s.choice?.kind === 'nominate') return <ChanceChoice s={s} clock={clock} />;
  if (s.choice?.kind === 'shop') return <ShopPanel s={s} shop={s.choice.shop} />;
  if (s.choice?.kind === 'defend') {
    const { threat, playerIds } = s.choice;
    return (
      <section className="gb-card gb-moment defend" data-testid="defending">
        {secs !== null && <b className="gb-secs">{Math.min(secs, ITEM_RULES.defendMs / 1000)}</b>}
        <h2>{threatText(s, threat)}</h2>
        <p>
          {joinNames(playerIds.map((id) => nameOf(s, id)))} can use {itemName(threat.stoppedBy)}, if they have one.
        </p>
      </section>
    );
  }
  return s.choice && isEncounterStep(s.choice.kind) ? <EncounterChoice s={s} play={play} /> : <CasinoChoice s={s} play={play} />;
}

/** The item an event is about, null for a free one that stays secret, or undefined if it needs no card of its own. */
function shownItem(event: TurnEvent): ItemId | null | undefined {
  switch (event.type) {
    case 'buy':
    case 'gain':
    case 'use':
    case 'block':
    case 'snatch':
    case 'contest':
      return event.item;
    case 'coins':
    case 'stars':
      return typeof event.why === 'number' ? event.why : null;
    case 'trap':
      return ITEM.sabotage;
    default:
      return undefined;
  }
}

function ShopPanel({ s, shop }: { s: MatchPublicState; shop: Counter }) {
  const { items } = s.shops.find((x) => x.shop === shelfOf(shop))!;
  const market = shop === 'market';
  const team = s.teams[s.turn!.team];
  const change = team.shopChange;
  return (
    <section className={`gb-card gb-shop${market ? ' market' : ''}`} data-testid="tv-shop" data-shop={shop}>
      <h2>
        {STOP_NAMES[shop]} <small>{market ? 'The west shop’s shelf, one item each time' : SHOP_THEMES[shop]}</small>
      </h2>
      {(market || change !== 0) && (
        <p className="gb-terms" data-testid="tv-terms">
          {market && <b>{coinsText(REGION_RULES.marketOff)} off everything here</b>}
          {change !== 0 && (
            <b className={change > 0 ? 'up' : ''}>
              {team.name}: {coinsText(Math.abs(change))} {change < 0 ? 'off' : 'more'}, this visit
            </b>
          )}
        </p>
      )}
      <ul>
        {items.map(({ item, left }) => (
          <li key={item} className={left === 0 ? 'out' : ''}>
            <span>
              <b>{itemName(item)}</b>
              <small>{ITEMS[item].text}</small>
            </span>
            <span className="gb-cost">
              {costOf(item, { shop, change })}
              <small>{left === null ? 'plenty' : left ? `${left} left` : 'sold out'}</small>
            </span>
          </li>
        ))}
      </ul>
      <p>{market ? 'A Loyalty Card can take more off. ' : ''}{s.newStock ? `New items in round ${s.newStock}.` : 'No more new items this match.'}</p>
    </section>
  );
}
