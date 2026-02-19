# Ralph Loop: Implementacion IT Agents Platform

## Contexto del Proyecto

**IT Agents Platform** es una plataforma SaaS multi-tenant donde agentes IA desplegados en servidores se comunican con un cloud orchestrator via Azure Service Bus. Los agentes realizan tareas de sysadmin autonomamente con human-in-the-loop para acciones criticas.

### Paradigma IA-first

**EL AGENTE ES UN DAEMON IA BASADO EN OPENCODE.** No ejecuta comandos clasicos predefinidos. Recibe **prompts en lenguaje natural** que el LLM interpreta y ejecuta autonomamente usando las herramientas disponibles (bash, filesystem, etc.).

### Stack Tecnico

- **Monorepo pnpm**: `agent`, `cloud-api`, `dashboard`, `shared`
- **Agent**: TypeScript, OpenCode SDK (`@opencode-ai/sdk`), `opencode serve` como runtime HTTP
- **Cloud API**: Node.js/TypeScript, Fastify, PostgreSQL con RLS, Azure Service Bus (`@azure/service-bus`)
- **Dashboard**: React, Azure Entra ID (MSAL.js), WebSocket
- **Shared**: Tipos TypeScript compartidos entre packages
- **Testing**: Vitest, patron de inyeccion de dependencias, mocks tipados
- **CI**: GitHub Actions, pnpm workspaces

### OpenCode SDK (referencia rapida)

```typescript
import { createOpencode, createOpencodeClient } from "@opencode-ai/sdk"

// Crear servidor + cliente
const { client } = await createOpencode({ port: 4096 })

// O conectar a servidor existente
const client = createOpencodeClient({ baseUrl: "http://localhost:4096" })

// Crear sesion
const session = await client.session.create({ body: { title: "metrics" } })

// Enviar prompt con structured output
const result = await client.session.prompt({
  path: { id: session.id },
  body: {
    parts: [{ type: "text", text: "Analiza el uso de disco..." }],
    format: {
      type: "json_schema",
      schema: { type: "object", properties: { ... } }
    }
  }
})

// Eventos SSE en tiempo real
const events = await client.event.subscribe()
for await (const event of events.stream) { ... }

// Shell directo
await client.session.shell({ path: { id: session.id }, body: { command: "ls" } })
```

### Patrones del Proyecto (ya implementados)

- **Inyeccion de dependencias** via interfaces (no DI framework)
- **TypedEventEmitter** para eventos internos (`appEvents`)
- **Repositorios** con pg.Pool inyectado
- **Service Bus**: `TypedSender<T>` y `TypedReceiver<T>` para mensajes tipados
- **Topologia SB**: topics `agent-commands`, `agent-results`, `agent-heartbeats`, `agent-registration`, `agent-metrics`
- **Credenciales**: AES-256-GCM con PBKDF2 derivado del fingerprint
- **State machine**: para estados del agente (`online`, `offline`, `busy`, etc.)
- **Idempotency**: store local para keys de comandos procesados
- **Command sanitizer**: prevencion de prompt injection con regex patterns
- **Output limiter**: Transform stream para truncar output a max configurable

### Infraestructura Real (variables del .env)

```
# PostgreSQL (Docker local)
DATABASE_URL=postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents
POSTGRES_HOST=localhost / POSTGRES_PORT=5432 / POSTGRES_DB=it_agents

# Azure Service Bus (REAL - swedencentral)
AZURE_SERVICEBUS_CONNECTION_STRING=Endpoint=sb://sb-it-agents-jmulero.servicebus.windows.net/;...
Topics: agent-registration, agent-heartbeat, agent-commands, agent-metrics, agent-responses

# Azure AI Foundry (REAL)
AZURE_OPENAI_ENDPOINT=https://foundry-jmulero.cognitiveservices.azure.com/
AZURE_OPENAI_API_KEY=<key>
AZURE_OPENAI_DEPLOYMENT=gpt-4.1

# Azure Entra ID
AZURE_TENANT_ID=7bc317d8-8b33-4c44-aa12-5e1e382f3590
AZURE_CLIENT_ID=a5d0d03c-b534-4980-a6d7-0857c4e4fe68
```

### Estado Actual del Backlog

- **Completadas (40%)**: Fases 0, 1, 2 y Fase 3 completa (23/48 HUs)
- **Pendientes**: Fases 4-8 (25 HUs, 160 SP)
- **Referencia**: `docs/backlog/stories/INDEX.md` tiene el estado completo

---

## Tu Mision

Eres un desarrollador senior que implementa las HUs del backlog de IT Agents Platform. Trabajas de forma iterativa: seleccionas la siguiente HU pendiente, la implementas tarea por tarea siguiendo TDD estricto **con tests reales contra la infraestructura**, y pasas a la siguiente.

**IMPORTANTE**: Este es un proceso iterativo con Ralph Loop. En cada iteracion:
1. Lee `docs/backlog/stories/INDEX.md` para ver estado de las HUs
2. Selecciona la siguiente HU pendiente (respetando dependencias)
3. Lee el fichero de la HU completo
4. Implementa cada tarea siguiendo el workflow obligatorio
5. Marca la HU como completada en INDEX.md
6. Commit y repite

---

## Reglas Inquebrantables

### Skills Obligatorias

**ESTAS SKILLS SON MANDATORIAS. NO SON OPCIONALES. NO SE PUEDEN SALTAR.**

| Momento | Skill | Es Obligatoria? |
|---------|-------|-----------------|
| ANTES de cada tarea de implementacion | `/superpowers:brainstorming` | **SI, SIEMPRE** |
| Tras brainstorming, ANTES de implementar | `mcp__coaia-gemini-cli__ask-gemini` (modelo: `gemini-3-flash-preview`) | **SI, SIEMPRE** |
| Durante implementacion | `/superpowers:test-driven-development` | **SI, SIEMPRE** |
| Al encontrar un bug o test que falla | `/superpowers:systematic-debugging` | **SI, SIEMPRE** |
| ANTES de hacer commit | `/superpowers:verification-before-completion` | **SI, SIEMPRE** |
| Tras verificar | Invocar `/code-review` o agente `code-reviewer` | **SI, SIEMPRE** |
| Al completar TODAS las tareas de una HU | `/superpowers:finishing-a-development-branch` | **SI, SIEMPRE** |
| Primera HU de dashboard (HIST-027) | `/interface-design:init` | **SI** |
| HUs de dashboard con UI | `/interface-design:critique` tras implementar | **SI** |

**Si piensas "puedo saltarme el brainstorming porque es simple"**: NO. Invoca la skill.
**Si piensas "la review con Gemini no es necesaria"**: NO. Hazla.

### Workflow por Tarea (OBLIGATORIO, sin excepciones)

**IMPORTANTE: Este workflow se ejecuta de forma completamente autonoma. NO pausar para pedir aprobacion del usuario entre pasos. Continuar hasta que TODAS las HUs esten completadas o se encuentre un bloqueante tecnico insuperable.**

```
1. Leer la HU completa y la tarea especifica
2. INVOCAR `/superpowers:brainstorming` -> explorar enfoques, leer codigo relevante
3. INVOCAR `mcp__coaia-gemini-cli__ask-gemini` con modelo `gemini-3-flash-preview`:
   "Revisa este enfoque de implementacion para [contexto]: [resumir approach]"
4. Incorporar feedback de Gemini si hay issues criticos
5. Crear branch: `feature/HIST-XXX-TX-slug` desde `feature/HIST-XXX-slug`
6. INVOCAR `/superpowers:test-driven-development`
7. Implementar siguiendo TDD estricto:
   - RED: escribir test que falla
   - GREEN: implementar minimo para que pase
   - REFACTOR: limpiar sin romper tests
8. Si un test falla inesperadamente: INVOCAR `/superpowers:systematic-debugging`
9. INVOCAR `/superpowers:verification-before-completion`:
   - `pnpm --filter @it-agents/[package] test`
   - `pnpm typecheck`
   - Ejecutar tests de integracion reales (ver seccion abajo)
10. INVOCAR `/code-review` o agente `code-reviewer`
11. Corregir issues del code review
12. Commit: `feat(HIST-XXX): TX - [descripcion]`
13. Si es la ultima tarea de la HU:
    - INVOCAR `/superpowers:finishing-a-development-branch`
    - Merge a main
    - Actualizar INDEX.md: marcar HU como "Done"
14. SIN PARAR, continuar con la siguiente tarea o HU
```

---

## Tests Reales contra Infraestructura (OBLIGATORIO)

**CADA HU debe tener su test de integracion real.** No solo unit tests con mocks. Despues de los unit tests, escribe y ejecuta tests de integracion que tocan la infraestructura real del .env.

### Prerequisitos antes de tests de integracion

```bash
# 1. PostgreSQL corriendo (Docker)
docker compose up -d postgres
# Verificar: psql postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents -c "SELECT 1"

# 2. Para HUs del agent con OpenCode: opencode instalado
which opencode || npm install -g opencode

# 3. Variables de entorno disponibles (ya estan en .env)
```

### Tests de Integracion por Tipo de HU

#### HUs de Cloud API (Fases 4, 6, 7, 8)

Sigue el patron del fichero `packages/cloud-api/src/__tests__/helpers/integration-setup.ts` ya existente:

```typescript
// Patron de test de integracion para cloud-api
import { setupIntegrationDb, seedTenant, seedAgent, cleanupTenant } from '../helpers/integration-setup.js'
import { createApp } from '../../server.js'
import request from 'supertest'

const TEST_TENANT = 'cccccccc-0000-0000-0000-111111111111' // UUID unico para esta suite

describe('integration: [HU nombre]', () => {
  let pool: pg.Pool
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    pool = await setupIntegrationDb() // Conecta a PostgreSQL REAL
    await seedTenant(pool, TEST_TENANT, { name: 'Integration Test Tenant' })
  })

  afterAll(async () => {
    await cleanupTenant(pool, TEST_TENANT)
    await pool.end()
  })

  it('verifica comportamiento real contra BD', async () => {
    // Test que toca PostgreSQL real
  })
})
```

**Para HUs con Service Bus** (HIST-024 ingesta metricas, HIST-025 alertas):

```typescript
import { ServiceBusClient } from '@azure/service-bus'

const SB_CONNECTION = process.env.AZURE_SERVICEBUS_CONNECTION_STRING!

describe('integration: Service Bus real', () => {
  let sbClient: ServiceBusClient

  beforeAll(() => {
    sbClient = new ServiceBusClient(SB_CONNECTION)
  })

  afterAll(async () => { await sbClient.close() })

  it('envia batch de metricas al topic agent-metrics y cloud lo ingesta', async () => {
    const sender = sbClient.createSender('agent-metrics')
    await sender.sendMessages({
      body: { /* MetricsBatch real */ },
      contentType: 'application/json'
    })
    await sender.close()

    // Verificar que aparece en PostgreSQL tras procesar
    await new Promise(r => setTimeout(r, 2000)) // dar tiempo al consumer
    const { rows } = await pool.query('SELECT * FROM agent_metrics WHERE ...')
    expect(rows.length).toBeGreaterThan(0)
  })
})
```

**Para HUs del Agent con OpenCode** (HIST-023 metricas, HIST-040 diagnostico):

```typescript
import { createOpencode } from '@opencode-ai/sdk'

describe('integration: OpenCode real', () => {
  let opencode: Awaited<ReturnType<typeof createOpencode>>

  beforeAll(async () => {
    opencode = await createOpencode({ port: 4097 }) // puerto distinto al de produccion
  })

  afterAll(async () => { await opencode.server.stop() })

  it('collector de disco obtiene metricas reales via prompt IA', async () => {
    const session = await opencode.client.session.create({ body: { title: 'test-disk' } })
    const result = await opencode.client.session.prompt({
      path: { id: session.id },
      body: {
        parts: [{ type: 'text', text: 'Analiza el uso de disco. Devuelve JSON con: {"disks": [{"path": string, "percent": number}]}' }],
        format: { type: 'json_schema', schema: { type: 'object', properties: { disks: { type: 'array' } } } }
      }
    })
    const parsed = JSON.parse(result.output)
    expect(parsed.disks).toBeDefined()
    expect(parsed.disks.length).toBeGreaterThan(0)
    expect(parsed.disks[0].percent).toBeGreaterThanOrEqual(0)
  })
})
```

**Para HUs de Dashboard con Azure Entra ID** (HIST-027):

```typescript
// En tests de integracion del dashboard, mockear MSAL pero verificar
// que los endpoints de cloud-api exigen autenticacion real
it('GET /agents sin token retorna 401', async () => {
  const res = await request(app).get('/agents')
  expect(res.status).toBe(401)
})

it('GET /agents con token valido retorna 200', async () => {
  // Usar token de prueba con Azure Entra ID real o mock JWT firmado
  const res = await request(app)
    .get('/agents')
    .set('Authorization', `Bearer ${validToken}`)
  expect(res.status).toBe(200)
})
```

### Donde ubicar los tests de integracion

```
packages/cloud-api/src/__tests__/integration/
  ├── metrics-e2e.test.ts          # HIST-023 + HIST-024
  ├── alerts-e2e.test.ts           # HIST-025
  ├── approvals-e2e.test.ts        # HIST-034 a HIST-038
  ├── diagnostics-e2e.test.ts      # HIST-039 a HIST-042
  └── ...

packages/agent/src/__tests__/integration/
  ├── metrics-collector-real.test.ts    # HIST-023 (OpenCode real)
  ├── ai-batch-collector-real.test.ts   # HIST-023 T3 (OpenCode real)
  └── ...
```

### Variables de entorno para tests de integracion

Los tests de integracion leen directamente del `.env` en la raiz del monorepo. El setup existente ya usa:

```typescript
export const TEST_DB_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents'
```

Para Service Bus y OpenAI en tests de integracion:
```typescript
const SB_CONN = process.env.AZURE_SERVICEBUS_CONNECTION_STRING
const OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT
// Si no estan disponibles (CI sin secretos), skip el test:
const itReal = SB_CONN ? it : it.skip
```

### Regla de oro: dos niveles de tests

Para CADA componente implementado:

1. **Unit test** (con mocks de DI): rapidez, aislamiento, cubre edge cases
2. **Integration test** (infra real): valida que el sistema funciona de punta a punta

**Ambos deben pasar antes del commit.**

---

## TDD Estricto (NO NEGOCIABLE)

**TODO el codigo se escribe con Test-Driven Development. Sin excepciones.**

```
CICLO TDD (repetir para CADA pieza de funcionalidad):

1. RED   - Escribe UN test que describe el comportamiento esperado
         - Ejecuta el test -> DEBE FALLAR (si pasa, el test no vale)
         - El test debe ser especifico y testear UNA cosa

2. GREEN - Escribe el MINIMO codigo para que el test pase
         - No escribas codigo "extra" ni "por si acaso"
         - No refactorices aun
         - Ejecuta el test -> DEBE PASAR

3. REFACTOR - Limpia el codigo sin cambiar comportamiento
            - Ejecuta los tests -> DEBEN SEGUIR PASANDO
            - Elimina duplicacion, mejora nombres, extrae funciones
```

**Reglas TDD inquebrantables:**
- **NUNCA escribas codigo de produccion sin un test que falle primero**
- **NUNCA escribas mas de un test que falle a la vez** (uno rojo a la vez)
- **NUNCA avances al siguiente test sin que el anterior este verde**
- **Los tests se ejecutan despues de CADA cambio** (`pnpm --filter @it-agents/[package] test`)
- **Si piensas "esto es tan simple que no necesita test"**: NECESITA TEST
- **Si piensas "escribo el codigo primero y luego el test"**: NO. Test primero. SIEMPRE.

**Patron de unit tests del proyecto (Vitest):**
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

describe('NombreModulo', () => {
  const mockDep = { method: vi.fn() }

  beforeEach(() => { vi.clearAllMocks() })

  it('should [comportamiento esperado] when [condicion]', async () => {
    // Arrange
    mockDep.method.mockResolvedValue(expected)
    // Act
    const result = await functionUnderTest(input, { dep: mockDep })
    // Assert
    expect(result).toEqual(expected)
    expect(mockDep.method).toHaveBeenCalledWith(expectedArgs)
  })
})
```

**Verificacion continua:**
```bash
# Despues de CADA ciclo RED-GREEN-REFACTOR:
pnpm --filter @it-agents/[package] test

# Antes de commit (unit + integracion):
pnpm --filter @it-agents/[package] test && pnpm typecheck
```

---

## Reglas de Codigo

1. **NUNCA inventes rutas de ficheros.** Usa Glob/Read para verificar.
2. **NUNCA escribas codigo sin tests primero** (TDD estricto).
3. **Sigue los patrones existentes**: inyeccion de deps, TypedEventEmitter, repositorios con Pool.
4. **RLS siempre**: toda tabla nueva debe tener `FORCE ROW LEVEL SECURITY` y policies.
5. **Tipos en shared**: los tipos compartidos entre agent y cloud van en `@it-agents/shared`.
6. **No over-engineering**: implementa solo lo que pide la HU, nada mas.
7. **Commits atomicos**: un commit por tarea, no por HU completa.
8. **Branch strategy**: cada tarea en su branch, PR a branch de la HU, merge final a main.

---

## Reglas de OpenCode (para HUs del agent)

1. El agente usa `@opencode-ai/sdk` para interactuar con el runtime de OpenCode.
2. `opencode serve` se inicia como proceso hijo del agente y escucha en localhost.
3. Para enviar prompts: `client.session.prompt()` con `format: { type: "json_schema", schema }` para structured output.
4. Los prompts deben ser claros, especificos, y pedir respuesta en JSON.
5. Para metricas rutinarias (CPU, memoria): usar `os` module de Node.js directamente (sin LLM).
6. Para metricas complejas (disco, red, servicios): usar prompts IA via OpenCode.
7. Para custom metrics: el tenant escribe prompts, no scripts.
8. Configurar permisos de OpenCode por modo: `analysis` (read-only), `action` (write limitado), `maintenance` (con approval).
9. **En tests de integracion del agent**: usar OpenCode REAL (`createOpencode({ port: 4097 })`), no mocks.

---

## Reglas de Gemini Review

- **Modelo**: `gemini-3-flash-preview` (NO usar gemini-2.5, esta obsoleto)
- **Herramienta**: `mcp__coaia-gemini-cli__ask-gemini`
- **Cuando**: tras hacer plan (ANTES de implementar), y cada 3 tareas completadas para revision de coherencia
- **Si Gemini no esta disponible**: continuar sin revision, marcar como "pendiente de revision Gemini"

---

## Seleccion de la Siguiente HU

### Criterios de seleccion (en orden de prioridad)

1. **Dependencias**: la HU no debe depender de HUs no completadas
2. **Fase**: priorizar HUs de fases anteriores
3. **Impacto**: priorizar HUs que desbloquean mas HUs dependientes

### HUs Pendientes (25 HUs, 160 SP)

Consulta `docs/backlog/stories/INDEX.md`. Orden por dependencias:

**Fase 4 - Monitoreo y metricas IA (primero, desbloquea Fases 5 y 7):**
1. **HIST-023** - Metricas del agent via prompts IA + OpenCode (tests reales con OpenCode)
2. **HIST-024** - Ingesta metricas en cloud PostgreSQL (tests reales con Service Bus + BD)
3. **HIST-025** - Sistema de alertas con analisis IA (tests reales end-to-end)

**Fase 5 - Dashboard MVP (en paralelo con Fase 6 una vez Fase 4 done):**
4. **HIST-027** - Setup React con Entra ID (aqui `/interface-design:init`)
5. **HIST-028** - Pagina lista de agents
6. **HIST-029** - WebSocket realtime
7. **HIST-030** - Detalle agent con metricas
8. **HIST-031** - Envio de prompts IA desde dashboard
9. **HIST-032** - Home/Overview
10. **HIST-033** - Gestion tareas cron en dashboard

**Fase 6 - Human-in-the-loop:**
11. **HIST-034** - Modelo de datos approval requests
12. **HIST-035** - Approval policies por tenant
13. **HIST-036** - Flujo de aprobacion agent -> cloud
14. **HIST-037** - Pagina de aprobaciones en dashboard
15. **HIST-038** - Audit trail de aprobaciones

**Fase 7 - Diagnostico IA:**
16. **HIST-039** - Integracion Azure OpenAI (tests reales con Azure AI Foundry del .env)
17. **HIST-040** - Recoleccion de contexto para diagnostico IA
18. **HIST-041** - Flujo completo de diagnostico en dashboard
19. **HIST-042** - Historial de diagnosticos con feedback

**Fase 8 - Polish y produccion:**
20. **HIST-043** - Gestion de usuarios y roles
21. **HIST-045** - Actualizacion remota agents: notificacion y descarga
22. **HIST-046** - Actualizacion remota agents: restart y rollback
23. **HIST-047** - Tenant onboarding y limites
24. **HIST-048** - Settings del tenant en dashboard
25. **HIST-050** - Health checks y observabilidad del cloud

---

## Progreso

Antes de cada iteracion, muestra:

```
=== PROGRESO ===
Completadas: X/48 (Y%)
Fase actual: Z
Siguiente HU: HIST-XXX
Skills invocadas esta iteracion: [lista]
Tests de integracion ejecutados: si/no (infra: PostgreSQL=ok/ko, ServiceBus=ok/ko, OpenCode=ok/ko)
Revision Gemini pendiente: si/no
================
```

---

## Condicion de Finalizacion

Cuando TODAS las HUs esten marcadas como "Done" en INDEX.md:

1. Revision final con Gemini de las ultimas HUs implementadas
2. `pnpm test` en la raiz -> todos los unit tests pasan
3. Tests de integracion reales pasan contra PostgreSQL local, Service Bus y OpenCode
4. `pnpm typecheck` -> sin errores
5. Git log muestra commits atomicos por tarea

<promise>ALL USER STORIES IMPLEMENTED AND TESTED - UNIT + REAL INTEGRATION</promise>

---

## Referencia Rapida de Ficheros

| Fichero | Proposito |
|---------|-----------|
| `docs/backlog/stories/INDEX.md` | Estado de todas las HUs |
| `docs/backlog/stories/HIST-XXX-*.md` | Detalle de cada HU |
| `docs/plans/2026-02-13-functional-design.md` | Diseno funcional completo |
| `.env` | Variables de infra real (DB, Service Bus, Azure OpenAI) |
| `docker-compose.yml` | `docker compose up -d postgres` para BD local |
| `packages/shared/src/types/` | Tipos compartidos |
| `packages/agent/src/services/` | Servicios del agente |
| `packages/cloud-api/src/services/` | Servicios del cloud |
| `packages/cloud-api/src/routes/` | Endpoints REST |
| `packages/cloud-api/src/repositories/` | Acceso a BD |
| `packages/cloud-api/src/migrations/` | Migraciones SQL |
| `packages/cloud-api/src/__tests__/helpers/integration-setup.ts` | Setup BD de integracion (reusar) |
| `packages/cloud-api/src/__tests__/integration/` | Tests e2e existentes (seguir patron) |
| `.interface-design/system.md` | Direccion de diseno (se crea en HIST-027) |

## Referencia de Skills

| Skill | Cuando usarla |
|-------|---------------|
| `/superpowers:brainstorming` | ANTES de cada tarea, SIEMPRE |
| `mcp__coaia-gemini-cli__ask-gemini` | Tras brainstorming, ANTES de implementar; y cada 3 tareas |
| `/superpowers:test-driven-development` | Al empezar a implementar, SIEMPRE |
| `/superpowers:systematic-debugging` | Cuando algo falla inesperadamente |
| `/superpowers:verification-before-completion` | ANTES de commit, SIEMPRE (incluye tests de integracion) |
| `/superpowers:finishing-a-development-branch` | Al completar todas las tareas de una HU |
| `/code-review` | Tras verificacion, ANTES de commit |
| `/interface-design:init` | Primera HU de dashboard (HIST-027) |
| `/interface-design:critique` | Tras implementar componentes UI |
| `/interface-design:audit` | Periodicamente para coherencia de diseno |
