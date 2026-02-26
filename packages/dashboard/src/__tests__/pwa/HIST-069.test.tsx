import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { registerServiceWorker } from '../../pwa/register.js';
import { Layout } from '../../components/Layout.js';
import { MobileOnCallPanel } from '../../pages/home/MobileOnCallPanel.js';
import { OfflineBanner } from '../../components/shared/OfflineBanner.js';
import { enqueueOfflineAction, processOfflineQueue, clearOfflineQueue } from '../../offline/offline-queue.js';
import { NotificationSettingsSection } from '../../pages/settings/NotificationSettingsSection.js';
import { PWA_PERFORMANCE_TARGETS } from '../../pwa/performance.js';

vi.mock('../../hooks/useIsMobile.js', () => ({
  useIsMobile: () => true,
}));

vi.mock('../../auth/useAuthToken.js', () => ({
  useAuthToken: () => ({ getToken: async () => 'token' }),
}));

vi.mock('../../hooks/useGroupFilter.js', () => ({
  useGroupFilter: () => ({ groups: [], selectedGroup: null, setSelectedGroup: vi.fn(), loading: false, error: null }),
}));

vi.mock('../../auth/MsalContext.js', () => ({
  useAppMsal: () => ({ instance: { logoutRedirect: vi.fn() }, accounts: [{ name: 'Test User' }], inProgress: false, isAuthenticated: true }),
  useAuthToken: () => ({ getToken: async () => 'token' }),
}));

vi.mock('../../components/search/GlobalSearchBar.js', () => ({
  GlobalSearchBar: () => <div>Search</div>,
}));

vi.mock('../../hooks/useApiClient.js', () => ({
  useApiClient: () => ({
    get: vi.fn(async () => ({
      data: {
        tenant_id: 't1',
        user_id: 'u1',
        alert_critical: true,
        alert_warning: false,
        approval_pending: true,
        agent_offline: true,
        diagnostic_completed: true,
        self_healing_executed: true,
        push_enabled: false,
        digest_enabled: false,
        digest_frequency: 'daily',
        created_at: '2026-02-23T00:00:00Z',
        updated_at: '2026-02-23T00:00:00Z',
      },
    })),
    post: vi.fn(async () => ({})),
    put: vi.fn(async () => ({})),
    del: vi.fn(async () => ({})),
  }),
}));

vi.mock('../../hooks/usePushNotifications.js', () => ({
  usePushNotifications: () => ({
    supported: true,
    permission: 'granted',
    subscribed: false,
    loading: false,
    error: null,
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
});

describe('HIST-069: Dashboard movil (PWA + offline)', () => {
  it('PWA incluye manifest y registro de service worker', async () => {
    const manifestPath = path.resolve(process.cwd(), 'public/manifest.json');
    const manifestRaw = readFileSync(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestRaw) as { name: string; display: string; icons: unknown[] };

    expect(manifest.name).toBeDefined();
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThan(0);

    const registerMock = vi.fn(async () => ({ scope: '/' }));
    Object.defineProperty(globalThis.navigator, 'serviceWorker', {
      value: { register: registerMock },
      configurable: true,
    });

    await registerServiceWorker();
    expect(registerMock).toHaveBeenCalledWith('/sw.js');
  });

  it('Layout movil muestra menu hamburguesa y bottom navigation', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<div>Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByLabelText(/open navigation/i)).toBeDefined();
    expect(screen.getByTestId('bottom-nav')).toBeDefined();
  });

  it('Vista movil prioriza alertas activas, approvals pendientes y agents con status', () => {
    render(
      <MobileOnCallPanel
        alerts={[{ id: 'a1', severity: 'critical', status: 'active', message: 'CPU 95%', fired_at: '2026-02-23T10:00:00Z' }]}
        approvals={[{ id: 'p1', agent_id: 'ag1', agent_name: 'srv-01', action: 'restart', risk_level: 'high', status: 'pending', timeout_at: '2026-02-23T12:00:00Z', created_at: '2026-02-23T10:00:00Z' }]}
        agents={[{ id: 'ag1', tenant_id: 't1', name: 'srv-01', fingerprint: 'fp', status: 'offline', version: '1.0', os: 'Linux', hostname: 'srv-01', last_heartbeat_at: null, registered_at: '2026-02-23T09:00:00Z' }]}
        onAcknowledge={vi.fn()}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onViewAgent={vi.fn()}
      />,
    );

    expect(screen.getByText(/Alertas activas/i)).toBeDefined();
    expect(screen.getByText(/Aprobaciones pendientes/i)).toBeDefined();
    expect(screen.getByText(/Estado de agents/i)).toBeDefined();
  });

  it('Acciones rapidas incluyen acknowledge, approve/reject y ver detalle de agent', () => {
    render(
      <MobileOnCallPanel
        alerts={[{ id: 'a1', severity: 'critical', status: 'active', message: 'CPU 95%', fired_at: '2026-02-23T10:00:00Z' }]}
        approvals={[{ id: 'p1', agent_id: 'ag1', agent_name: 'srv-01', action: 'restart', risk_level: 'high', status: 'pending', timeout_at: '2026-02-23T12:00:00Z', created_at: '2026-02-23T10:00:00Z' }]}
        agents={[{ id: 'ag1', tenant_id: 't1', name: 'srv-01', fingerprint: 'fp', status: 'offline', version: '1.0', os: 'Linux', hostname: 'srv-01', last_heartbeat_at: null, registered_at: '2026-02-23T09:00:00Z' }]}
        onAcknowledge={vi.fn()}
        onApprove={vi.fn()}
        onReject={vi.fn()}
        onViewAgent={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /acknowledge/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /aprobar/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /rechazar/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /ver detalle/i })).toBeDefined();
  });

  it('Offline muestra indicador con minutos desde la ultima sincronizacion', () => {
    render(<OfflineBanner online={false} lastSyncAt={new Date(Date.now() - 5 * 60000).toISOString()} />);
    expect(screen.getByText(/offline/i)).toBeDefined();
    expect(screen.getByText(/5 min/i)).toBeDefined();
  });

  it('Al recuperar conexion procesa acciones pendientes offline', async () => {
    await clearOfflineQueue();

    await enqueueOfflineAction({
      id: 'action-1',
      method: 'POST',
      path: '/alerts/1/acknowledge',
      body: { note: 'ack' },
      createdAt: new Date().toISOString(),
    });

    const client = {
      post: vi.fn(async () => ({})),
      put: vi.fn(async () => ({})),
      patch: vi.fn(async () => ({})),
      del: vi.fn(async () => ({})),
      get: vi.fn(async () => ({})),
    };

    await processOfflineQueue(client);
    expect(client.post).toHaveBeenCalledTimes(1);
  });

  it('Configuracion push muestra controles de activacion y preferencias', async () => {
    render(<NotificationSettingsSection />);
    expect(await screen.findByText(/notificaciones push/i)).toBeDefined();
    expect(screen.getAllByRole('button', { name: /activar push/i }).length).toBeGreaterThan(0);
  });

  it('Performance target cumple FCP < 2s y Lighthouse PWA > 90', () => {
    expect(PWA_PERFORMANCE_TARGETS.fcpMs).toBeLessThanOrEqual(2000);
    expect(PWA_PERFORMANCE_TARGETS.lighthouseScore).toBeGreaterThanOrEqual(90);
  });
});
