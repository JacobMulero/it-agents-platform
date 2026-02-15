import type { TaskMode, TaskModel } from '@it-agents/shared';

export interface PromptInput {
  prompt: string;
  mode: TaskMode;
  model: TaskModel;
}

export interface PromptContext {
  fullPrompt: string;
  model: TaskModel;
}

const MODE_RESTRICTIONS: Record<TaskMode, string> = {
  analysis:
    'RESTRICCION: Solo lectura. No modifiques archivos, no ejecutes comandos que alteren el estado del sistema. Usa solo comandos informativos (ls, cat, df, free, ps, etc.)',
  action:
    'RESTRICCION: Puedes leer y escribir archivos. Puedes ejecutar comandos que modifiquen el sistema, pero evita acciones destructivas (rm -rf, format, drop, etc.)',
  maintenance:
    'Puedes realizar acciones de mantenimiento. Para acciones destructivas (eliminar archivos, reiniciar servicios, detener procesos), marca la accion como PENDIENTE_APROBACION en tu respuesta en lugar de ejecutarla directamente.',
};

const RESPONSE_FORMAT = `Responde SIEMPRE en JSON con esta estructura exacta:
{
  "summary": "Resumen breve del resultado",
  "findings": [{ "item": "nombre", "detail": "descripcion" }],
  "actions_taken": ["accion realizada 1"],
  "recommendations": ["recomendacion 1"]
}`;

export function buildPromptContext(input: PromptInput): PromptContext {
  const sections = [
    input.prompt,
    '',
    MODE_RESTRICTIONS[input.mode],
    '',
    RESPONSE_FORMAT,
  ];

  return {
    fullPrompt: sections.join('\n'),
    model: input.model,
  };
}
