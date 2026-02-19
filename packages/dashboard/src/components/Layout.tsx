import { Outlet, Link } from 'react-router-dom';
import { useMsal } from '@azure/msal-react';

export function Layout() {
  const { instance, accounts } = useMsal();
  const userName = accounts[0]?.name ?? 'User';

  const handleLogout = () => {
    instance.logoutRedirect();
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <nav style={{ width: 220, padding: 16, borderRight: '1px solid #ddd' }}>
        <h2 style={{ fontSize: 14, marginBottom: 16 }}>IT Agents</h2>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          <li><Link to="/">Overview</Link></li>
          <li><Link to="/agents">Agents</Link></li>
          <li><Link to="/approvals">Aprobaciones</Link></li>
        </ul>
      </nav>
      <div style={{ flex: 1 }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 16px', borderBottom: '1px solid #ddd' }}>
          <span>{userName}</span>
          <button onClick={handleLogout}>Logout</button>
        </header>
        <main style={{ padding: 16 }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
