import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { AuthGuard } from '../auth/AuthGuard.js';
import { Layout } from '../components/Layout.js';
import { RealtimeProvider } from '../realtime/RealtimeProvider.js';
import { GroupFilterProvider } from '../contexts/GroupFilterContext.js';
import { HomePage } from '../pages/home/HomePage.js';
import { LoginPage } from '../pages/LoginPage.js';
import { AgentsListPage } from '../pages/agents/AgentsListPage.js';
import { AgentDetailPage } from '../pages/agents/AgentDetailPage.js';
import { CommandsPage } from '../pages/commands/CommandsPage.js';
import { ScheduledTasksPage } from '../pages/ScheduledTasks/index.js';
import { ApprovalsPage } from '../pages/approvals/ApprovalsPage.js';
import { OperationsPage } from '../pages/operations/OperationsPage.js';
import { TenantUsagePage } from '../pages/usage/TenantUsagePage.js';
import { VulnerabilitiesPage } from '../pages/vulnerabilities/index.js';
import { DiagnosticPageWrapper } from '../pages/diagnostics/DiagnosticPageWrapper.js';
import { UsersPageWrapper } from '../pages/settings/UsersPageWrapper.js';
import { SettingsPageWrapper } from '../pages/settings/SettingsPageWrapper.js';
import { GlobalSearchPage } from '../pages/search/GlobalSearchPage.js';

const routes: RouteObject[] = [
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: (
      <AuthGuard>
        <RealtimeProvider>
          <GroupFilterProvider>
            <Layout />
          </GroupFilterProvider>
        </RealtimeProvider>
      </AuthGuard>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: 'agents', element: <AgentsListPage /> },
      { path: 'agents/:id', element: <AgentDetailPage /> },
      { path: 'commands', element: <CommandsPage /> },
      { path: 'tasks', element: <ScheduledTasksPage /> },
      { path: 'approvals', element: <ApprovalsPage /> },
      { path: 'operations', element: <OperationsPage /> },
      { path: 'usage', element: <TenantUsagePage /> },
      { path: 'vulnerabilities', element: <VulnerabilitiesPage /> },
      { path: 'agents/:id/diagnostics', element: <DiagnosticPageWrapper /> },
      { path: 'settings', element: <SettingsPageWrapper /> },
      { path: 'settings/users', element: <UsersPageWrapper /> },
      { path: 'search', element: <GlobalSearchPage /> },
    ],
  },
];

export const router: ReturnType<typeof createBrowserRouter> = createBrowserRouter(routes);
