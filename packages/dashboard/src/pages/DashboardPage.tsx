import { useMsal } from '@azure/msal-react';

export function DashboardPage() {
  const { accounts } = useMsal();
  const userName = accounts[0]?.name ?? 'User';

  return (
    <div>
      <h1>IT Agents Dashboard</h1>
      <p>Welcome, {userName}</p>
    </div>
  );
}
