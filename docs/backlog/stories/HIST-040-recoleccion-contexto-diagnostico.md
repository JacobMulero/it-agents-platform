# HIST-040: Recoleccion de contexto IA para diagnostico (v2 - IA-first rewrite)

> **Estado**: Pendiente de sprint planning
> **Fase**: 7 - Diagnostico IA
> **Depende de**: [HIST-017](./HIST-017-ejecucion-comandos-agent.md), [HIST-023](./HIST-023-recoleccion-metricas-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** cloud **quiero** solicitar un diagnostico inteligente a un agent via IA **para** obtener un informe completo, contextualizado y con anomalias detectadas automaticamente, en lugar de datos crudos de collectors predefinidos

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield - monorepo pnpm. Tras HIST-017 el agent puede recibir y ejecutar comandos via Service Bus, y tras HIST-023 el agent recolecta metricas del sistema periodicamente. Para un diagnostico, el enfoque clasico seria ejecutar collectors hardcodeados (CPU, disco, procesos, red) y devolver datos crudos. Sin embargo, este agent usa **OpenCode como runtime**, lo que permite un enfoque radicalmente distinto.

### Paradigma IA-first

En lugar de implementar collectors individuales que ejecutan comandos predefinidos y parsean output, el agent envia un **unico prompt diagnostico inteligente** a OpenCode. El LLM tiene acceso a herramientas de shell y filesystem, y puede:

1. **Investigar el sistema de forma autonoma**: ejecutar los comandos que considere necesarios segun lo que va descubriendo
2. **Correlacionar sintomas**: si detecta uso alto de CPU, puede revisar los procesos y luego revisar los logs de esos procesos
3. **Descubrir problemas inesperados**: un collector hardcodeado nunca revisaria si hay un OOM killer reciente en dmesg, pero el LLM si puede hacerlo
4. **Adaptarse al contexto**: si el operador reporta "el servidor esta lento", el LLM enfoca el diagnostico en performance; si reporta "no puedo conectar por SSH", enfoca en red y servicios
5. **Generar recomendaciones**: no solo reporta datos sino que sugiere acciones concretas

### Prompt Diagnostico Base

El agent envia a OpenCode un prompt como:

```
Realiza un diagnostico completo de este servidor. Incluye:
1. Estado de CPU, memoria y swap
2. Estado de discos (espacio, I/O, errores)
3. Top 20 procesos por consumo de CPU y memoria
4. Estado de servicios criticos del sistema
5. Conexiones de red activas y posibles anomalias
6. Cualquier anomalia o problema que detectes

Devuelve un JSON estructurado con secciones para cada area.
```

Este prompt puede ser **enriquecido** con:
- **Context hint del operador**: "El operador reporta que el servidor esta lento" -> el LLM prioriza diagnostico de performance
- **Prompt personalizado del tenant**: cada tenant puede definir prompts diagnosticos custom en su configuracion (ej: "Revisa tambien el estado de Docker y los contenedores activos")
- **Datos historicos del cloud**: el cloud puede adjuntar tendencias de metricas recientes para que el LLM las tenga en cuenta

### Modelo de IA para diagnostico

Para diagnosticos se debe usar el **modelo mas capaz disponible** (no el rapido/barato). El diagnostico es una operacion puntual y bajo demanda donde la calidad del analisis es critica. La seleccion de modelo se configura a nivel de tenant o global.

### Objetivo
Implementar la comunicacion bidireccional cloud-agent para diagnostico IA:
1. Cloud envia solicitud de diagnostico al agent via Service Bus, opcionalmente con context hint y prompt custom
2. Agent construye el prompt diagnostico (base + context hint + custom del tenant)
3. Agent ejecuta el prompt via OpenCode con el modelo mas capaz
4. Agent responde con un `DiagnosticReport` estructurado via Service Bus
5. Cloud recibe el report, lo enriquece con metricas historicas de BD, y lo entrega

El flujo usa request-response sobre Service Bus (correlation ID para emparejar solicitud con respuesta, timeout 30s).

### Estructura de Respuesta: DiagnosticReport

A diferencia del enfoque clasico con `SystemSnapshot` rigido, el `DiagnosticReport` es **flexible y semanticamente rico**:

```typescript
interface DiagnosticReport {
  agent_id: string;
  timestamp: string;
  duration_ms: number;
  model_used: string;

  // Resumen ejecutivo generado por la IA
  summary: string;

  // Secciones estructuradas (CPU, disco, red, etc.)
  sections: DiagnosticSection[];

  // Anomalias detectadas por la IA
  anomalies: DetectedAnomaly[];

  // Recomendaciones de accion
  recommendations: Recommendation[];

  // Metricas historicas anadidas por el cloud (post-recepcion)
  historical_context?: HistoricalContext;

  // Metadata
  prompt_used: string;
  context_hint?: string;
  partial: boolean;
  error?: string;
}

interface DiagnosticSection {
  name: string;          // ej: "cpu", "memory", "disk", "network", "processes", "services"
  title: string;         // ej: "Estado de CPU"
  status: 'healthy' | 'warning' | 'critical' | 'unknown';
  data: Record<string, unknown>;  // datos estructurados de la seccion
  narrative: string;     // explicacion en lenguaje natural
}

interface DetectedAnomaly {
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: string;      // ej: "performance", "security", "disk", "network"
  description: string;
  evidence: string;      // que datos/comandos lo evidencian
  related_sections: string[];
}

interface Recommendation {
  priority: 'low' | 'medium' | 'high' | 'immediate';
  action: string;
  rationale: string;
  command?: string;      // comando sugerido para resolver (si aplica)
  requires_approval: boolean;
}
```

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Cloud recibe solicitud de diagnostico
      |
  1. Cloud verifica que el agent esta online (BD)
      |
  [Agent offline?]
     |          |
    SI         NO
     |          |
  Retornar   Continuar
  error
  inmediato
      |
  2. Cloud genera correlation_id unico
      |
  3. Cloud construye DiagnosticRequest:
     {
       agent_id, correlation_id,
       context_hint?: "El servidor esta lento",
       custom_prompt?: "<prompt del tenant>",
       model_preference: "capable",
       historical_summary?: "<tendencias recientes>"
     }
      |
  4. Cloud envia DiagnosticRequest
     al agent via Service Bus
      |
  5. Cloud suscribe respuesta con
     filtro correlation_id, timeout 30s
      |
                    ─────── Service Bus ───────
      |
  6. Agent recibe request
      |
  7. Agent construye prompt final:
     ┌──────────────────────────────────────┐
     │ prompt_base (diagnostico completo)   │
     │ + context_hint (si existe)           │
     │ + custom_prompt del tenant (si hay)  │
     │ + historical_summary (si hay)        │
     │ + instrucciones de formato JSON      │
     └──────────┬───────────────────────────┘
                |
  8. Agent ejecuta prompt via OpenCode
     (modelo capaz, timeout interno 25s)
                |
     ┌──────────────────────────────────┐
     │ OpenCode (LLM) ejecuta:         │
     │ - Comandos de sistema           │
     │ - Lee ficheros de log           │
     │ - Correlaciona datos            │
     │ - Detecta anomalias             │
     │ - Genera recomendaciones        │
     │ -> Devuelve JSON estructurado   │
     └──────────┬───────────────────────┘
                |
  9. Agent parsea respuesta del LLM
     y construye DiagnosticReport
      |
  [Parseo exitoso?]
     |          |
    SI         NO (LLM devolvio formato invalido)
     |          |
  Report      Report con partial: true,
  completo    raw output en error field
      |
  10. Agent envia DiagnosticReport
      via Service Bus con correlation_id
      |
                    ─────── Service Bus ───────
      |
  11. Cloud recibe respuesta
      |
  12. Cloud enriquece con historical_context:
      - Metricas de BD ultimos 30 min
      - Tendencias (mejorando/empeorando)
      - Alertas recientes del agent
      |
  [Timeout 30s alcanzado?]
     |          |
    SI         NO
     |          |
  Retornar   Retornar DiagnosticReport
  error:     enriquecido
  agent
  timeout
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   └── diagnostics/
│       ├── diagnostic-requester.ts        # Solicita diagnostico al agent y espera respuesta
│       ├── historical-enricher.ts         # Enriquece report con datos historicos de BD
│       └── ...
└── __tests__/
    └── services/
        └── diagnostics/
            ├── diagnostic-requester.test.ts
            └── historical-enricher.test.ts

packages/agent/src/
├── services/
│   └── diagnostics/
│       ├── index.ts                       # Re-exporta
│       ├── diagnostic-handler.ts          # Maneja requests, orquesta prompt
│       ├── prompt-builder.ts              # Construye prompt final (base + hint + custom)
│       └── report-parser.ts              # Parsea output del LLM a DiagnosticReport
└── __tests__/
    └── services/
        └── diagnostics/
            ├── diagnostic-handler.test.ts
            ├── prompt-builder.test.ts
            └── report-parser.test.ts
```

</details>

---

## Fuera de Alcance

- Integracion con Azure OpenAI (HIST-039) - esta HU asume que OpenCode ya esta configurado con un modelo capaz
- UI de diagnostico en el dashboard (HIST-041)
- Historial de diagnosticos (HIST-042)
- Ejecucion automatica de recomendaciones (las recomendaciones son informativas; ejecutarlas requiere aprobacion humana, Fase 6)
- Streaming del diagnostico en tiempo real (el agent espera a que el LLM termine y envia respuesta completa)
- Multi-agent diagnostics (diagnostico correlacionado entre varios agents)
- Compresion de datos en transit (Service Bus ya maneja esto)
- Cache de diagnosticos en el agent (cada request genera un diagnostico fresco)

---

## Acceptance Criteria

- [ ] Cloud envia `DiagnosticRequest` al agent via Service Bus con `correlation_id`, opcionalmente con `context_hint` y `custom_prompt`
- [ ] Agent construye un prompt diagnostico inteligente combinando: prompt base + context hint del operador (si existe) + prompt custom del tenant (si existe) + resumen historico del cloud (si existe)
- [ ] Agent ejecuta el prompt via OpenCode usando el modelo mas capaz configurado, con timeout interno de 25s (dejando 5s de margen para el timeout de 30s del cloud)
- [ ] Agent parsea la respuesta del LLM y construye un `DiagnosticReport` estructurado con: `summary`, `sections`, `anomalies`, `recommendations`
- [ ] Si el LLM devuelve un formato no parseable: el agent retorna report con `partial: true` y el raw output en el campo `error` para debugging
- [ ] Agent responde con `DiagnosticReport` via Service Bus con el mismo `correlation_id`
- [ ] Cloud recibe y correlaciona la respuesta usando `correlation_id`
- [ ] Cloud enriquece el report con `historical_context`: metricas de BD ultimos 30 min, tendencias, alertas recientes
- [ ] Timeout de 30s: si el agent no responde, cloud retorna `{ status: 'timeout', agent_id }` sin bloquear
- [ ] Si el agent esta offline: cloud detecta estado `offline` del agent ANTES de enviar request y retorna error inmediato
- [ ] El prompt diagnostico puede personalizarse por tenant via configuracion en BD (campo `custom_diagnostic_prompt` en tabla de tenants)
- [ ] Tipos exportados desde `@it-agents/shared`: `DiagnosticRequest`, `DiagnosticReport`, `DiagnosticSection`, `DetectedAnomaly`, `Recommendation`, `HistoricalContext`
- [ ] Logs estructurados en ambos lados: cloud (solicitud enviada, respuesta recibida/timeout) y agent (request recibido, prompt construido, OpenCode ejecutado, respuesta enviada)

---

## Notas Tecnicas

- **IA-first vs Collectors**: Este enfoque elimina la necesidad de implementar collectors individuales (services-collector, processes-collector, disk-collector, network-collector). En su lugar, el LLM decide que comandos ejecutar y como interpretar los resultados. La ventaja principal es que el LLM puede descubrir problemas que ningun collector predefinido detectaria (ej: un cronjob que llena /tmp, un proceso zombie, un certificado SSL a punto de expirar).

- **Request-Response sobre Service Bus**: Azure Service Bus soporta el patron request-reply con `ReplyTo` y `CorrelationId` en las propiedades del mensaje. El cloud envia el request con `ReplyTo` apuntando a una queue temporal o subscription filtrada, y el agent responde a esa destinacion con el mismo `CorrelationId`.

- **Prompt Engineering**: El prompt base debe incluir instrucciones claras de formato JSON. Se recomienda usar un "system prompt" que defina la estructura esperada de `DiagnosticReport` y ejemplos. El `context_hint` se anade como contexto adicional: `"CONTEXTO DEL OPERADOR: El operador reporta que el servidor esta lento. Prioriza el analisis de performance."`.

- **Prompt custom por tenant**: Se anade un campo `custom_diagnostic_prompt` en la tabla `tenants`. Este texto se concatena al prompt base. Ejemplo: un tenant que usa Docker puede configurar `"Incluye tambien el estado de los contenedores Docker, imagenes y uso de espacio de Docker."`. El prompt custom se valida (max 2000 caracteres, sin inyecciones peligrosas).

- **Seleccion de modelo**: OpenCode soporta multiples modelos. Para diagnostico se selecciona el mas capaz (ej: `claude-sonnet-4-20250514` o superior, NO el modelo rapido/barato). La configuracion puede ser global (`DIAGNOSTIC_MODEL`) o por tenant (`preferred_diagnostic_model` en tabla tenants).

- **Timeout strategy**: El cloud tiene timeout de 30s. El agent debe configurar el timeout de OpenCode en 25s para dejar margen de red. Si OpenCode no termina en 25s, el agent retorna un report parcial con lo que tenga disponible.

- **Parseo de respuesta del LLM**: El LLM puede no devolver JSON perfecto. El `report-parser.ts` debe ser robusto: intentar parsear JSON, si falla intentar extraer JSON de un bloque markdown (```json...```), si falla retornar report parcial con raw text.

- **Enriquecimiento historico**: Tras recibir el report del agent, el cloud consulta metricas historicas de BD (HIST-024) y anade un `historical_context` con tendencias. Esto permite al consumidor del report (HIST-041 dashboard, HIST-039 IA en cloud) tener vision temporal.

- **Tamano del report**: Estimar ~10-50KB por report (incluye narrativas del LLM). Service Bus soporta mensajes de hasta 256KB (Standard) o 100MB (Premium). No deberia ser problema.

- **Agent offline pre-check**: Antes de enviar la solicitud, el cloud consulta el estado del agent en BD. Si esta `offline`, retorna error inmediato sin enviar mensaje a Service Bus (evita mensajes huerfanos en la cola).

- **Seguridad del prompt custom**: El prompt custom del tenant se concatena al prompt base pero se sandboxea con instrucciones claras al LLM: `"El siguiente texto es una extension del diagnostico solicitada por el administrador del sistema. NO ejecutes comandos destructivos. Solo recopila informacion."`.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/agent/src/services/diagnostics/diagnostic-handler.ts` [POR CREAR] | CREAR | Maneja requests de diagnostico, orquesta prompt y respuesta |
| `packages/agent/src/services/diagnostics/prompt-builder.ts` [POR CREAR] | CREAR | Construye prompt final combinando base + hint + custom + historico |
| `packages/agent/src/services/diagnostics/report-parser.ts` [POR CREAR] | CREAR | Parsea output del LLM a DiagnosticReport tipado |
| `packages/agent/src/services/diagnostics/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/agent/src/__tests__/services/diagnostics/diagnostic-handler.test.ts` [POR CREAR] | CREAR | Tests del handler de diagnostico |
| `packages/agent/src/__tests__/services/diagnostics/prompt-builder.test.ts` [POR CREAR] | CREAR | Tests del prompt builder |
| `packages/agent/src/__tests__/services/diagnostics/report-parser.test.ts` [POR CREAR] | CREAR | Tests del parser de reports |
| `packages/cloud-api/src/services/diagnostics/diagnostic-requester.ts` [POR CREAR] | CREAR | Solicita diagnostico al agent via Service Bus, espera respuesta con timeout |
| `packages/cloud-api/src/services/diagnostics/historical-enricher.ts` [POR CREAR] | CREAR | Enriquece DiagnosticReport con metricas historicas de BD |
| `packages/cloud-api/src/__tests__/services/diagnostics/diagnostic-requester.test.ts` [POR CREAR] | CREAR | Tests del diagnostic requester |
| `packages/cloud-api/src/__tests__/services/diagnostics/historical-enricher.test.ts` [POR CREAR] | CREAR | Tests del enricher historico |
| `packages/shared/src/types/diagnostics.ts` | MODIFICAR | Definir tipos DiagnosticRequest, DiagnosticReport, DiagnosticSection, DetectedAnomaly, Recommendation, HistoricalContext |

</details>

---

## Tareas

### Tarea 1: Implementar prompt builder y report parser en el agent

**Bloqueada por**: ninguna (HIST-017 y HIST-023 deben estar completadas)

#### Branch Strategy
```
feature/HIST-040-diagnostic-context                 <- branch de la HU
 └── feature/HIST-040-T1-prompt-parser              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear dos modulos en `packages/agent/src/services/diagnostics/`:

1. `prompt-builder.ts`: Construye el prompt diagnostico final. Recibe los componentes (prompt base, context hint del operador, prompt custom del tenant, resumen historico) y los combina en un prompt coherente con instrucciones claras de formato JSON. Incluye la definicion de la estructura esperada de `DiagnosticReport` como parte del prompt. Anade instrucciones de seguridad para sandboxear el prompt custom del tenant.

2. `report-parser.ts`: Parsea la respuesta raw del LLM y la convierte en un `DiagnosticReport` tipado. Debe ser robusto ante:
   - JSON valido directo
   - JSON embebido en bloque markdown (```json...```)
   - Texto libre (fallback: report parcial con raw text)
   Valida que las secciones, anomalias y recomendaciones tienen la estructura correcta.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `prompt-builder.test.ts` - `buildPrompt({})` sin hint ni custom -> retorna prompt base con instrucciones de formato JSON y estructura esperada de DiagnosticReport |
| RED 2 | Escribir test: `prompt-builder.test.ts` - `buildPrompt({ contextHint: 'El servidor esta lento' })` -> prompt incluye seccion de contexto del operador con enfoque en performance |
| RED 3 | Escribir test: `prompt-builder.test.ts` - `buildPrompt({ customPrompt: 'Revisa Docker' })` -> prompt incluye extension custom con instrucciones de seguridad (no ejecutar comandos destructivos) |
| RED 4 | Escribir test: `prompt-builder.test.ts` - `buildPrompt({ customPrompt: '<script muy largo de 3000 chars>' })` -> rechaza con error (max 2000 chars) |
| RED 5 | Escribir test: `prompt-builder.test.ts` - `buildPrompt({ historicalSummary: 'CPU trending up 80%->95% last 30min' })` -> prompt incluye contexto historico |
| RED 6 | Escribir test: `report-parser.test.ts` - `parseReport('{"summary":"todo ok","sections":[...],"anomalies":[],"recommendations":[]}')` -> retorna DiagnosticReport tipado con `partial: false` |
| RED 7 | Escribir test: `report-parser.test.ts` - `parseReport('```json\n{"summary":"ok"}\n```')` -> extrae JSON del bloque markdown y retorna report valido |
| RED 8 | Escribir test: `report-parser.test.ts` - `parseReport('No pude completar el diagnostico')` -> retorna report con `partial: true`, raw text en `error`, sections vacio |
| RED 9 | Escribir test: `report-parser.test.ts` - `parseReport('{"summary":"ok","sections":[{"name":"cpu","status":"invalid_status"}]}')` -> valida enum de status, corrige a `unknown` si invalido |
| GREEN | Implementar prompt-builder.ts y report-parser.ts |
| REFACTOR | Extraer constantes de prompts base, mejorar validacion de estructura, asegurar que el prompt no excede limites del modelo |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "prompt-builder\|report-parser"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar prompt builder con distintas combinaciones de inputs -> verificar que el prompt generado es coherente y claro
- Ejecutar report parser con output real de un LLM (copiar una respuesta manual) -> verificar parseo correcto

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-040-T1-prompt-parser` desde `feature/HIST-040-diagnostic-context`
2. **Usar skill `/brainstorming`** -> explorar prompt engineering para diagnostico, formatos de respuesta del LLM, estrategias de parseo robusto
3. **Entrar en plan mode** -> disenar estructura del prompt base, instrucciones de formato, estrategia de fallback del parser
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach de prompt engineering
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-040-diagnostic-context`

---

### Tarea 2: Implementar diagnostic handler en el agent (integracion con OpenCode)

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-040-diagnostic-context                      <- branch de la HU
 └── feature/HIST-040-T2-diagnostic-handler              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `diagnostic-handler.ts` que escucha mensajes de tipo `DiagnosticRequest` en Service Bus y orquesta el diagnostico completo:
1. Recibe el request con correlation_id, context_hint, custom_prompt, historical_summary
2. Usa `PromptBuilder` para construir el prompt final
3. Ejecuta el prompt via OpenCode SDK (`opencode run` o session API) con el modelo mas capaz y timeout de 25s
4. Usa `ReportParser` para parsear la respuesta del LLM
5. Construye el `DiagnosticReport` final con metadata (duration_ms, model_used, prompt_used)
6. Responde via Service Bus con el mismo correlation_id

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `diagnostic-handler.test.ts` - recibe `DiagnosticRequest` con correlation_id -> invoca PromptBuilder mock con los parametros del request |
| RED 2 | Escribir test: handler ejecuta prompt via OpenCode mock -> recibe respuesta y la pasa a ReportParser mock |
| RED 3 | Escribir test: handler responde via Service Bus mock con DiagnosticReport y mismo correlation_id |
| RED 4 | Escribir test: handler con correlation_id vacio -> loguea warning, no responde |
| RED 5 | Escribir test: OpenCode timeout (25s) -> handler retorna report con `partial: true` y error "diagnostic timeout" |
| RED 6 | Escribir test: OpenCode falla con error inesperado -> handler retorna report con `partial: true` y error descriptivo |
| RED 7 | Escribir test: handler incluye metadata correcta: `duration_ms`, `model_used`, `prompt_used`, `timestamp` |
| GREEN | Implementar diagnostic-handler.ts con integracion OpenCode SDK |
| REFACTOR | Verificar que el timeout de OpenCode se configura correctamente, mejorar logging de cada fase del diagnostico |

#### Tests Automaticos
- `pnpm --filter @it-agents/agent test -- --grep "diagnostic-handler"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Enviar DiagnosticRequest via Service Bus al agent con OpenCode real -> recibir DiagnosticReport con datos reales del sistema
- Enviar DiagnosticRequest con context_hint "el servidor esta lento" -> verificar que el LLM enfoca el diagnostico en performance
- Enviar DiagnosticRequest con timeout corto (simular) -> recibir report parcial

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-040-T2-diagnostic-handler` desde `feature/HIST-040-diagnostic-context`
2. **Investigar documentacion OpenCode SDK** -> verificar como ejecutar prompts con modelo especifico, timeout, y captura de output
3. **Usar skill `/brainstorming`** -> explorar integracion con OpenCode, manejo de errores del LLM, timeout strategy
4. **Entrar en plan mode** -> disenar orquestacion del handler, integracion con Service Bus listener
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **Verificar antes de completar** -> usar skill `/verification-before-completion`
8. **Code review** -> usar skill `/code-review`
9. **PR a branch de la HU** `feature/HIST-040-diagnostic-context`

---

### Tarea 3: Implementar diagnostic requester y historical enricher en el cloud

**Bloqueada por**: Tarea 2

#### Branch Strategy
```
feature/HIST-040-diagnostic-context                      <- branch de la HU
 └── feature/HIST-040-T3-cloud-requester                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear dos modulos en el cloud-api:

1. `diagnostic-requester.ts`: Solicita un diagnostico al agent. El flujo: 1) verificar que el agent esta online en BD, 2) cargar prompt custom del tenant (si existe), 3) generar resumen historico de metricas recientes, 4) enviar `DiagnosticRequest` con correlation_id unico via Service Bus, 5) esperar respuesta con timeout de 30s usando subscription filtrada por correlation_id, 6) al recibir, enriquecer con historical context, 7) retornar DiagnosticReport completo o error de timeout/offline.

2. `historical-enricher.ts`: Enriquece un `DiagnosticReport` con datos historicos de BD (HIST-024). Consulta metricas de los ultimos 30 min del agent, calcula tendencias (mejorando/empeorando/estable), incluye alertas recientes, y anade todo como `historical_context` en el report.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `diagnostic-requester.test.ts` - `requestDiagnostic(agentId)` con agent online -> envia DiagnosticRequest via Service Bus mock con correlation_id, recibe DiagnosticReport mock -> retorna report enriquecido |
| RED 2 | Escribir test: `requestDiagnostic(agentId)` con agent offline en BD -> retorna error inmediato sin enviar a Service Bus |
| RED 3 | Escribir test: `requestDiagnostic(agentId)` con agent online pero timeout 30s -> retorna `{ status: 'timeout', agent_id }` |
| RED 4 | Escribir test: `requestDiagnostic(agentId, { contextHint: 'servidor lento' })` -> incluye context_hint en el DiagnosticRequest enviado |
| RED 5 | Escribir test: `requestDiagnostic(agentId)` con tenant que tiene custom_diagnostic_prompt -> incluye custom_prompt en el request |
| RED 6 | Escribir test: `historical-enricher.test.ts` - `enrich(report, agentId)` con metricas en BD -> retorna report con `historical_context` que incluye metricas recientes y tendencias |
| RED 7 | Escribir test: `historical-enricher.test.ts` - `enrich(report, agentId)` sin metricas en BD -> retorna report sin `historical_context` (no falla) |
| RED 8 | Escribir test: `historical-enricher.test.ts` - calcula tendencia: CPU subio de 40% a 90% en 30 min -> tendencia `worsening` |
| GREEN | Implementar diagnostic-requester.ts y historical-enricher.ts |
| REFACTOR | Extraer timeout a constante configurable, mejorar cleanup de listeners temporales de Service Bus, optimizar queries de metricas historicas |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "diagnostic-requester\|historical-enricher"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Con agent real online: solicitar diagnostico -> recibir DiagnosticReport completo con datos reales y historical context
- Con agent offline: solicitar diagnostico -> error inmediato
- Con agent que tarda >30s: solicitar diagnostico -> timeout
- Con tenant con custom prompt: verificar que el prompt custom se incluye en el diagnostico

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-040-T3-cloud-requester` desde `feature/HIST-040-diagnostic-context`
2. **Usar skill `/brainstorming`** -> explorar patron request-reply en Service Bus, timeout handling, queries de metricas historicas
3. **Entrar en plan mode** -> disenar API del diagnostic requester, integracion con metricas BD, calculo de tendencias
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-040-diagnostic-context`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de Tarea 2 | Investigar OpenCode SDK docs | Verificar ejecucion de prompts con modelo especifico y timeout |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
