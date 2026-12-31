import type { TvProps } from '../../minigame-kit/contract';
import { LENGTH, type Details, type TvView } from './shared';
import css from './tv.module.css';
import { Marked, Parcel, Row } from './ui/Parcel';

export default function Tv({ view, name, result }: TvProps<TvView, Details>) {
  if (result) {
    const { order, guesses } = result.details;
    const players = Object.keys(guesses).sort((a, b) => (result.scores[b] ?? -1) - (result.scores[a] ?? -1));
    return (
      <div className={css.result}>
        <div className={css.order}>
          <b>The right order</b>
          <Row parcels={order} named />
        </div>
        <ul className={players.length > 5 ? css.many : css.few}>
          {players.map((player) => (
            <li key={player}>
              <b className={css.name}>{name(player)}</b>
              {guesses[player] ? <Marked guess={guesses[player]} order={order} /> : <span className={css.none}>No answer</span>}
              <b className={css.points}>{result.scores[player] ?? '–'}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const { now, open, done } = view;
  return (
    <div className={css.game}>
      <p className={css.title}>{open ? 'Enter the order on your phone!' : now ? `Parcel ${now.place + 1} of ${LENGTH}` : 'Watch closely!'}</p>
      {/* Every parcel comes up in a place of its own, so two of the same in a row still move on. */}
      <ol className={open ? css.open : css.belt}>
        {Array.from({ length: LENGTH }, (_, place) => (
          <li key={place} className={now?.place === place ? css.here : css.place}>
            {now?.place === place ? <Parcel parcel={now.parcel} /> : <span>{place + 1}</span>}
          </li>
        ))}
      </ol>
      <p className={css.done}>{!open ? 'Remember the order' : done.length ? `Sent: ${done.map(name).join(', ')}` : 'Nobody has sent an answer yet'}</p>
    </div>
  );
}
