export type PhoneTab = 'play' | 'board' | 'items';

/**
 * Bottom tab bar shown on phones once the match has started. Big thumb targets, three tabs.
 * `Play` carries a badge whenever an action is waiting there, so switching to Board or Items never
 * costs you a missed turn. Existing e2e tests never touch this bar: Play is the default tab and its
 * `data-testid`s are unchanged, so `roll`/`end-turn`/`buy-star`/etc. keep working exactly as before.
 */
export function PhoneTabs({ tab, onChange, playBadge }: { tab: PhoneTab; onChange: (t: PhoneTab) => void; playBadge: boolean }) {
  const item = (id: PhoneTab, label: string, icon: string, badge?: boolean) => (
    <button
      key={id}
      className={`phone-tab${tab === id ? ' active' : ''}`}
      onClick={() => onChange(id)}
      data-testid={`tab-${id}`}
      aria-current={tab === id}
    >
      <span className="phone-tab-icon">
        {icon}
        {badge && <span className="phone-tab-badge" data-testid="tab-play-badge" />}
      </span>
      <span className="phone-tab-label">{label}</span>
    </button>
  );
  return (
    <nav className="phone-tabs" data-testid="phone-tabs">
      {item('play', 'Play', '\u{1F3AE}', playBadge)}
      {item('board', 'Board', '\u{1F5FA}️')}
      {item('items', 'Items', '\u{1F392}')}
    </nav>
  );
}
