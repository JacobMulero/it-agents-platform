import { Outlet, Link, useLocation } from 'react-router-dom';
import { useMsal } from '@azure/msal-react';
import { useGroupFilter } from '../contexts/GroupFilterContext.js';
import { GlobalSearchBar } from './search/GlobalSearchBar.js';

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

export function Layout() {
  const { instance, accounts } = useMsal();
  const location = useLocation();
  const userName = accounts[0]?.name ?? 'User';
  const { groups, selectedGroup, setSelectedGroup, loading, error } = useGroupFilter();

  const handleLogout = () => {
    instance.logoutRedirect();
  };

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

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
        <ul className="flex-1 p-2 space-y-1">
          {NAV_ITEMS.map((item) => (
            <li key={item.path}>
              <Link
                to={item.path}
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
        <main className="flex-1 p-6 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
