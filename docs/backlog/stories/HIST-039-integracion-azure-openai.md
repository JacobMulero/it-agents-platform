# HIST-039: Integracion con Azure OpenAI para diagnostico

> **Estado**: Pendiente de sprint planning
> **Fase**: 7 - Diagnostico IA
> **Depende de**: [HIST-024](./HIST-024-ingesta-metricas-cloud.md), [HIST-025](./HIST-025-sistema-alertas.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** cloud **quiero** enviar contexto diagnostico a Azure OpenAI **para** obtener analisis estructurado con root cause, acciones recomendadas y nivel de confianza

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield - monorepo pnpm. Tras HIST-024 la cloud-api puede recibir y almacenar metricas de los agents, y tras HIST-025 existe un sistema de alertas que detecta condiciones anormales. Falta la integracion con un modelo de IA que analice el contexto (alerta, metricas, estado, historial) y devuelva un diagnostico estructurado.

### Objetivo
Implementar un servicio en `cloud-api` que se conecte a Azure OpenAI, envie un prompt estructurado con el contexto de un incidente y reciba una respuesta parseada con Structured Outputs (`strict: true`). El servicio debe gestionar timeouts (30s), rate limiting (429), refusals del modelo, quota por tenant y fallback cuando el servicio no esta disponible.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Solicitud de diagnostico
      |
  1. Construir prompt con contexto:
     - Descripcion de la alerta
     - Metricas recientes (ultimos 30 min)
     - Estado actual del agent
     - Historial de diagnosticos previos similares
      |
  2. Verificar quota del tenant
      |
  [Quota excedida?]
     |          |
    SI         NO
     |          |
  Error 429    3. Enviar a Azure OpenAI
  quota         |
               [Respuesta en < 30s?]
                |            |
               SI          NO (timeout)
                |            |
          4. Parsear       Devolver
          Structured       "diagnostico
          Output           no disponible"
                |
          [Respuesta valida?]
           |         |          |
         Valida   Refusal   JSON valido
           |         |      pero valores
     5. Retornar   Error    incorrectos
     diagnostico   refusal      |
     estructurado           Validar rangos
                            y coherencia
```

**Respuesta estructurada (schema Structured Outputs):**
```json
{
  "root_cause": {
    "summary": "string - descripcion breve del problema",
    "details": "string - explicacion detallada",
    "confidence": "number 0-1 - nivel de confianza"
  },
  "recommended_actions": [
    {
      "description": "string - que hacer",
      "command": "string | null - comando a ejecutar",
      "risk_level": "low | medium | high | critical",
      "expected_outcome": "string - resultado esperado",
      "order": "number - prioridad de ejecucion"
    }
  ],
  "related_patterns": "string | null - patrones similares observados",
  "requires_immediate_action": "boolean"
}
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   └── diagnostics/
│       ├── index.ts                       # Re-exporta
│       ├── openai-client.ts               # Cliente Azure OpenAI con config
│       ├── prompt-builder.ts              # Construye prompt con contexto
│       ├── response-validator.ts          # Valida coherencia de la respuesta
│       ├── quota-tracker.ts               # Tracking de quota por tenant
│       └── types.ts                       # Tipos del diagnostico
└── __tests__/
    └── services/
        └── diagnostics/
            ├── openai-client.test.ts
            ├── prompt-builder.test.ts
            ├── response-validator.test.ts
            └── quota-tracker.test.ts
```

</details>

---

## Fuera de Alcance

- Recoleccion de contexto desde el agent (HIST-040)
- UI de diagnostico en el dashboard (HIST-041)
- Historial de diagnosticos con feedback (HIST-042)
- Fine-tuning del modelo o embeddings custom
- Runbooks del tenant como contexto adicional (fase futura)
- Diagnosticos automaticos disparados por alertas (se disparan manualmente en MVP)
- Cache de respuestas de OpenAI (premature optimization)

---

## Acceptance Criteria

- [ ] Conexion a Azure OpenAI configurada via variables de entorno (endpoint, API key, deployment name, API version)
- [ ] Prompt estructurado incluye: descripcion de alerta, metricas recientes, estado del agent e historial de diagnosticos previos
- [ ] Structured Outputs habilitado con `strict: true` y schema JSON definido
- [ ] Respuesta parseada en tipo TypeScript: `DiagnosticResult` con `root_cause`, `recommended_actions`, `confidence`
- [ ] Timeout de 30s con fallback que retorna `{ status: 'unavailable', reason: 'timeout' }`
- [ ] Rate limiting de Azure OpenAI (HTTP 429) manejado con retry (max 2 reintentos, backoff exponencial)
- [ ] Refusals del modelo detectados y retornados como error de primer nivel (`{ status: 'refused', reason: string }`)
- [ ] Quota tracking por tenant: incrementa contador en cada llamada, rechaza si se excede el limite mensual
- [ ] Validacion de coherencia de la respuesta: `confidence` entre 0-1, `risk_level` en enum valido, `order` secuencial
- [ ] Logs estructurados con: tenant_id, agent_id, latencia, tokens usados, status de la respuesta
- [ ] Tipos exportados desde `@it-agents/shared`: `DiagnosticResult`, `DiagnosticRequest`, `DiagnosticAction`

---

## Notas Tecnicas

- **Azure OpenAI Structured Outputs**: Usar `response_format: { type: "json_schema", json_schema: { strict: true, schema: ... } }`. La API version debe ser `2024-08-01-preview` o superior para soportar Structured Outputs. Verificar compatibilidad con el deployment de Azure.
- **Refusals**: Cuando el modelo rechaza generar una respuesta (contenido inapropiado), la respuesta incluye un campo `refusal` en el choice message. Tratar como error, no como respuesta vacia.
- **Rate limiting 429**: Azure OpenAI devuelve header `Retry-After` con segundos a esperar. Respetar ese header en el retry. Si tras 2 reintentos sigue 429, devolver fallback.
- **Quota tracking**: Tabla `diagnostic_quotas` con columnas `tenant_id`, `month` (YYYY-MM), `count`, `limit`. Incrementar atomicamente con `UPDATE ... SET count = count + 1 WHERE count < limit RETURNING count`. Si retorna 0 filas, quota excedida.
- **Valores incorrectos en JSON valido**: Structured Outputs garantiza la estructura JSON pero NO la semantica. El modelo puede retornar `confidence: 0.99` cuando deberia ser baja, o `risk_level: "low"` para una accion peligrosa. El `response-validator.ts` debe verificar coherencia basica (ej: si la accion incluye `rm -rf` o `reboot`, el risk_level no puede ser "low").
- **Prompt engineering**: El prompt debe incluir instrucciones claras de formato, ejemplos de buenas respuestas y restricciones de seguridad (no recomendar acciones destructivas sin risk_level alto).

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/diagnostics/openai-client.ts` [POR CREAR] | CREAR | Cliente Azure OpenAI con Structured Outputs, timeout 30s, retry 429 |
| `packages/cloud-api/src/services/diagnostics/prompt-builder.ts` [POR CREAR] | CREAR | Construye prompt con alerta, metricas, estado, historial |
| `packages/cloud-api/src/services/diagnostics/response-validator.ts` [POR CREAR] | CREAR | Valida coherencia semantica de la respuesta del modelo |
| `packages/cloud-api/src/services/diagnostics/quota-tracker.ts` [POR CREAR] | CREAR | Tracking y enforcement de quota por tenant |
| `packages/cloud-api/src/services/diagnostics/types.ts` [POR CREAR] | CREAR | Tipos internos del servicio de diagnostico |
| `packages/cloud-api/src/services/diagnostics/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/db/migrations/XXX_create_diagnostic_quotas.sql` [POR CREAR] | CREAR | Tabla diagnostic_quotas con RLS |
| `packages/shared/src/types/diagnostics.ts` [POR CREAR] | CREAR | Tipos compartidos: DiagnosticResult, DiagnosticRequest, DiagnosticAction |
| `packages/cloud-api/src/__tests__/services/diagnostics/openai-client.test.ts` [POR CREAR] | CREAR | Tests del cliente OpenAI |
| `packages/cloud-api/src/__tests__/services/diagnostics/prompt-builder.test.ts` [POR CREAR] | CREAR | Tests de construccion de prompts |
| `packages/cloud-api/src/__tests__/services/diagnostics/response-validator.test.ts` [POR CREAR] | CREAR | Tests de validacion de respuestas |
| `packages/cloud-api/src/__tests__/services/diagnostics/quota-tracker.test.ts` [POR CREAR] | CREAR | Tests de quota tracking |
| `packages/cloud-api/package.json` | MODIFICAR | Anadir dependencia openai (SDK oficial) |

</details>

---

## Tareas

### Tarea 1: Implementar cliente Azure OpenAI con Structured Outputs

**Bloqueada por**: ninguna (HIST-024 y HIST-025 deben estar completadas)

#### Branch Strategy
```
feature/HIST-039-azure-openai                  <- branch de la HU
 └── feature/HIST-039-T1-openai-client         <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `openai-client.ts` que encapsula la comunicacion con Azure OpenAI. Debe configurarse via env vars (endpoint, API key, deployment name, API version), usar Structured Outputs con `strict: true` y el schema JSON definido, implementar timeout de 30s con `AbortController`, manejar HTTP 429 con retry respetando `Retry-After` (max 2 reintentos), y detectar refusals en la respuesta. Crear `types.ts` con los tipos internos y compartidos.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `openai-client.test.ts` - `diagnose(context)` envia request con Structured Outputs `strict: true` -> mock de OpenAI SDK debe recibir el schema correcto y `response_format.type = "json_schema"` |
| RED 2 | Escribir test: respuesta exitosa del mock -> retorna `DiagnosticResult` parseado correctamente |
| RED 3 | Escribir test: mock responde con timeout (>30s) -> retorna `{ status: 'unavailable', reason: 'timeout' }` |
| RED 4 | Escribir test: mock responde HTTP 429 con `Retry-After: 2` -> reintenta tras 2s, max 2 veces |
| RED 5 | Escribir test: mock responde con refusal en el message -> retorna `{ status: 'refused', reason: string }` |
| GREEN | Implementar openai-client.ts con OpenAI SDK oficial para Azure |
| REFACTOR | Extraer constantes (timeout, max retries), mejorar logging |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "openai-client"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Con Azure OpenAI real (si disponible): enviar prompt simple -> recibir respuesta estructurada
- Con API key invalida -> error claro, no crash

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-039-T1-openai-client` desde `feature/HIST-039-azure-openai`
2. **Usar skill `/brainstorming`** -> explorar SDK de OpenAI para Azure, Structured Outputs, manejo de errores
3. **Entrar en plan mode** -> disenar API del cliente, schema JSON, estrategia de retry
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-039-azure-openai`

---

### Tarea 2: Implementar prompt builder y response validator

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-039-azure-openai                        <- branch de la HU
 └── feature/HIST-039-T2-prompt-validator            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `prompt-builder.ts` que construye el prompt del sistema y del usuario a partir del contexto diagnostico (alerta, metricas, estado del agent, historial). Crear `response-validator.ts` que valida la coherencia semantica de la respuesta del modelo: rangos de confidence, coherencia entre risk_level y comando, orden secuencial de acciones. El prompt builder debe incluir instrucciones de seguridad (no recomendar acciones destructivas sin risk alto).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `prompt-builder.test.ts` - `buildPrompt(context)` con alerta de CPU alta -> prompt incluye seccion de alerta, metricas y estado del agent |
| RED 2 | Escribir test: `buildPrompt(context)` con historial de diagnosticos previos -> prompt incluye seccion de incidentes pasados |
| RED 3 | Escribir test: `buildPrompt(context)` sin historial -> prompt NO incluye seccion de incidentes pasados (no placeholder vacio) |
| RED 4 | Escribir test: `response-validator.test.ts` - `validate(response)` con confidence = 1.5 -> retorna error de validacion |
| RED 5 | Escribir test: `validate(response)` con comando `rm -rf /` y risk_level "low" -> retorna warning de incoherencia, eleva risk_level a "critical" |
| RED 6 | Escribir test: `validate(response)` con respuesta valida y coherente -> retorna respuesta sin modificaciones |
| GREEN | Implementar prompt-builder.ts y response-validator.ts |
| REFACTOR | Extraer patrones de comandos peligrosos a constante, mejorar templates del prompt |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "prompt-builder\|response-validator"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Generar prompt con contexto completo -> revisar que es legible y tiene toda la informacion
- Pasar respuesta con valores extremos al validator -> verificar correcciones

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-039-T2-prompt-validator` desde `feature/HIST-039-azure-openai`
2. **Usar skill `/brainstorming`** -> explorar estructura del prompt, patrones de comandos peligrosos
3. **Entrar en plan mode** -> disenar templates de prompt, reglas de validacion semantica
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-039-azure-openai`

---

### Tarea 3: Implementar quota tracker por tenant

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-039-azure-openai                       <- branch de la HU
 └── feature/HIST-039-T3-quota-tracker              <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion SQL para la tabla `diagnostic_quotas` con RLS y FORCE ROW LEVEL SECURITY. Crear `quota-tracker.ts` que verifica si el tenant tiene quota disponible antes de llamar a Azure OpenAI e incrementa atomicamente el contador tras cada llamada exitosa. El incremento debe ser atomico para evitar race conditions con llamadas concurrentes.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `quota-tracker.test.ts` - `checkAndIncrement(tenantId)` con quota disponible -> retorna `{ allowed: true, remaining: N }` |
| RED 2 | Escribir test: `checkAndIncrement(tenantId)` con quota agotada (count >= limit) -> retorna `{ allowed: false, remaining: 0 }` |
| RED 3 | Escribir test: `checkAndIncrement(tenantId)` sin registro de quota para el mes actual -> crea registro automaticamente con count = 1 |
| RED 4 | Escribir test: `getUsage(tenantId)` -> retorna uso actual y limite del mes |
| GREEN | Implementar quota-tracker.ts y migracion SQL |
| REFACTOR | Verificar atomicidad con test de concurrencia, optimizar query |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "quota-tracker"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar contra BD local: verificar incremento atomico
- Verificar RLS: tenant A no puede ver quota de tenant B

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-039-T3-quota-tracker` desde `feature/HIST-039-azure-openai`
2. **Usar skill `/brainstorming`** -> explorar patron de quota atomica, tabla SQL
3. **Entrar en plan mode** -> disenar tabla, query atomica, API del tracker
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-039-azure-openai`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
