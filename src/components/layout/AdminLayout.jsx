import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Icon from '../Icons';
import ErrorBoundary from '../ui/ErrorBoundary';
import BidReplyNotifier from '../../bidding/components/BidReplyNotifier';
import { CountrySelect, LanguageSelect, NotificationsMenu, UserMenu } from './HeaderControls';

const readCollapsed = () => {
  try {
    return localStorage.getItem('dx-sidebar-collapsed') === '1';
  } catch {
    return false;
  }
};

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setMobileOpen(false), [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setMobileOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('dx-sidebar-collapsed', c ? '0' : '1');
      } catch {
        // ignore
      }
      return !c;
    });
  };

  return (
    <div className={`dx-wrapper ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        collapsed={collapsed}
        onToggle={toggleCollapsed}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
      <div className="dx-main-panel">
        <header className="dx-header">
          <div className="dx-header-inner">
            <div className="dx-only-desktop-flex align-items-center dx-header-controls">
              <CountrySelect />
              <LanguageSelect />
              <NotificationsMenu />
              <UserMenu />
            </div>
            <button
              type="button"
              className="dx-icon-btn dx-only-mobile"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Icon name="menu" />
            </button>
          </div>
        </header>
        <main className="dx-content">
          <ErrorBoundary key={location.pathname.split('/').slice(0, 4).join('/')}>
            <Outlet />
          </ErrorBoundary>
        </main>
        <footer className="dx-footer">
          <a href="#" onClick={(e) => e.preventDefault()}>
            FAQ
          </a>
        </footer>
      </div>
      <BidReplyNotifier />
    </div>
  );
}
