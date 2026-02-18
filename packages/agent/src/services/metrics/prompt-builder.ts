import type { CustomCollectorConfig } from '@it-agents/shared';

const READ_ONLY_INSTRUCTION =
  'RESTRICCION: Solo ejecuta comandos de lectura. No modifiques nada en el sistema.';

const JSON_FORMAT_INSTRUCTION = 'Responde SIEMPRE en formato JSON válido.';

export function buildDiskPrompt(): string {
  return [
    'Recopila métricas de uso de disco del sistema.',
    'Para cada partición montada, obtén: path, total_bytes, used_bytes, free_bytes, percent_used.',
    'Si detectas anomalías (uso > 90%), inclúyelas en el campo "anomalies".',
    '',
    READ_ONLY_INSTRUCTION,
    '',
    JSON_FORMAT_INSTRUCTION,
    'Estructura de respuesta:',
    JSON.stringify(
      {
        disks: [
          {
            path: '/example',
            total_bytes: 0,
            used_bytes: 0,
            free_bytes: 0,
            percent_used: 0,
            anomalies: [],
          },
        ],
      },
      null,
      2,
    ),
  ].join('\n');
}

export function buildBatchPrompt(categories: string[]): string {
  const categoryList =
    categories.length > 0
      ? categories.map(c => `- ${c}`).join('\n')
      : '(ninguna categoría especificada)';

  return [
    'Recopila métricas del sistema para las siguientes categorías:',
    categoryList,
    '',
    'Para cada categoría, devuelve un objeto con las métricas relevantes.',
    '',
    READ_ONLY_INSTRUCTION,
    '',
    JSON_FORMAT_INSTRUCTION,
    'Devuelve un único objeto JSON con una clave por cada categoría solicitada.',
  ].join('\n');
}

export function buildCustomPrompt(config: CustomCollectorConfig): string {
  return [
    config.prompt,
    '',
    READ_ONLY_INSTRUCTION,
    '',
    JSON_FORMAT_INSTRUCTION,
    'Devuelve los resultados en un objeto JSON estructurado.',
  ].join('\n');
}
