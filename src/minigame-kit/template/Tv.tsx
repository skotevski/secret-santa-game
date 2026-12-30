import type { TvProps } from '../contract';
import type { Details, TvView } from './shared';
import css from './style.module.css';

export default function Tv({ view, name, result }: TvProps<TvView, Details>) {
  if (!result) return <p className={css.big}>{view.picked.length ? `Ready: ${view.picked.map(name).join(', ')}` : 'Pick a door on your phone'}</p>;
  const found = Object.keys(result.scores).filter((player) => result.scores[player]);
  return (
    <div className={css.big}>
      <p>The prize was behind door {result.details.prize}.</p>
      <p>{found.length ? `Found by ${found.map(name).join(', ')}` : 'Nobody found it.'}</p>
    </div>
  );
}
