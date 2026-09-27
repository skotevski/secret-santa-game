import { useState } from 'react';
import type { NumberGuessPrivate, NumberGuessResult } from '../../engine/minigames/numberGuess';
import type { PublicState } from '../../shared/types';
import type { PhoneInputProps } from './index';

export function NumberGuessPhone({ priv, submit, disabled, canSubmit }: PhoneInputProps) {
  const p = priv as NumberGuessPrivate | null;
  const [picked, setPicked] = useState<number | null>(null);
  if (!p) return null;
  if (p.myGuess !== null) {
    return (
      <div className="center">
        <p className="big">You guessed {p.myGuess}</p>
        <p className="muted">Waiting for everyone else…</p>
      </div>
    );
  }
  if (!canSubmit) return <p className="muted">Waiting…</p>;
  const nums = Array.from({ length: p.max - p.min + 1 }, (_, i) => p.min + i);
  return (
    <div>
      <p>Pick a number. Your answer is final.</p>
      <div className="num-grid">
        {nums.map((n) => (
          <button
            key={n}
            className={`num ${picked === n ? 'picked' : ''}`}
            disabled={disabled}
            onClick={() => setPicked(n)}
            data-testid={`guess-${n}`}
          >
            {n}
          </button>
        ))}
      </div>
      <button
        className="btn primary wide"
        disabled={disabled || picked === null}
        onClick={() => picked !== null && submit({ guess: picked })}
        data-testid="submit-guess"
      >
        {picked === null ? 'Pick a number' : `Submit ${picked}`}
      </button>
    </div>
  );
}

export function NumberGuessResults({ details, state }: { details: unknown; state: PublicState }) {
  const d = details as NumberGuessResult;
  const name = (id: string) => state.players.find((p) => p.id === id)?.name ?? id;
  return (
    <div className="results">
      <p className="big" data-testid="target">
        Target: {d.target}
      </p>
      <table>
        <thead>
          <tr>
            <th>Team</th>
            <th>Guesses</th>
            <th>Avg. distance</th>
          </tr>
        </thead>
        <tbody>
          {state.teams.map((t) => (
            <tr key={t.id} className={d.winners.includes(t.id) ? 'winner' : ''}>
              <td>
                <span className="swatch" style={{ background: t.color }} /> {t.name}
                {d.winners.includes(t.id) && ' 🏆'}
              </td>
              <td>
                {state.players
                  .filter((p) => p.teamId === t.id)
                  .map((p) => `${name(p.id)}: ${d.guesses[p.id] ?? '—'}`)
                  .join(', ')}
              </td>
              <td>{Number.isInteger(d.teamScores[t.id]) ? d.teamScores[t.id] : d.teamScores[t.id].toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.winners.length === 0 && <p className="muted">Nobody answered, so no coins were awarded.</p>}
    </div>
  );
}
