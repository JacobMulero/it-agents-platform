import { useState } from 'react';
import { useApiClient } from '../../hooks/useApiClient.js';

export interface AiProviderConfig {
  provider: 'opencode' | 'pi-nano' | 'custom';
  url: string;
  api_key?: string;
  default_model: 'fast' | 'standard' | 'deep';
}

interface AiProviderSettingsSectionProps {
  config: AiProviderConfig | null;
  onSave: (config: AiProviderConfig) => void;
}

const DEFAULT_CONFIG: AiProviderConfig = {
  provider: 'opencode',
  url: '',
  api_key: '',
  default_model: 'standard',
};

const PROVIDERS: { value: AiProviderConfig['provider']; label: string }[] = [
  { value: 'opencode', label: 'OpenCode' },
  { value: 'pi-nano', label: 'Pi Nano' },
  { value: 'custom', label: 'Custom' },
];

const MODELS: { value: AiProviderConfig['default_model']; label: string; description: string }[] = [
  { value: 'fast', label: 'Fast', description: 'Quick responses, lower cost' },
  { value: 'standard', label: 'Standard', description: 'Balanced speed and quality' },
  { value: 'deep', label: 'Deep', description: 'Highest quality, slower responses' },
];

export function AiProviderSettingsSection({ config, onSave }: AiProviderSettingsSectionProps) {
  const api = useApiClient();
  const [values, setValues] = useState<AiProviderConfig>(config ?? DEFAULT_CONFIG);
  const [testStatus, setTestStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [testError, setTestError] = useState<string | null>(null);

  const update = <K extends keyof AiProviderConfig>(field: K, value: AiProviderConfig[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    onSave(values);
  };

  const handleTest = async () => {
    setTestStatus('loading');
    setTestError(null);
    try {
      await api.post('/tenant/settings/ai-provider/test', {});
      setTestStatus('ok');
    } catch (err) {
      setTestStatus('error');
      setTestError(err instanceof Error ? err.message : 'Connection test failed');
    }
  };

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">AI Provider</h2>
      <p className="text-slate-400 text-sm mb-6">
        Configure the AI runtime used by agents to execute prompts and tasks.
      </p>

      <div className="space-y-5">
        {/* Provider */}
        <div>
          <label htmlFor="ai-provider-select" className="block text-sm font-medium text-slate-300 mb-1">
            Provider
          </label>
          <select
            id="ai-provider-select"
            value={values.provider}
            onChange={(e) => update('provider', e.target.value as AiProviderConfig['provider'])}
            className="block w-full max-w-xs bg-slate-800 border border-slate-700 text-slate-100 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {/* URL */}
        <div>
          <label htmlFor="ai-provider-url" className="block text-sm font-medium text-slate-300 mb-1">
            URL
          </label>
          <input
            id="ai-provider-url"
            type="text"
            value={values.url}
            onChange={(e) => update('url', e.target.value)}
            placeholder="http://localhost:4000"
            className="block w-full max-w-md bg-slate-800 border border-slate-700 text-slate-100 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder:text-slate-500"
          />
        </div>

        {/* API Key */}
        <div>
          <label htmlFor="ai-provider-key" className="block text-sm font-medium text-slate-300 mb-1">
            API Key
            <span className="ml-1 text-slate-500 font-normal">(optional)</span>
          </label>
          <input
            id="ai-provider-key"
            type="password"
            value={values.api_key ?? ''}
            onChange={(e) => update('api_key', e.target.value)}
            placeholder="sk-..."
            autoComplete="new-password"
            className="block w-full max-w-md bg-slate-800 border border-slate-700 text-slate-100 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder:text-slate-500"
          />
        </div>

        {/* Default Model */}
        <div>
          <label htmlFor="ai-default-model" className="block text-sm font-medium text-slate-300 mb-1">
            Default Model
          </label>
          <select
            id="ai-default-model"
            value={values.default_model}
            onChange={(e) => update('default_model', e.target.value as AiProviderConfig['default_model'])}
            className="block w-full max-w-xs bg-slate-800 border border-slate-700 text-slate-100 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {MODELS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label} - {m.description}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={handleSave}
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Save Changes
        </button>
        <button
          onClick={() => void handleTest()}
          disabled={testStatus === 'loading'}
          className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-200 rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          {testStatus === 'loading' ? 'Testing...' : 'Test Connection'}
        </button>
      </div>

      {/* Test result */}
      {testStatus === 'ok' && (
        <p className="mt-3 text-sm text-green-400">Connection successful.</p>
      )}
      {testStatus === 'error' && (
        <p className="mt-3 text-sm text-red-400">{testError ?? 'Connection test failed.'}</p>
      )}
    </div>
  );
}
