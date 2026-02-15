import type pg from 'pg';
import {
  createPromptTemplate,
  findPromptTemplateById,
  listPromptTemplates,
  updatePromptTemplate,
  deletePromptTemplate,
} from '../repositories/prompt-template-repository.js';
import type {
  PromptTemplateRow,
  CreatePromptTemplateData,
  ListPromptTemplatesOptions,
} from '../repositories/prompt-template-repository.js';
import { validatePlaceholders, renderTemplate } from '../utils/template-renderer.js';
import type { TemplateParameter } from '../utils/template-renderer.js';
import { checkPromptInjection } from '../utils/prompt-injection-guard.js';

export interface PromptTemplateServiceDeps {
  pool: pg.Pool;
  logger: { info: Function; error: Function; warn: Function };
}

export interface ExecuteTemplateServiceDeps extends PromptTemplateServiceDeps {
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
}

export interface CreateTemplateInput {
  tenantId: string;
  name: string;
  description?: string;
  prompt: string;
  mode?: 'prompt' | 'strict';
  parameters?: TemplateParameter[];
  timeoutSeconds?: number;
  category?: string;
}

type ServiceResult<T> = { error?: string; message?: string } & T;

export async function createTemplate(
  deps: PromptTemplateServiceDeps,
  input: CreateTemplateInput,
): Promise<ServiceResult<{ template?: PromptTemplateRow }>> {
  // Validate placeholders match parameters
  const params = input.parameters ?? [];
  try {
    validatePlaceholders(input.prompt, params);
  } catch (err) {
    return { error: 'INVALID_TEMPLATE', message: (err as Error).message };
  }

  const client = await deps.pool.connect();
  try {
    const data: CreatePromptTemplateData = {
      tenant_id: input.tenantId,
      name: input.name,
      description: input.description,
      prompt: input.prompt,
      mode: input.mode,
      parameters: params,
      timeout_seconds: input.timeoutSeconds,
      category: input.category,
    };

    const template = await createPromptTemplate(client, data);
    deps.logger.info({ templateId: template.id }, 'Prompt template created');
    return { template };
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      return { error: 'DUPLICATE_NAME', message: 'A template with this name already exists in this tenant' };
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function getTemplate(
  deps: PromptTemplateServiceDeps,
  templateId: string,
): Promise<PromptTemplateRow | null> {
  const client = await deps.pool.connect();
  try {
    return await findPromptTemplateById(client, templateId);
  } finally {
    client.release();
  }
}

export async function listTemplates(
  deps: PromptTemplateServiceDeps,
  options: ListPromptTemplatesOptions,
): Promise<{ rows: PromptTemplateRow[]; total: number }> {
  const client = await deps.pool.connect();
  try {
    return await listPromptTemplates(client, options);
  } finally {
    client.release();
  }
}

export async function updateTemplate(
  deps: PromptTemplateServiceDeps,
  templateId: string,
  data: Partial<Pick<PromptTemplateRow, 'name' | 'description' | 'prompt' | 'mode' | 'parameters' | 'timeout_seconds' | 'category'>>,
): Promise<ServiceResult<{ template?: PromptTemplateRow }>> {
  const client = await deps.pool.connect();
  try {
    const existing = await findPromptTemplateById(client, templateId);
    if (!existing) {
      return { error: 'NOT_FOUND', message: 'Template not found' };
    }

    // Validate placeholders if prompt or parameters change
    if (data.prompt || data.parameters) {
      const prompt = data.prompt ?? existing.prompt;
      const params = (data.parameters ?? existing.parameters) as TemplateParameter[];
      try {
        validatePlaceholders(prompt, params);
      } catch (err) {
        return { error: 'INVALID_TEMPLATE', message: (err as Error).message };
      }
    }

    const template = await updatePromptTemplate(client, templateId, data);
    return { template: template ?? undefined };
  } finally {
    client.release();
  }
}

export async function deleteTemplate(
  deps: PromptTemplateServiceDeps,
  templateId: string,
): Promise<ServiceResult<{ deleted?: boolean }>> {
  const client = await deps.pool.connect();
  try {
    const existing = await findPromptTemplateById(client, templateId);
    if (!existing) {
      return { error: 'NOT_FOUND', message: 'Template not found' };
    }
    if (existing.is_system) {
      return { error: 'SYSTEM_TEMPLATE', message: 'System templates cannot be deleted' };
    }

    const deleted = await deletePromptTemplate(client, templateId);
    return { deleted };
  } finally {
    client.release();
  }
}

export interface ExecuteTemplateInput {
  templateId: string;
  tenantId: string;
  agentId?: string;
  agentIds?: string[];
  parameters: Record<string, string>;
}

export async function executeTemplate(
  deps: ExecuteTemplateServiceDeps,
  input: ExecuteTemplateInput,
): Promise<ServiceResult<{ commandId?: string; commandIds?: string[] }>> {
  const client = await deps.pool.connect();
  try {
    const template = await findPromptTemplateById(client, input.templateId);
    if (!template) {
      return { error: 'NOT_FOUND', message: 'Template not found' };
    }

    // Check prompt injection on all parameter values BEFORE rendering
    for (const [, value] of Object.entries(input.parameters)) {
      const injectionResult = checkPromptInjection(value);
      if (injectionResult) {
        return { error: 'PROMPT_INJECTION', message: injectionResult };
      }
    }

    // Render the template
    let renderedPrompt: string;
    try {
      renderedPrompt = renderTemplate(
        template.prompt,
        template.parameters as TemplateParameter[],
        input.parameters,
      );
    } catch (err) {
      return { error: 'INVALID_PARAMETERS', message: (err as Error).message };
    }

    const agentIds = input.agentIds ?? (input.agentId ? [input.agentId] : []);
    const commandIds: string[] = [];

    for (const agentId of agentIds) {
      try {
        await deps.publishToServiceBus('agent-commands', {
          agent_id: agentId,
          tenant_id: input.tenantId,
          prompt: renderedPrompt,
          mode: template.mode,
          timeout_seconds: template.timeout_seconds,
          template_id: template.id,
        });
        commandIds.push(`cmd-${agentId}`);
      } catch (error) {
        deps.logger.error({ agentId, error: (error as Error).message }, 'Failed to publish template execution');
      }
    }

    if (agentIds.length === 1) {
      return { commandId: commandIds[0] };
    }
    return { commandIds };
  } finally {
    client.release();
  }
}

interface SeedTemplate {
  name: string;
  description: string;
  prompt: string;
  mode: 'prompt' | 'strict';
  parameters: TemplateParameter[];
  timeout_seconds: number;
  category: string;
  is_system: true;
}

export function getSeedTemplates(): SeedTemplate[] {
  return [
    {
      name: 'Verificar espacio en disco',
      description: 'Verifica el espacio en disco y reporta particiones con uso alto',
      prompt: 'Verifica el espacio en disco y reporta las particiones con mas del {{threshold}}% de uso. Incluye el espacio total, usado y disponible de cada particion.',
      mode: 'strict',
      parameters: [
        { name: 'threshold', description: 'Porcentaje umbral de uso', required: true, default_value: '80', validation: '^[0-9]{1,2}$' },
      ],
      timeout_seconds: 60,
      category: 'monitoring',
      is_system: true,
    },
    {
      name: 'Reiniciar servicio',
      description: 'Reinicia un servicio del sistema y verifica su estado',
      prompt: 'Reinicia el servicio {{service_name}} en este servidor. Verifica que arranca correctamente y reporta el estado final incluyendo el PID y tiempo de actividad.',
      mode: 'strict',
      parameters: [
        { name: 'service_name', description: 'Nombre del servicio a reiniciar', required: true, validation: '^[a-zA-Z0-9_.-]+$' },
      ],
      timeout_seconds: 120,
      category: 'maintenance',
      is_system: true,
    },
    {
      name: 'Analizar logs',
      description: 'Muestra y analiza los ultimos registros de un log',
      prompt: 'Muestra los ultimos {{lines}} registros del log en {{log_path}}. Resume los errores encontrados, agrupa por tipo y sugiere posibles causas.',
      mode: 'prompt',
      parameters: [
        { name: 'lines', description: 'Numero de lineas a mostrar', required: true, default_value: '100', validation: '^[0-9]+$' },
        { name: 'log_path', description: 'Ruta al fichero de log', required: true, validation: '^[a-zA-Z0-9/_.-]+$' },
      ],
      timeout_seconds: 180,
      category: 'diagnostics',
      is_system: true,
    },
    {
      name: 'Verificar uso de memoria',
      description: 'Analiza el uso de memoria del sistema y los procesos principales',
      prompt: 'Analiza el uso de memoria del sistema. Reporta la memoria total, usada y disponible. Lista los 5 procesos que mas memoria consumen.',
      mode: 'strict',
      parameters: [],
      timeout_seconds: 60,
      category: 'monitoring',
      is_system: true,
    },
    {
      name: 'Diagnostico de conectividad',
      description: 'Verifica la conectividad de red hacia un destino',
      prompt: 'Verifica la conectividad de red hacia {{target}}. Realiza ping, verifica resolucion DNS y comprueba si el puerto {{port}} esta accesible. Resume el estado de la conectividad.',
      mode: 'prompt',
      parameters: [
        { name: 'target', description: 'Host o IP destino', required: true, validation: '^[a-zA-Z0-9._-]+$' },
        { name: 'port', description: 'Puerto a verificar', required: true, default_value: '443', validation: '^[0-9]{1,5}$' },
      ],
      timeout_seconds: 120,
      category: 'diagnostics',
      is_system: true,
    },
  ];
}
