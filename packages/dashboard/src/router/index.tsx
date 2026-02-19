import { createBrowserRouter } from 'react-router-dom';
import { AuthGuard } from '../auth/AuthGuard.js';
import { Layout } from '../components/Layout.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { LoginPage } from '../pages/LoginPage.js';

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
    ],
  },
]);
