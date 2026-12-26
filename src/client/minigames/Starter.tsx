import type { StarterPrivate, StarterResult } from '../../engine/minigames/starter';
import type { PublicState } from '../../shared/types';
import type { PhoneInputProps } from './index';

/** What each player sees on their phone. */
export function StarterPhone({ priv, submit, disabled, canSubmit }: PhoneInputProps) {
  const me = priv as StarterPrivate | null;
  if (!me) return null;
  if (me.myDoor !== null) return <p className="big">You picked door {me.myDoor}</p>;
  if (!canSubmit) return <p className="muted">Waiting…</p>;
  return (
    <div className="num-grid">
      {Array.from({ length: me.doors }, (_, i) => i + 1).map((door) => (
        <button key={door} className="num" disabled={disabled} onClick={() => submit({ door })} data-testid={`door-${door}`}>
          {door}
        </button>
      ))}
    </div>
  );
}

/** What the TV shows at the end. */
export function StarterResults({ details, state }: { details: unknown; state: PublicState }) {
  const { prize, picks } = details as StarterResult;
  const found = state.players.filter((p) => picks[p.id] === prize).map((p) => p.name);
  return (
    <div className="results">
      <p className="big">The prize was behind door {prize}</p>
      <p>{found.length ? `Found by ${found.join(', ')}` : 'Nobody found it.'}</p>
    </div>
  );
}
