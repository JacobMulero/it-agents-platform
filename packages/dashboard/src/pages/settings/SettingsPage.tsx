import { useState } from 'react';
import { ApprovalSettingsSection } from './ApprovalSettingsSection.js';
import { RetentionSettingsSection } from './RetentionSettingsSection.js';
import { AlertSettingsSection } from './AlertSettingsSection.js';
import { AiProviderSettingsSection, type AiProviderConfig } from './AiProviderSettingsSection.js';
import { NotificationSettingsSection } from './NotificationSettingsSection.js';

type Section = 'general' | 'approval' | 'retention' | 'alerts' | 'ai-provider' | 'notifications';

interface Settings {
  general: { name: string; tenant_id: string; created_at: string };
  approval_policy: { mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous'; allowlist: string[] };
  retention: { days: number };
  alerts: { cpu_threshold: number; memory_threshold: number; disk_threshold: number };
  ai_provider?: AiProviderConfig | null;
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
  { key: 'ai-provider', label: 'AI Provider' },
  { key: 'notifications', label: 'Notifications' },
];

export function SettingsPage({ settings, onSave }: SettingsPageProps) {
  const [activeSection, setActiveSection] = useState<Section>('general');

  return (
    <div className="flex gap-6">
      <nav>
        <ul className="space-y-1">
          {SECTIONS.map((s) => (
            <li key={s.key}>
              <button
                onClick={() => setActiveSection(s.key)}
                className={`block w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                  activeSection === s.key
                    ? 'bg-slate-800 text-slate-100 font-medium'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="flex-1">
        {activeSection === 'general' && (
          <div>
            <h2 className="text-xl font-bold text-slate-100 mb-4">General</h2>
            <dl>
              <div className="mb-2">
                <dt className="text-slate-400 inline">Tenant Name: </dt>
                <dd className="text-slate-200 inline">{settings.general.name}</dd>
              </div>
              <div className="mb-2">
                <dt className="text-slate-400 inline">Tenant ID: </dt>
                <dd className="text-slate-200 inline font-mono">{settings.general.tenant_id}</dd>
              </div>
              <div className="mb-2">
                <dt className="text-slate-400 inline">Created: </dt>
                <dd className="text-slate-200 inline">{settings.general.created_at}</dd>
              </div>
            </dl>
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

        {activeSection === 'ai-provider' && (
          <AiProviderSettingsSection
            config={settings.ai_provider ?? null}
            onSave={(config) => onSave('ai_provider', config)}
          />
        )}

        {activeSection === 'notifications' && (
          <NotificationSettingsSection />
        )}
      </main>
    </div>
  );
}
