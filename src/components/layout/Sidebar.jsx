import { NavLink } from 'react-router-dom';
import Icon from '../Icons';
import Logo from '../Logo';
import { NAV_ITEMS } from './navConfig';
import { CountrySelect, LanguageSelect, NotificationsMenu, UserMenu } from './HeaderControls';
import { useApp } from '../../context/AppContext';

function NavItems({ collapsed, onNavigate }) {
  const { toast } = useApp();
  return (
    <ul className="dx-nav list-unstyled mb-0">
      {NAV_ITEMS.map((item) => (
        <li key={item.label}>
          {item.path ? (
            <NavLink
              to={item.path}
              className={({ isActive }) => `dx-nav-link ${isActive ? 'active' : ''}`}
              title={collapsed ? item.label : undefined}
              onClick={onNavigate}
            >
              <Icon name={item.icon} className="dx-nav-icon" />
              <span className="dx-nav-text">{item.label}</span>
            </NavLink>
          ) : (
            <a
              href="#"
              className="dx-nav-link"
              title={collapsed ? item.label : undefined}
              onClick={(e) => {
                e.preventDefault();
                toast('info', `${item.label} is not available yet.`, { timeout: 2500 });
              }}
            >
              <Icon name={item.icon} className="dx-nav-icon" />
              <span className="dx-nav-text">{item.label}</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }) {
  return (
    <>
      {/* Desktop drawer */}
      <aside className={`dx-sidebar dx-only-desktop ${collapsed ? 'collapsed' : ''}`} aria-label="Main navigation">
        <div className="dx-sidebar-logo">
          <a href="#/admin/surveys" className="dx-logo-link" aria-label="DataXing home">
            <Logo compact={collapsed} />
          </a>
        </div>
        <div className="dx-sidebar-wrapper">
          <NavItems collapsed={collapsed} />
        </div>
        <button
          type="button"
          className="dx-sidebar-toggle"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? '›' : '‹'}
        </button>
      </aside>

      {/* Mobile drawer (slides in from the right, like the reference) */}
      <div className={`dx-mobile-backdrop dx-only-mobile ${mobileOpen ? 'show' : ''}`} onClick={onMobileClose} />
      <aside
        className={`dx-sidebar dx-sidebar-mobile dx-only-mobile ${mobileOpen ? 'open' : ''}`}
        aria-label="Main navigation"
        aria-hidden={!mobileOpen}
      >
        <div className="dx-sidebar-logo">
          <a href="#/admin/surveys" className="dx-logo-link" aria-label="DataXing home" onClick={onMobileClose}>
            <Logo />
          </a>
        </div>
        <div className="dx-sidebar-wrapper">
          <div className="dx-mobile-controls">
            <CountrySelect />
            <LanguageSelect />
            <NotificationsMenu withLabel />
            <UserMenu withLabel />
          </div>
          <NavItems onNavigate={onMobileClose} />
        </div>
      </aside>
    </>
  );
}
