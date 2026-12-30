import { FORTUNE_LIST, FORTUNES, type Fortune } from '../../shared/fortune';
import type { MatchPublicState } from '../../shared/match';
import { EVENTS, eventsOf, type RegionEffect } from '../../shared/regions';
import { EVENT_STOPS, eventSettled, type TurnEvent } from '../../shared/turnEvents';
import type { Playback } from './board/playback';
import { TeamMark } from './parts';
import { around, ease, middleOf, sliceAt, Wheel, type Slice } from './Wheels';
import { detailText, effectText, fortuneStop, leftText, liveText } from './words';

/** The Lucky and Unlucky wheels, the regional Events, and what those leave on the board for a while. */

type Moment = Extract<TurnEvent, { type: 'fortune' | 'shopChange' | 'region' | 'boosted' | 'charge' }>;
const MOMENTS: string[] = ['fortune', 'shopChange', 'region', 'boosted', 'charge'] satisfies Moment['type'][];
export const isFortuneEvent = (event: TurnEvent): event is Moment => MOMENTS.includes(event.type);

/** The same colour for the same slice on both wheels. */
const FILLS: Record<Fortune, string> = { coins: '#d99b00', many: '#a75c08', own: '#2c6fbf', item: '#b13173', partner: '#0f7f8c', shop: '#6b3fd4', roll: '#1d1418', rivals: '#c8323a', jackpot: '#1c7a50' };
const SLICES: Slice[] = FORTUNE_LIST.map((f) => ({ share: FORTUNES[f].share, fill: FILLS[f] }));

/** The wheel beside everything that is on it, with how likely each is. */
function FortuneWheel({ event, progress }: { event: Extract<Moment, { type: 'fortune' }>; progress: number }) {
  const { luck, spun, why } = event;
  const at = around(middleOf(SLICES, FORTUNE_LIST.indexOf(spun)) - 300 + 300 * ease(progress / fortuneStop(event)));
  const under = sliceAt(SLICES, at);
  const stopped = progress >= fortuneStop(event);
  return (
    <div className="gb-fortune">
      <Wheel slices={SLICES} at={at} label={`The ${luck === 'lucky' ? 'Lucky' : 'Unlucky'} wheel`} />
      <ul data-testid="wheel-list">
        {FORTUNE_LIST.map((f, i) => (
          <li key={f} className={`${i === under ? 'under' : ''}${stopped && why && f === spun ? ' not' : ''}`} data-testid={i === under ? 'wheel-entry' : undefined}>
            <i style={{ background: FILLS[f] }} />
            <span>{FORTUNES[f][luck].name}</span>
            <small>{FORTUNES[f].share}%</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The three Events of this region, each as likely as the others. A light runs over them and stops. */
function EventTiles({ event, progress }: { event: Extract<Moment, { type: 'region' }>; progress: number }) {
  const { region, spun, got } = event;
  const list = eventsOf(region);
  const again = got !== spun;
  const first = list.indexOf(spun);
  const settled = eventSettled(event, progress);
  const stop = again ? EVENT_STOPS.again : EVENT_STOPS.once;
  // Four times around, slower and slower.
  const lit = settled ? (got === null ? null : got) : progress < stop ? list[(first + Math.floor(12 * ease(progress / stop))) % 3] : spun;
  return (
    <ol className="gb-events" data-testid="event-tiles">
      {list.map((e) => {
        const not = (settled && got === null) || (again && e === spun && progress >= stop);
        return (
          <li key={e} className={`${e === lit ? 'lit' : ''}${not ? ' not' : ''}`} data-testid={`event-tile-${e}`}>
            <b>{EVENTS[e].name}</b>
            {not && <small>No use now</small>}
          </li>
        );
      })}
    </ol>
  );
}

export function FortuneEvent({ s, play, event }: { s: MatchPublicState; play: Playback; event: Moment }) {
  const detail = detailText(s, event, play.progress);
  const look = event.type === 'fortune' ? event.luck : event.type === 'shopChange' ? (event.coins > 0 ? 'unlucky' : 'lucky') : 'event';
  return (
    <section className={`gb-card gb-moment ${look} ${event.type}`} data-testid="moment" data-event={event.type}>
      <h2>{liveText(s, event, play.progress)}</h2>
      {event.type === 'fortune' && <FortuneWheel event={event} progress={play.progress} />}
      {event.type === 'region' && <EventTiles event={event} progress={play.progress} />}
      {event.type === 'boosted' && (
        <p className="gb-boosted" data-testid="boosted">
          {event.pawns.map((pawn) => (
            <TeamMark key={pawn} team={s.teams[pawn >> 1]} pawn={pawn} />
          ))}
        </p>
      )}
      {detail && <p data-testid="moment-detail">{detail}</p>}
    </section>
  );
}

const isOwned = ({ kind }: RegionEffect) => kind === 'toll' || kind === 'trap';

/** Every Event that is running, whose it is, and for how long. On a phone also what it does. */
export function RunningEvents({ s, effects, explain = false }: { s: MatchPublicState; effects: readonly RegionEffect[]; explain?: boolean }) {
  if (!effects.length) return null;
  return (
    <ul className={explain ? 'gb-running explain' : 'gb-running'} data-testid="running-events">
      {effects.map((e) => (
        <li key={e.kind} data-testid={`running-${e.kind}`} data-until={e.until} data-team={e.team}>
          {isOwned(e) && <TeamMark team={s.teams[e.team]} />} <b>{EVENTS[e.kind].name}</b> <span>{explain ? leftText(s, e.until) : leftText(s, e.until).replace(' more', '')}</span>
          {explain && <small>{effectText(s, e)}</small>}
        </li>
      ))}
    </ul>
  );
}
