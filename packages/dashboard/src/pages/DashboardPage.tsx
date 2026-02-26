import { useAppMsal } from '../auth/MsalContext.js';

export function DashboardPage() {
  const { accounts } = useAppMsal();
  const userName = accounts[0]?.name ?? 'User';

  return (
    <div>
      <h1>IT Agents Dashboard</h1>
      <p>Welcome, {userName}</p>
    </div>
  );
}
