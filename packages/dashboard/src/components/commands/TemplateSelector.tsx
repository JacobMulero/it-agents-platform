import { useState, useEffect } from 'react';
import { useApiClient } from '../../hooks/useApiClient.js';

export interface TemplateParameter {
  name: string;
  description: string;
  required: boolean;
  default_value?: string | null;
  validation?: string | null;
}

export interface TemplateItem {
  id: string;
  name: string;
  description: string | null;
  prompt: string;
  mode: 'prompt' | 'strict';
  parameters: TemplateParameter[];
  timeout_seconds: number;
  category: string | null;
}

interface TemplateSelectorProps {
  onSelect: (template: TemplateItem, params: Record<string, string>) => void;
}

export function TemplateSelector({ onSelect }: TemplateSelectorProps) {
  const api = useApiClient();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [params, setParams] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get<{ data: TemplateItem[] }>('/templates')
      .then((res) => {
        if (!cancelled) {
          setTemplates(res.data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTemplates([]);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const selectedTemplate = templates.find((t) => t.id === selectedId) ?? null;

  function handleTemplateChange(id: string) {
    setSelectedId(id);
    const tpl = templates.find((t) => t.id === id);
    if (tpl) {
      const defaults: Record<string, string> = {};
      for (const p of tpl.parameters) {
        defaults[p.name] = p.default_value ?? '';
      }
      setParams(defaults);
    } else {
      setParams({});
    }
  }

  function handleParamChange(name: string, value: string) {
    setParams((prev) => ({ ...prev, [name]: value }));
  }

  function handleUse() {
    if (!selectedTemplate) return;
    onSelect(selectedTemplate, params);
  }

  const canUse =
    selectedTemplate !== null &&
    selectedTemplate.parameters
      .filter((p) => p.required)
      .every((p) => (params[p.name] ?? '').trim().length > 0);

  if (loading) {
    return (
      <p className="text-slate-400 text-sm py-4">Cargando templates...</p>
    );
  }

  if (templates.length === 0) {
    return (
      <p className="text-slate-500 text-sm py-4">No hay templates disponibles</p>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="text-sm text-slate-400 block mb-1">Template</label>
        <select
          value={selectedId}
          onChange={(e) => handleTemplateChange(e.target.value)}
          className="w-full bg-slate-900 border border-slate-600 text-slate-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">-- Selecciona un template --</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.category ? `[${t.category}] ` : ''}
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {selectedTemplate && (
        <>
          {selectedTemplate.description && (
            <p className="text-xs text-slate-500">{selectedTemplate.description}</p>
          )}

          <div className="flex gap-2 text-xs">
            <span className="bg-slate-700 text-slate-300 rounded px-2 py-0.5">
              modo: {selectedTemplate.mode}
            </span>
            <span className="bg-slate-700 text-slate-300 rounded px-2 py-0.5">
              timeout: {selectedTemplate.timeout_seconds}s
            </span>
          </div>

          {selectedTemplate.parameters.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400 font-medium uppercase tracking-wide">
                Parametros
              </p>
              {selectedTemplate.parameters.map((param) => (
                <div key={param.name}>
                  <label className="text-sm text-slate-400 block mb-1">
                    {param.name}
                    {param.required && (
                      <span className="text-red-400 ml-1">*</span>
                    )}
                    {param.description && (
                      <span className="text-slate-500 ml-2 text-xs font-normal">
                        {param.description}
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={params[param.name] ?? ''}
                    onChange={(e) => handleParamChange(param.name, e.target.value)}
                    required={param.required}
                    placeholder={param.default_value ?? ''}
                    className="w-full bg-slate-900 border border-slate-600 text-slate-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-600"
                  />
                </div>
              ))}
            </div>
          )}

          <button
            onClick={handleUse}
            disabled={!canUse}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-md px-5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed"
          >
            Usar template
          </button>
        </>
      )}
    </div>
  );
}
