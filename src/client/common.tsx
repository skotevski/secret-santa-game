import type { ReactNode } from 'react';
import type { PublicState } from '../shared/types';
import type { ConnStatus } from './connection';

export function StatusPill({ status }: { status: ConnStatus }) {
  const label = status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…';
  return (
    <span className={`pill ${status === 'connected' ? 'ok' : 'bad'}`} data-testid="conn-status">
      {label}
    </span>
  );
}

export function EndedScreen({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ended" data-testid="ended">
      <h1>{title}</h1>
      <p>{children}</p>
    </div>
  );
}

export function Standings({ s }: { s: PublicState }) {
  return (
    <ol className="standings" data-testid="standings">
      {s.standings?.map((st) => {
        const t = s.teams.find((x) => x.id === st.teamId)!;
        return (
          <li key={st.teamId} data-testid={`standing-${st.teamId}`}>
            <span className="place">#{st.place}</span>
            <span className="swatch" style={{ background: t.color }} /> {t.name}: ★ {st.stars}, {st.coins} coins
          </li>
        );
      })}
    </ol>
  );
}
