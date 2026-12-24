import { NavLink } from 'react-router-dom';

// Horizontal, route-driven tab bar. Each item: { to, label, count?, dot?: 'warning'|'danger', end?, disabled?, disabledTitle? }.
// A disabled tab is shown greyed out and cannot be opened.
export function RouteTabs({ items, label = 'Sections' }) {
  return (
    <nav className="dx-tabs" aria-label={label}>
      <ul className="dx-tabs-list" role="tablist">
        {items.map((t) => (
          <li key={t.to} role="presentation">
            {t.disabled ? (
              <span role="tab" aria-disabled="true" className="dx-tab dx-tab-disabled" title={t.disabledTitle}>
                {t.label}
              </span>
            ) : (
            <NavLink to={t.to} end={t.end} role="tab" className={({ isActive }) => `dx-tab ${isActive ? 'active' : ''}`}>
              {t.label}
              {t.count !== undefined && t.count !== null ? <span className="dx-tab-count">{t.count}</span> : null}
              {t.dot ? <span className={`dx-tab-dot dx-tab-dot-${t.dot}`} title={t.dotTitle} aria-label={t.dotTitle} /> : null}
            </NavLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

// State-driven variant (e.g. list lifecycle tabs). Each item: { value, label, count?, dot?, dotTitle? }.
export function ButtonTabs({ items, value, onChange, label = 'Filter' }) {
  return (
    <nav className="dx-tabs" aria-label={label}>
      <ul className="dx-tabs-list" role="tablist">
        {items.map((t) => (
          <li key={t.value} role="presentation">
            <button
              type="button"
              role="tab"
              aria-selected={value === t.value}
              className={`dx-tab ${value === t.value ? 'active' : ''}`}
              onClick={() => onChange(t.value)}
            >
              {t.label}
              {t.count !== undefined ? <span className="dx-tab-count">{t.count}</span> : null}
              {t.dot ? <span className={`dx-tab-dot dx-tab-dot-${t.dot}`} title={t.dotTitle} aria-label={t.dotTitle} /> : null}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
