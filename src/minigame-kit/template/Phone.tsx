import type { PhoneProps } from '../contract';
import { DOORS, type Details, type PhoneView } from './shared';
import css from './style.module.css';

export default function Phone({ view, me, send, sending, result }: PhoneProps<PhoneView, Details>) {
  if (result) return <p className={css.big}>{result.scores[me] ? 'You found the prize!' : `It was door ${result.details.prize}.`}</p>;
  if (view.mine !== null) return <p className={css.big}>You picked door {view.mine}.</p>;
  if (!view.open) return <p className={css.big}>Watch the TV.</p>;
  return (
    <div className={css.doors}>
      {Array.from({ length: DOORS }, (_, i) => i + 1).map((door) => (
        <button key={door} className={css.door} disabled={sending} onClick={() => send({ door })}>
          Door {door}
        </button>
      ))}
    </div>
  );
}
