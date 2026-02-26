import { useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAppMsal } from '../auth/MsalContext.js';
import { useGroupFilter } from '../contexts/GroupFilterContext.js';
import { GlobalSearchBar } from './search/GlobalSearchBar.js';
import { useIsMobile } from '../hooks/useIsMobile.js';
import { OfflineBanner } from './shared/OfflineBanner.js';
import { useOfflineSync } from '../hooks/useOfflineSync.js';

const NAV_ITEMS = [
  { label: 'Overview', path: '/' },
  { label: 'Agents', path: '/agents' },
  { label: 'Commands', path: '/commands' },
  { label: 'Tasks', path: '/tasks' },
  { label: 'Approvals', path: '/approvals' },
  { label: 'Operaciones', path: '/operations' },
  { label: 'Consumo', path: '/usage' },
  { label: 'Vulnerabilidades', path: '/vulnerabilities' },
  { label: 'Settings', path: '/settings' },
];

const MOBILE_NAV_ITEMS = [
  { label: 'Overview', path: '/' },
  { label: 'Agents', path: '/agents' },
  { label: 'Approvals', path: '/approvals' },
  { label: 'Search', path: '/search' },
  { label: 'Settings', path: '/settings' },
];

export function Layout() {
  useOfflineSync();
  const { instance, accounts } = useAppMsal();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const userName = accounts[0]?.name ?? 'User';
  const { groups, selectedGroup, setSelectedGroup, loading, error } = useGroupFilter();

  const handleLogout = () => {
    instance.logoutRedirect();
  };

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  const renderNavItems = (items: typeof NAV_ITEMS, onItemClick?: () => void) => (
    <ul className="space-y-1">
      {items.map((item) => (
        <li key={item.path}>
          <Link
            to={item.path}
            onClick={onItemClick}
            className={`block px-3 py-2 rounded-md text-sm transition-colors ${
              isActive(item.path)
                ? 'bg-slate-800 text-slate-100 font-medium'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
            }`}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );

  if (isMobile) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-4 py-3 backdrop-blur">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setMobileNavOpen(true)}
            className="text-slate-300"
          >
            ☰
          </button>
          <span className="text-sm font-semibold">IT Agents</span>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs text-slate-400"
          >
            Logout
          </button>
        </header>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-30 bg-black/50" onClick={() => setMobileNavOpen(false)}>
            <nav
              className="absolute left-0 top-0 h-full w-64 bg-slate-900 border-r border-slate-800 p-4 space-y-4"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-100">Menu</span>
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => setMobileNavOpen(false)}
                  className="text-slate-400"
                >
                  ✕
                </button>
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wide text-slate-400 mb-1">
                  Grupo
                </label>
                <select
                  className="w-full bg-slate-800 text-slate-200 text-sm rounded-md px-2 py-1 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-500"
                  value={selectedGroup ?? ''}
                  onChange={(event) => setSelectedGroup(event.target.value || null)}
                  disabled={loading}
                >
                  <option value="">Todos</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.name}>{group.name}</option>
                  ))}
                </select>
                {error && (
                  <p className="mt-1 text-xs text-rose-400">{error}</p>
                )}
              </div>
              {renderNavItems(NAV_ITEMS, () => setMobileNavOpen(false))}
            </nav>
          </div>
        )}

        <div className="px-4 pt-4">
          <GlobalSearchBar />
        </div>

        <main className="flex-1 p-4 pb-24 space-y-4 overflow-auto">
          <OfflineBanner />
          <Outlet />
        </main>

        <nav data-testid="bottom-nav" className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-800 bg-slate-950/95 backdrop-blur">
          <ul className="flex items-center justify-around px-2 py-2 text-xs">
            {MOBILE_NAV_ITEMS.map((item) => (
              <li key={item.path}>
                <Link
                  to={item.path}
                  className={`px-2 py-2 rounded-md ${isActive(item.path) ? 'text-sky-300' : 'text-slate-400'}`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <nav className="w-56 bg-slate-900 border-r border-slate-700 flex flex-col">
        <div className="p-4 border-b border-slate-700 space-y-3">
          <h2 className="text-sm font-bold text-slate-100 tracking-wide uppercase">
            IT Agents
          </h2>
          <div>
            <label className="block text-[11px] uppercase tracking-wide text-slate-400 mb-1">
              Grupo
            </label>
            <select
              className="w-full bg-slate-800 text-slate-200 text-sm rounded-md px-2 py-1 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-500"
              value={selectedGroup ?? ''}
              onChange={(event) => setSelectedGroup(event.target.value || null)}
              disabled={loading}
            >
              <option value="">Todos</option>
              {groups.map((group) => (
                <option key={group.id} value={group.name}>{group.name}</option>
              ))}
            </select>
            {error && (
              <p className="mt-1 text-xs text-rose-400">{error}</p>
            )}
          </div>
        </div>
        <div className="flex-1 p-2">
          {renderNavItems(NAV_ITEMS)}
        </div>
        <div className="mt-auto p-4 border-t border-slate-700">
          <p className="text-sm text-slate-300 mb-2">{userName}</p>
          <button
            onClick={handleLogout}
            className="text-sm text-slate-400 hover:text-slate-100 transition-colors"
          >
            Logout
          </button>
        </div>
      </nav>
      <div className="flex-1 flex flex-col">
        <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/80 backdrop-blur px-6 py-3">
          <GlobalSearchBar />
        </header>
        <main className="flex-1 p-6 overflow-auto space-y-4">
          <OfflineBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
