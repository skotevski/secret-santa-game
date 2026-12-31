import { useState } from 'react';
import type { PhoneProps } from '../../minigame-kit/contract';
import css from './phone.module.css';
import { LENGTH, PARCELS, type Details, type Move, type PhoneView } from './shared';
import { Marked, Parcel, Row } from './ui/Parcel';

interface Draft {
  slots: (number | null)[];
  /** The place that the next parcel goes to. Null once all are filled. */
  at: number | null;
}
const EMPTY: Draft = { slots: Array(LENGTH).fill(null), at: 0 };

/**
 * What somebody has entered but not sent yet. Every pause takes this screen away, so it can't be in the screen itself.
 * It stays on this phone: the laptop gets nothing before Send. A new game always begins with the TV, which empties it.
 */
let kept = EMPTY;

export default function Phone({ view, me, send, sending, result }: PhoneProps<PhoneView, Details>) {
  if (result) {
    kept = EMPTY;
    const { order, guesses } = result.details;
    const guess = guesses[me];
    return (
      <div className={css.game}>
        <p className={css.big}>{guess ? `${result.scores[me]} of ${LENGTH} in the right place` : 'You didn’t send an answer.'}</p>
        {guess && (
          <section>
            <h3>Your answer</h3>
            <Marked guess={guess} order={order} />
          </section>
        )}
        <section>
          <h3>The right order</h3>
          <Row parcels={order} />
        </section>
      </div>
    );
  }
  if (view.mine) {
    kept = EMPTY;
    return (
      <div className={css.game}>
        <p className={css.big}>Sent! This is your answer.</p>
        <Row parcels={view.mine} />
        <p>Now look at the TV.</p>
      </div>
    );
  }
  if (!view.open) {
    kept = EMPTY;
    return (
      <div className={css.game}>
        <p className={css.watch}>Look at the TV!</p>
        <p>Remember the order of the {LENGTH} parcels.</p>
      </div>
    );
  }
  return <Entry send={send} sending={sending} />;
}

function Entry({ send, sending }: { send(move: Move): void; sending: boolean }) {
  const [{ slots, at }, setDraft] = useState(kept);
  const change = (draft: Draft) => setDraft((kept = draft));
  const put = (parcel: number) => {
    if (at === null) return;
    const next = slots.map((old, place) => (place === at ? parcel : old));
    // On to the next empty place, and from the end back to one that was left out.
    const empty = Array.from({ length: LENGTH }, (_, i) => (at + 1 + i) % LENGTH).find((place) => next[place] === null);
    change({ slots: next, at: empty ?? null });
  };
  const full = slots.every((parcel) => parcel !== null);
  return (
    <div className={css.game}>
      <ol className={css.slots}>
        {slots.map((parcel, place) => (
          <li key={place}>
            <button className={place === at ? css.current : css.slot} disabled={sending} aria-current={place === at} aria-label={`Place ${place + 1}: ${parcel === null ? 'empty' : PARCELS[parcel]}`} onClick={() => change({ slots, at: place })} data-testid={`slot-${place + 1}`}>
              {parcel === null ? <span className={css.empty}>{place + 1}</span> : <Parcel parcel={parcel} small />}
            </button>
          </li>
        ))}
      </ol>
      <p className={css.hint}>{at === null ? 'To change one, tap it above.' : slots[at] !== null ? `What belongs in place ${at + 1}?` : `Which parcel was number ${at + 1}?`}</p>
      <div className={css.choices}>
        {PARCELS.map((name, parcel) => (
          <button key={name} className={css.choice} disabled={sending || at === null} onClick={() => put(parcel)} data-testid={`parcel-${name}`}>
            <Parcel parcel={parcel} />
          </button>
        ))}
      </div>
      <button className={css.send} disabled={sending || !full} onClick={() => full && send({ guess: slots as number[] })} data-testid="send-order">
        {sending ? 'Sending…' : 'Send my answer'}
      </button>
    </div>
  );
}
