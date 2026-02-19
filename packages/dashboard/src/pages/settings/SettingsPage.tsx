import { useState } from 'react';
import { ApprovalSettingsSection } from './ApprovalSettingsSection.js';
import { RetentionSettingsSection } from './RetentionSettingsSection.js';
import { AlertSettingsSection } from './AlertSettingsSection.js';

type Section = 'general' | 'approval' | 'retention' | 'alerts';

interface Settings {
  general: { name: string; tenant_id: string; created_at: string };
  approval_policy: { mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous'; allowlist: string[] };
  retention: { days: number };
  alerts: { cpu_threshold: number; memory_threshold: number; disk_threshold: number };
}

interface SettingsPageProps {
  settings: Settings;
  onSave: (section: string, data: unknown) => void;
}

const SECTIONS: { key: Section; label: string }[] = [
  { key: 'general', label: 'General' },
  { key: 'approval', label: 'Approval' },
  { key: 'retention', label: 'Retention' },
  { key: 'alerts', label: 'Alerts' },
];

export function SettingsPage({ settings, onSave }: SettingsPageProps) {
  const [activeSection, setActiveSection] = useState<Section>('general');

  return (
    <div style={{ display: 'flex', gap: 24 }}>
      <nav>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {SECTIONS.map((s) => (
            <li key={s.key}>
              <button
                onClick={() => setActiveSection(s.key)}
                style={{ fontWeight: activeSection === s.key ? 'bold' : 'normal' }}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main style={{ flex: 1 }}>
        {activeSection === 'general' && (
          <div>
            <h2>General</h2>
            <p><strong>Tenant Name:</strong> {settings.general.name}</p>
            <p><strong>Tenant ID:</strong> {settings.general.tenant_id}</p>
            <p><strong>Created:</strong> {settings.general.created_at}</p>
          </div>
        )}

        {activeSection === 'approval' && (
          <ApprovalSettingsSection
            policy={settings.approval_policy}
            onSave={(policy) => onSave('approval_policy', policy)}
          />
        )}

        {activeSection === 'retention' && (
          <RetentionSettingsSection
            days={settings.retention.days}
            onSave={(days) => onSave('retention', { days })}
          />
        )}

        {activeSection === 'alerts' && (
          <AlertSettingsSection
            thresholds={settings.alerts}
            onSave={(thresholds) => onSave('alerts', thresholds)}
          />
        )}
      </main>
    </div>
  );
}
