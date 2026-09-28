import type { PublicTeam } from '../../shared/types';

/**
 * Placeholder for a not-yet-built feature: nothing grants items yet (see `PublicTeam.items` and
 * `Item` in shared/types.ts), so this is the menu shell a future minigame or board space plugs
 * into. Shows the team's coins/stars for context since a phone flipped to this tab can't see them
 * on the Play header.
 */
export function ItemsTab({ team }: { team: PublicTeam | undefined }) {
  const items = team?.items ?? [];
  const slots = Math.max(3, items.length);
  return (
    <div className="items-tab" data-testid="items-tab">
      <h2>Items</h2>
      {team ? (
        <p className="muted small">
          Team {team.name}: ★ {team.stars} · {team.coins} coins
        </p>
      ) : (
        <p className="muted small">No team yet.</p>
      )}
      <div className="items-grid">
        {Array.from({ length: slots }, (_, i) => {
          const it = items[i];
          return (
            <div key={it?.id ?? `empty-${i}`} className={`item-slot${it ? ' filled' : ''}`} data-testid={`item-slot-${i}`}>
              {it ? (
                <>
                  <div className="item-name">{it.name}</div>
                  <div className="item-desc muted small">{it.description}</div>
                </>
              ) : (
                <div className="item-empty muted">Empty</div>
              )}
            </div>
          );
        })}
      </div>
      {items.length === 0 && <p className="muted small center">No items yet — find them on the board soon!</p>}
    </div>
  );
}
