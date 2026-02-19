import { SettingsPage } from './SettingsPage.js';

// Stateful wrapper - will connect to API hooks in future
export function SettingsPageWrapper() {
  const mockSettings = {
    general: { name: 'My Tenant', tenant_id: 'tenant-1', created_at: '2026-01-01' },
    approval_policy: { mode: 'always-ask' as const, allowlist: [] },
    retention: { days: 7 },
    alerts: { cpu_threshold: 90, memory_threshold: 90, disk_threshold: 85 },
  };

  return <SettingsPage settings={mockSettings} onSave={() => {}} />;
}
