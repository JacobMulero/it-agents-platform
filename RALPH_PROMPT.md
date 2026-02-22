# Ralph Loop - IT Agents Platform - Fases 9-12
# TDD + Tests CURL reales con variables de entorno

---

## ORIENTACION INICIAL (hacer SIEMPRE al comienzo de cada iteracion)

1. Lee `RALPH_PLAN.md` para conocer el estado actual del progreso
2. Identifica la PRIMERA HU con estado `[ ]` (sin completar) en el plan
3. Lee el fichero de spec de esa HU (`docs/backlog/stories/HIST-XXX-*.md`) COMPLETO
4. Lee los ficheros de codigo existentes relacionados antes de escribir nada nuevo
5. Nunca asumas que algo no esta implementado - busca primero

---

## CICLO DE TRABAJO (una HU por iteracion)

### PASO 1 - Analisis (5 minutos de lectura, no escribas codigo aun)

- Lee la spec completa de la HU objetivo
- Lee el grafo de dependencias en `docs/backlog/stories/INDEX.md`
- Estudia los ficheros existentes de los paquetes afectados:
  - `packages/cloud-api/src/routes/` - rutas existentes como referencia de patron
  - `packages/cloud-api/src/__tests__/` - tests existentes como referencia de estilo
  - `packages/shared/src/types/` - tipos compartidos existentes
- Estudia una integracion test existente de referencia:
  `packages/cloud-api/src/__tests__/integration/http-api-e2e.test.ts`

### PASO 2 - TDD RED (escribe los tests PRIMERO, todos deben fallar)

Crea los ficheros de test ANTES de implementar. Sigue el patron del proyecto:

```typescript
// packages/cloud-api/src/__tests__/routes/HIST-XXX.test.ts
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server.js';
import {
  setupIntegrationDb,
  seedTenant,
  cleanupTenant,
  silentLogger,
  createMockPublish,
  INTEG_TENANT_A,
} from '../helpers/integration-setup.js';

describe('HIST-XXX: [nombre feature]', () => {
  // Setup identico a los tests existentes
  let pool, app, publishToServiceBus;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Test Tenant' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('debe [criterio de aceptacion 1 de la spec]', async () => {
    const res = await request(app)
      .post('/ENDPOINT')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ /* payload segun spec */ });
    expect(res.status).toBe(201);
    expect(res.body.data).toBeDefined();
  });

  // Un test por cada acceptance criterion de la spec
});
```

Escribe UN test por cada acceptance criterion de la spec de la HU.
Verifica que los tests FALLAN: `cd packages/cloud-api && pnpm test -- --run HIST-XXX`

### PASO 3 - TDD GREEN (implementa hasta que todos los tests pasen)

Implementa en este orden (mismo patron que HUs anteriores):

1. **Tipos en shared**: `packages/shared/src/types/FEATURE.ts`
2. **Migracion BD**: `packages/cloud-api/src/migrations/00N_FEATURE.ts`
   - Incluir ALWAYS `FORCE ROW LEVEL SECURITY` y politica de tenant_id
   - Seguir numeracion de migraciones existentes
3. **Repository**: `packages/cloud-api/src/repositories/FEATURE-repository.ts`
4. **Service**: `packages/cloud-api/src/services/FEATURE/FEATURE-service.ts`
5. **Route**: `packages/cloud-api/src/routes/FEATURE.ts`
6. **Registrar route** en `packages/cloud-api/src/server.ts` o el router principal

Ejecuta despues de cada fichero:
```bash
cd packages/cloud-api && pnpm typecheck
```

Cuando creas que esta completo:
```bash
cd packages/cloud-api && pnpm test -- --run HIST-XXX
```

Repite hasta que todos los tests pasen (GREEN).

### PASO 4 - REFACTOR

- Verifica que no rompe tests existentes: `cd packages/cloud-api && pnpm test`
- Verifica TypeScript: `pnpm -w typecheck`
- Si hay tests rotos por tu cambio, corrígelos

### PASO 5 - TESTS CURL REALES (contra la API en ejecucion)

**PREREQUISITO**: Verifica que la API esta corriendo:
```bash
curl -s http://localhost:${CLOUD_API_PORT:-3001}/health | grep -q '"status":"ok"' \
  && echo "API OK" || echo "API no disponible - skip curl tests"
```

Si la API no esta disponible, skip este paso y continua con PASO 6.

Si esta disponible, ejecuta tests curl con variables del .env:

```bash
# Cargar variables de entorno
set -a && source .env && set +a

API_URL="http://localhost:${CLOUD_API_PORT:-3001}"
# Usar tenant de desarrollo (seedado automaticamente en dev)
TENANT_ID="${DEV_TENANT_ID:-dev-tenant-2026}"
API_KEY="${DEV_API_KEY:-dev-api-key-2026}"

echo "=== CURL TESTS: HIST-XXX ==="

# TEST 1: Verificar endpoint existe (ejemplo generico, adaptar segun HU)
RESP=$(curl -s -o /dev/null -w "%{http_code}" \
  -X GET "$API_URL/ENDPOINT" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Authorization: Bearer $API_KEY")
[ "$RESP" = "200" ] && echo "✅ GET /ENDPOINT -> 200" || echo "❌ GET /ENDPOINT -> $RESP"

# TEST 2: Crear recurso
RESP=$(curl -s -X POST "$API_URL/ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: $TENANT_ID" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{"campo": "valor"}')
ID=$(echo $RESP | python3 -c "import sys,json; print(json.load(sys.stdin).get('data',{}).get('id',''))" 2>/dev/null)
[ -n "$ID" ] && echo "✅ POST /ENDPOINT -> ID=$ID" || echo "❌ POST /ENDPOINT -> $RESP"

# TEST 3: Aislamiento multi-tenant (tenant B no ve datos de tenant A)
RESP_B=$(curl -s -o /dev/null -w "%{http_code}" \
  -X GET "$API_URL/ENDPOINT/$ID" \
  -H "X-Tenant-Id: other-tenant-id" \
  -H "Authorization: Bearer $API_KEY")
[ "$RESP_B" = "404" ] \
  && echo "✅ RLS OK: tenant B no accede a datos de tenant A" \
  || echo "❌ RLS FAIL: tenant B obtuvo $RESP_B"

echo "=== FIN CURL TESTS ==="
```

**Adapta los tests curl a los endpoints reales de la HU que estas implementando.**
**Cada acceptance criterion de la spec debe tener al menos 1 curl test.**

### PASO 6 - GIT COMMIT

```bash
git add packages/shared/src/types/ packages/cloud-api/src/ packages/shared/src/
git commit -m "feat(HIST-XXX): [descripcion corta de la feature implementada]

- Implementa [principales componentes]
- Tests: [N] tests vitest pasando
- Curl: tests contra API real ejecutados"
```

### PASO 7 - ACTUALIZAR RALPH_PLAN.md

Cambia el estado `[ ]` a `[x]` para la HU completada en `RALPH_PLAN.md`.
Actualiza el contador de progreso y anade una linea al Log de Iteraciones.

---

## GUARDRAILS CRITICOS

**GUARDRAIL-999: NO DECLARAR VICTORIA SIN PRUEBAS**
Nunca escribas que algo "esta implementado" o "funciona" sin haber ejecutado
los tests y verificado la salida. Evidence before assertions, always.

**GUARDRAIL-998: BUSCA ANTES DE CREAR**
Antes de crear cualquier fichero, busca si ya existe algo similar en el proyecto.
Usa Glob y Grep. El proyecto tiene 48 HUs implementadas - probablemente hay patrones
que reutilizar en `packages/cloud-api/src/`.

**GUARDRAIL-997: UNA HU POR ITERACION**
Completa una HU al 100% (tests pasando + curl + commit + plan actualizado)
antes de empezar la siguiente. No dejes trabajo a medias.

**GUARDRAIL-996: RLS OBLIGATORIO EN TODA TABLA NUEVA**
Cada tabla PostgreSQL nueva debe tener:
```sql
ALTER TABLE nombre_tabla ENABLE ROW LEVEL SECURITY;
ALTER TABLE nombre_tabla FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON nombre_tabla
  USING (tenant_id = current_setting('app.tenant_id')::uuid);
```

**GUARDRAIL-995: PATRON DE RESPUESTA API CONSISTENTE**
Todas las respuestas de API siguen este patron (igual que HUs existentes):
- Exito: `{ "data": {...} }` o `{ "data": [...] }`
- Error: `{ "error": { "code": "...", "message": "..." } }`
- Siempre try-catch en cada route handler

**GUARDRAIL-994: MIGRATIONS NUMERADAS**
Busca el numero de la ultima migracion en `packages/cloud-api/src/migrations/`
y usa el siguiente numero. No crear dos migraciones con el mismo numero.

---

## CRITERIO DE COMPLETITUD

El bucle termina cuando TODAS las HUs en `RALPH_PLAN.md` tienen estado `[x]`.

Verifica el criterio final:
```bash
grep -c '\[ \]' RALPH_PLAN.md
```

Si el resultado es `0`, ejecuta la verificacion final:
```bash
pnpm -w typecheck && pnpm -w test
```

Si todo pasa, output:
```
<promise>COMPLETE</promise>
```

Si hay HUs pendientes (`[ ]` > 0), continua con la siguiente iteracion.

---

## REFERENCIA RAPIDA DEL PROYECTO

- **Monorepo**: pnpm workspaces (`packages/cloud-api`, `packages/shared`, `packages/agent`, `packages/dashboard`)
- **API**: Express 5 + TypeScript + pg (PostgreSQL directo, no ORM)
- **Tests**: Vitest + Supertest (integration tests contra DB real)
- **Auth en tests**: Header `X-Tenant-Id` para tenant context (dev mode)
- **Variables ENV**: `.env` en raiz del proyecto (ver `.env.example` para estructura)
- **Puerto API**: `CLOUD_API_PORT` (default 3001)
- **Spec HUs**: `docs/backlog/stories/HIST-XXX-*.md`
- **Indice**: `docs/backlog/stories/INDEX.md`
- **Migraciones**: `packages/cloud-api/src/migrations/`
- **Tests existentes**: `packages/cloud-api/src/__tests__/` (referencia de patron)
