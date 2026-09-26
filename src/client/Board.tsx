import type { PublicState } from '../shared/types';

export function Board({ state }: { state: PublicState }) {
  const { rules } = state;
  const teamColor = (id: string | null) => state.teams.find((t) => t.id === id)?.color ?? '#888';
  const active = state.turn?.activePlayerId;
  return (
    <div className="board" data-testid="board">
      {Array.from({ length: rules.boardSize }, (_, i) => {
        const angle = (i / rules.boardSize) * 2 * Math.PI - Math.PI / 2;
        const x = 50 + 40 * Math.cos(angle);
        const y = 50 + 40 * Math.sin(angle);
        const kind = i === rules.starSpace ? 'star' : rules.coinSpaces.includes(i) ? 'coin' : i === 0 ? 'start' : 'plain';
        const here = state.players.filter((p) => p.position === i);
        return (
          <div key={i} className={`space ${kind}`} style={{ left: `${x}%`, top: `${y}%` }} data-testid={`space-${i}`}>
            <div className="space-label">
              <b>{i}</b>{' '}
              {kind === 'star' ? `★ ${rules.starCost}c` : kind === 'coin' ? `+${rules.coinSpaceReward}c` : kind === 'start' ? 'Start' : ''}
            </div>
            <div className="pieces">
              {here.map((p) => (
                <span
                  key={p.id}
                  className={`piece ${p.id === active ? 'active' : ''} ${p.connected ? '' : 'offline'}`}
                  style={{ background: teamColor(p.teamId) }}
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        );
      })}
      <div className="board-center">
        {state.turn?.lastRoll ? <div className="die">{state.turn.lastRoll}</div> : null}
      </div>
    </div>
  );
}
