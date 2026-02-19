const MAX_CUSTOM_PROMPT_LENGTH = 2000;

const BASE_PROMPT = `Realiza un diagnostico completo de este servidor. Incluye:
1. Estado de CPU, memoria y swap
2. Estado de discos (espacio, I/O, errores)
3. Top 20 procesos por consumo de CPU y memoria
4. Estado de servicios criticos del sistema
5. Conexiones de red activas y posibles anomalias
6. Cualquier anomalia o problema que detectes

Devuelve un JSON estructurado con las siguientes claves:
- "summary": resumen ejecutivo (string)
- "sections": array de objetos con { name, title, status ("healthy"|"warning"|"critical"|"unknown"), data (objeto libre), narrative (string) }
- "anomalies": array de objetos con { severity ("low"|"medium"|"high"|"critical"), category, description, evidence, related_sections }
- "recommendations": array de objetos con { priority ("low"|"medium"|"high"|"immediate"), action, rationale, command? (opcional), requires_approval (boolean) }

Responde SOLO con JSON valido, sin texto adicional.`;

export interface DiagnosticPromptInput {
  contextHint?: string;
  customPrompt?: string;
  historicalSummary?: string;
}

export function buildDiagnosticPrompt(input: DiagnosticPromptInput): string {
  if (input.customPrompt && input.customPrompt.length > MAX_CUSTOM_PROMPT_LENGTH) {
    throw new Error(`Custom prompt exceeds maximum length of ${MAX_CUSTOM_PROMPT_LENGTH} characters`);
  }

  const parts: string[] = [BASE_PROMPT];

  if (input.contextHint) {
    parts.push(`\nCONTEXTO DEL OPERADOR: ${input.contextHint}. Prioriza el analisis segun este contexto.`);
  }

  if (input.historicalSummary) {
    parts.push(`\nCONTEXTO HISTORICO: ${input.historicalSummary}`);
  }

  if (input.customPrompt) {
    parts.push(
      `\nEXTENSION DEL DIAGNOSTICO (solicitada por el administrador): NO ejecutes comandos destructivos. Solo recopila informacion.\n${input.customPrompt}`,
    );
  }

  return parts.join('\n');
}
