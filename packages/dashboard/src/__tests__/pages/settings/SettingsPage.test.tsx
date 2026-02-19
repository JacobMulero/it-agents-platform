import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { SettingsPage } from '../../../pages/settings/SettingsPage.js';

afterEach(cleanup);

const defaultSettings = {
  general: { name: 'Acme Corp', tenant_id: 'tenant-1', created_at: '2026-01-01' },
  approval_policy: { mode: 'always-ask' as const, allowlist: [] },
  retention: { days: 30 },
  alerts: { cpu_threshold: 90, memory_threshold: 90, disk_threshold: 85 },
};

describe('SettingsPage', () => {
  it('should render sidebar with all sections', () => {
    render(<SettingsPage settings={defaultSettings} onSave={() => {}} />);

    // Sidebar navigation buttons
    const nav = screen.getAllByRole('button');
    const labels = nav.map((b) => b.textContent);
    expect(labels).toContain('General');
    expect(labels).toContain('Approval');
    expect(labels).toContain('Retention');
    expect(labels).toContain('Alerts');
  });

  it('should show General section by default', () => {
    render(<SettingsPage settings={defaultSettings} onSave={() => {}} />);

    expect(screen.getByText('Acme Corp')).toBeDefined();
    expect(screen.getByText('tenant-1')).toBeDefined();
  });

  it('should switch section when clicking sidebar item', () => {
    render(<SettingsPage settings={defaultSettings} onSave={() => {}} />);

    // Click Retention in sidebar
    const retentionButton = screen.getAllByRole('button').find((b) => b.textContent === 'Retention');
    fireEvent.click(retentionButton!);

    expect(screen.getByLabelText(/retention/i)).toBeDefined();
  });
});
