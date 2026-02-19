import { createBrowserRouter } from 'react-router-dom';
import { AuthGuard } from '../auth/AuthGuard.js';
import { Layout } from '../components/Layout.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { LoginPage } from '../pages/LoginPage.js';
import { AgentsListPage } from '../pages/agents/AgentsListPage.js';
import { AgentDetailPage } from '../pages/agents/AgentDetailPage.js';
import { CommandsPage } from '../pages/commands/CommandsPage.js';

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: (
      <AuthGuard>
        <Layout />
      </AuthGuard>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'agents', element: <AgentsListPage /> },
      { path: 'agents/:id', element: <AgentDetailPage /> },
      { path: 'commands', element: <CommandsPage /> },
    ],
  },
]);
