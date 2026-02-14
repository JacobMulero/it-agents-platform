# HIST-025: Sistema de alertas basico

> **Estado**: Pendiente de sprint planning
> **Fase**: 4 - Monitoreo y metricas
> **Depende de**: [HIST-024](./HIST-024-ingesta-metricas-cloud.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** configurar alertas sobre metricas **para** ser notificado cuando algo va mal en mis servidores

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-024 el cloud almacena metricas en PostgreSQL con indices optimizados y API de consulta. Los operadores pueden ver metricas pero no hay forma de ser notificados proactivamente cuando un valor se sale de rango. Se necesita un sistema de alertas que evalue reglas periodicamente y genere alertas cuando se cumplen las condiciones.

### Objetivo
Sistema de alertas en el package `cloud-api` que:
1. Permite CRUD de alert rules con tres tipos: threshold, absence, change
2. Evalua reglas periodicamente contra metricas recientes
3. Genera alertas con estado `active` que se auto-resuelven cuando la condicion deja de cumplirse
4. Detecta flapping (alertas que se disparan y resuelven repetidamente)
5. Expone API REST para gestion de reglas y consulta de alertas

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Operador crea alert rule via API:
  POST /alert-rules
  {
    "agent_id": "uuid" | null (all agents),
    "metric_name": "cpu.usage_percent",
    "type": "threshold",
    "condition": { "operator": ">", "value": 90 },
    "duration": "5m",          // condicion sostenida
    "severity": "critical",
    "name": "CPU alta en produccion",
    "enabled": true
  }
      |
  Rule almacenada en tabla alert_rules (con tenant_id via RLS)
      |
  ┌─────────────────────────────────────────────────┐
  │ AlertEvaluationJob (cada 30s):                  │
  │                                                 │
  │   Para cada rule habilitada:                    │
  │     |                                           │
  │     Consultar metricas recientes                │
  │     (ultimos N minutos segun rule.duration)     │
  │     |                                           │
  │     [Tipo de rule?]                             │
  │       |          |           |                  │
  │   threshold  absence     change                 │
  │       |          |           |                  │
  │   valor >    no hay      metrica                │
  │   umbral     metricas    cambio de              │
  │   durante    en periodo  valor                  │
  │   duration              (ej: running            │
  │       |          |       -> stopped)            │
  │       |          |           |                  │
  │     [Condicion cumplida?]                       │
  │       |              |                          │
  │      Si             No                          │
  │       |              |                          │
  │   [Alerta ya       [Alerta activa?]             │
  │    activa?]          |         |                │
  │     |     |         Si        No               │
  │    Si    No          |         |                │
  │     |     |      Auto-resolve  Nada             │
  │   Nada  Crear     (estado ->                    │
  │         alerta    'resolved')                   │
  │         'active'     |                          │
  │              [Flapping?]                        │
  │              (>3 resolve en 30min)              │
  │                |          |                     │
  │               Si         No                    │
  │                |          |                     │
  │            Marcar       Normal                  │
  │            'flapping'   resolve                 │
  │            + suprimir                           │
  │            nuevas alertas                       │
  │            temporalmente                        │
  └─────────────────────────────────────────────────┘
      |
  API: GET /alerts -> lista alertas activas/resueltas
  API: GET /alert-rules -> lista reglas
  API: POST /alert-rules -> crear regla
  API: PUT /alert-rules/:id -> modificar regla
  API: DELETE /alert-rules/:id -> eliminar regla
  API: POST /alerts/:id/acknowledge -> marcar como vista
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   ├── alerts/
│   │   ├── index.ts                          # Re-exporta
│   │   ├── alert-rule-service.ts            # CRUD de reglas
│   │   ├── alert-evaluation-job.ts          # Evaluacion periodica
│   │   ├── alert-evaluators/
│   │   │   ├── base-evaluator.ts             # Interfaz y clase base
│   │   │   ├── threshold-evaluator.ts        # Evaluador de threshold
│   │   │   ├── absence-evaluator.ts          # Evaluador de ausencia
│   │   │   ├── change-evaluator.ts           # Evaluador de cambio
│   │   │   └── index.ts                      # Factory de evaluadores
│   │   ├── flapping-detector.ts             # Deteccion de flapping
│   │   └── alert-state-machine.ts           # Estados: active/resolved/acknowledged/suppressed
│   └── ...
├── routes/
│   ├── alert-rules.ts                        # CRUD endpoints
│   └── alerts.ts                             # Consulta/acknowledge endpoints
├── repositories/
│   ├── alert-rules-repository.ts            # Data access para reglas
│   └── alerts-repository.ts                 # Data access para alertas
├── migrations/
│   ├── 00X_create_alert_rules.ts            # Tabla de reglas
│   └── 00Y_create_alerts.ts                 # Tabla de alertas
└── __tests__/
    ├── services/
    │   └── alerts/
    │       ├── alert-rule-service.test.ts
    │       ├── alert-evaluation-job.test.ts
    │       ├── alert-evaluators/
    │       │   ├── threshold-evaluator.test.ts
    │       │   ├── absence-evaluator.test.ts
    │       │   └── change-evaluator.test.ts
    │       ├── flapping-detector.test.ts
    │       └── alert-state-machine.test.ts
    ├── routes/
    │   ├── alert-rules.test.ts
    │   └── alerts.test.ts
    └── repositories/
        ├── alert-rules-repository.test.ts
        └── alerts-repository.test.ts
```

</details>

---

## Fuera de Alcance

- Alertas compuestas (AND/OR de condiciones) - Fase Futura
- Notificaciones externas (email, Slack, webhooks) - Fase Futura
- Triggering automatico de diagnostico IA al dispararse alerta (HIST-039)
- Triggering automatico de acciones correctivas (HIST-036 human-in-the-loop)
- Visualizacion de alertas en dashboard (HIST-032)
- Notificaciones via WebSocket al dashboard (HIST-029 proporcionara la infraestructura)
- Alertas sobre metricas del propio cloud (HIST-050)
- Escalado de alertas (notificar a distintas personas segun severidad/tiempo)

---

## Acceptance Criteria

- [ ] CRUD de alert rules: POST /alert-rules (crear), GET /alert-rules (listar), GET /alert-rules/:id (detalle), PUT /alert-rules/:id (modificar), DELETE /alert-rules/:id (eliminar)
- [ ] Tres tipos de rules soportados: `threshold` (valor supera umbral durante duracion), `absence` (no se reciben metricas en periodo), `change` (metrica cambia de valor, ej: servicio running -> stopped)
- [ ] Cada rule incluye: name, agent_id (o null para todos), metric_name, type, condition, duration, severity (info/warning/critical), enabled
- [ ] Evaluacion periodica de reglas cada 30 segundos contra metricas recientes en PostgreSQL
- [ ] Al cumplirse condicion: crear alerta con estado `active` en tabla `alerts`
- [ ] Auto-resolve: cuando la condicion deja de cumplirse, alerta transiciona a estado `resolved` con `resolved_at` timestamp
- [ ] Flapping detection: si una alerta se resuelve y redispara > 3 veces en 30 minutos, marcar como `suppressed` y no generar nuevas alertas hasta que se estabilice
- [ ] API: GET /alerts con filtros por status (active/resolved/acknowledged), severity, agent_id, date range
- [ ] API: POST /alerts/:id/acknowledge para que el operador marque la alerta como vista
- [ ] RLS en ambas tablas (alert_rules y alerts) con FORCE ROW LEVEL SECURITY
- [ ] Validacion: rule.duration minimo 30s, condition.value numerico para threshold, metric_name no vacio
- [ ] Logs de cada evaluacion con alertas disparadas/resueltas con nivel INFO

---

## Notas Tecnicas

- **Evaluacion eficiente**: el job de evaluacion no debe hacer una query por rule. Agrupar rules por metric_name y agent_id para reducir queries. Ejemplo: si hay 10 rules sobre `cpu.usage_percent`, una sola query trae las metricas y se evaluan las 10 rules en memoria.
- **Tablas**:
  - `alert_rules`: id, tenant_id, agent_id (nullable), metric_name, type (enum), condition (JSONB), duration_seconds, severity (enum), name, description, enabled, created_at, updated_at
  - `alerts`: id, tenant_id, agent_id, rule_id (FK), status (enum: active/resolved/acknowledged/suppressed), severity, metric_name, metric_value (valor que disparo), threshold_value, message, fired_at, resolved_at, acknowledged_at, acknowledged_by, flap_count, created_at
- **Threshold evaluator**: consultar metricas de los ultimos `duration_seconds`, verificar que TODOS los valores cumplen la condicion (no solo el ultimo). Esto evita disparos por spike puntual.
- **Absence evaluator**: consultar timestamp de la ultima metrica del tipo indicado. Si `now() - last_metric_at > duration`, disparar. Cuidado: distinguir entre "agent offline" (no envia nada) y "metrica ausente" (agent envia otras metricas pero no esta).
- **Change evaluator**: almacenar el ultimo valor conocido de la metrica. Si el nuevo valor es diferente, disparar. Usar `condition.from` y `condition.to` opcionales para filtrar cambios especificos (ej: solo alertar si cambia de `running` a `stopped`). Para metricas numericas, usar `condition.change_percent` (ej: cambio > 20%).
- **Flapping**: mantener un contador de `fire/resolve` por alerta en los ultimos 30 minutos. Si supera 3 ciclos, marcar como `suppressed`. Dejar de suprimir despues de 15 minutos sin cambios. Implementar con ventana deslizante (array de timestamps de cambios de estado).
- **State machine de alerta**: `active` -> `resolved` (auto-resolve) -> `active` (redisparo). `active` -> `acknowledged` (operador). `acknowledged` -> `resolved`. `active`/`resolved` -> `suppressed` (flapping). `suppressed` -> `active` (tras cooldown).
- **Concurrencia**: el evaluation job debe ser singleton (usar advisory lock de PostgreSQL) para evitar alertas duplicadas en multi-instancia.
- **Riesgo**: si el evaluation job tarda > 30s (muchas rules), se solapan ejecuciones. Mitigar con lock + skip si ya hay una ejecucion en curso. Monitorizar duracion del job.
- **Volumen**: con 100 agents y 10 rules por agent = 1000 rules. Agrupando por metric_name, son ~10 queries de metricas por ciclo. PostgreSQL maneja esto sin problema.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/alerts/alert-rule-service.ts` [POR CREAR] | CREAR | CRUD de reglas de alerta |
| `packages/cloud-api/src/services/alerts/alert-evaluation-job.ts` [POR CREAR] | CREAR | Job de evaluacion periodica |
| `packages/cloud-api/src/services/alerts/alert-evaluators/base-evaluator.ts` [POR CREAR] | CREAR | Interfaz y clase base de evaluador |
| `packages/cloud-api/src/services/alerts/alert-evaluators/threshold-evaluator.ts` [POR CREAR] | CREAR | Evaluador de threshold |
| `packages/cloud-api/src/services/alerts/alert-evaluators/absence-evaluator.ts` [POR CREAR] | CREAR | Evaluador de ausencia |
| `packages/cloud-api/src/services/alerts/alert-evaluators/change-evaluator.ts` [POR CREAR] | CREAR | Evaluador de cambio de valor |
| `packages/cloud-api/src/services/alerts/alert-evaluators/index.ts` [POR CREAR] | CREAR | Factory de evaluadores |
| `packages/cloud-api/src/services/alerts/flapping-detector.ts` [POR CREAR] | CREAR | Deteccion de flapping |
| `packages/cloud-api/src/services/alerts/alert-state-machine.ts` [POR CREAR] | CREAR | State machine de alertas |
| `packages/cloud-api/src/services/alerts/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/routes/alert-rules.ts` [POR CREAR] | CREAR | Endpoints CRUD de reglas |
| `packages/cloud-api/src/routes/alerts.ts` [POR CREAR] | CREAR | Endpoints consulta/acknowledge |
| `packages/cloud-api/src/repositories/alert-rules-repository.ts` [POR CREAR] | CREAR | Data access para reglas |
| `packages/cloud-api/src/repositories/alerts-repository.ts` [POR CREAR] | CREAR | Data access para alertas |
| `packages/cloud-api/src/migrations/00X_create_alert_rules.ts` [POR CREAR] | CREAR | Migracion tabla alert_rules |
| `packages/cloud-api/src/migrations/00Y_create_alerts.ts` [POR CREAR] | CREAR | Migracion tabla alerts |
| `packages/shared/src/types/alerts.ts` [POR CREAR] | CREAR | AlertRule, Alert, AlertSeverity, AlertStatus types |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de alertas |
| `packages/cloud-api/src/__tests__/services/alerts/alert-rule-service.test.ts` [POR CREAR] | CREAR | Tests CRUD reglas |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluation-job.test.ts` [POR CREAR] | CREAR | Tests evaluacion |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluators/threshold-evaluator.test.ts` [POR CREAR] | CREAR | Tests threshold |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluators/absence-evaluator.test.ts` [POR CREAR] | CREAR | Tests absence |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluators/change-evaluator.test.ts` [POR CREAR] | CREAR | Tests change |
| `packages/cloud-api/src/__tests__/services/alerts/flapping-detector.test.ts` [POR CREAR] | CREAR | Tests flapping |
| `packages/cloud-api/src/__tests__/services/alerts/alert-state-machine.test.ts` [POR CREAR] | CREAR | Tests state machine |
| `packages/cloud-api/src/__tests__/routes/alert-rules.test.ts` [POR CREAR] | CREAR | Tests endpoints reglas |
| `packages/cloud-api/src/__tests__/routes/alerts.test.ts` [POR CREAR] | CREAR | Tests endpoints alertas |

</details>

---

## Tareas

### Tarea 1: Crear migraciones y tipos compartidos para alertas

**Bloqueada por**: ninguna (HIST-024 debe estar completada)

#### Branch Strategy
```
feature/HIST-025-sistema-alertas                       <- branch de la HU
 └── feature/HIST-025-T1-migraciones-tipos             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Definir en `@it-agents/shared` los tipos `AlertRule`, `AlertRuleType`, `AlertCondition`, `Alert`, `AlertStatus`, `AlertSeverity`. Crear migraciones para tablas `alert_rules` y `alerts` con RLS, indices y enums. Implementar repositories con CRUD basico.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `alert-rules-repository.test.ts` - INSERT alert_rule sin `SET app.current_tenant_id` -> falla por RLS |
| RED 2 | Escribir test: INSERT rule con tenant_id correcto -> exito, devuelve rule con id |
| RED 3 | Escribir test: SELECT rules de tenant A no incluye rules de tenant B (RLS isolation) |
| RED 4 | Escribir test: `alerts-repository.test.ts` - INSERT alerta con rule_id valido -> exito |
| RED 5 | Escribir test: UPDATE alerta status de `active` a `resolved` -> actualiza resolved_at |
| GREEN | Crear migraciones, tipos en shared, repositories |
| REFACTOR | Verificar que todos los enums estan correctamente definidos, indices son utiles |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "alert.*repository"` -> pasan
- Migraciones ejecutan sin errores
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migraciones en PostgreSQL local -> verificar tablas con `\d+ alert_rules` y `\d+ alerts`

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T1-migraciones-tipos` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar esquema de tablas, enums, JSONB para condiciones
3. **Entrar en plan mode** -> disenar modelo de datos completo
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-025-sistema-alertas`

---

### Tarea 2: Implementar CRUD de alert rules y API REST

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-025-sistema-alertas                        <- branch de la HU
 └── feature/HIST-025-T2-crud-rules                     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `AlertRuleService` con CRUD completo. Validar condiciones segun tipo de rule (threshold requiere operator y value, absence requiere solo duration, change requiere opcionalmente from/to). Implementar endpoints REST: POST/GET/PUT/DELETE /alert-rules. Incluir endpoint GET /alerts para listar alertas con filtros.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `alert-rule-service.test.ts` - crear rule tipo threshold con operator ">" y value 90 -> exito |
| RED 2 | Escribir test: crear rule tipo threshold sin value -> falla validacion |
| RED 3 | Escribir test: crear rule con duration < 30s -> falla validacion |
| RED 4 | Escribir test: `alert-rules.test.ts` (route) - POST /alert-rules con body valido -> 201 con rule creada |
| RED 5 | Escribir test: GET /alert-rules -> 200 con array de rules del tenant |
| RED 6 | Escribir test: DELETE /alert-rules/:id de otro tenant -> 404 (RLS) |
| RED 7 | Escribir test: `alerts.test.ts` (route) - GET /alerts?status=active -> 200 con alertas activas |
| RED 8 | Escribir test: POST /alerts/:id/acknowledge -> 200, alerta con status acknowledged |
| GREEN | Implementar AlertRuleService, routes, validaciones |
| REFACTOR | Extraer validaciones a funciones reutilizables, verificar respuestas de error consistentes |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "alert-rule-service\|alert.*route"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear rule via curl -> verificar en BD
- Listar rules -> verificar que solo muestra las del tenant autenticado

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T2-crud-rules` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar validaciones por tipo, formato de API
3. **Entrar en plan mode** -> disenar API contract, validaciones
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-025-sistema-alertas`

---

### Tarea 3: Implementar evaluadores de alertas (threshold, absence, change)

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-025-sistema-alertas                          <- branch de la HU
 └── feature/HIST-025-T3-evaluators                       <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar los tres evaluadores de alertas como clases que extienden `BaseEvaluator`. Cada evaluador recibe metricas recientes y una rule, y devuelve si la condicion se cumple. `ThresholdEvaluator`: todos los valores en la ventana de duracion cumplen la condicion (>, <, >=, <=, ==). `AbsenceEvaluator`: no hay metricas en el periodo. `ChangeEvaluator`: el valor mas reciente difiere del anterior (opcionalmente filtrado por from/to).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `threshold-evaluator.test.ts` - rule "cpu > 90% for 5m", metricas ultimos 5min todas > 90 -> `evaluate()` devuelve `{triggered: true, value: 95}` |
| RED 2 | Escribir test: misma rule, una metrica a 85% en la ventana -> `evaluate()` devuelve `{triggered: false}` (no sostenido) |
| RED 3 | Escribir test: rule "cpu > 90%" con operator "<=" -> evalua correctamente la condicion inversa |
| RED 4 | Escribir test: `absence-evaluator.test.ts` - rule "no disk metrics in 10m", ultima metrica hace 15min -> `{triggered: true}` |
| RED 5 | Escribir test: misma rule, ultima metrica hace 5min -> `{triggered: false}` |
| RED 6 | Escribir test: `change-evaluator.test.ts` - rule "service status changed", valor anterior "running", actual "stopped" -> `{triggered: true, previousValue: "running", currentValue: "stopped"}` |
| RED 7 | Escribir test: misma rule con from="running" to="stopped", cambio de "stopped" a "running" -> `{triggered: false}` (no coincide con el cambio esperado) |
| GREEN | Implementar ThresholdEvaluator, AbsenceEvaluator, ChangeEvaluator |
| REFACTOR | Extraer logica compartida a BaseEvaluator, verificar edge cases de ventanas vacias |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "threshold-evaluator\|absence-evaluator\|change-evaluator"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Inyectar metricas de prueba en BD y ejecutar evaluadores manualmente -> verificar resultados

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T3-evaluators` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar logica de evaluacion, edge cases de ventanas temporales
3. **Entrar en plan mode** -> disenar API de evaluadores, formato de resultado
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-025-sistema-alertas`

---

### Tarea 4: Implementar job de evaluacion, state machine y flapping detection

**Bloqueada por**: Tarea 2, Tarea 3

#### Branch Strategy
```
feature/HIST-025-sistema-alertas                             <- branch de la HU
 └── feature/HIST-025-T4-evaluation-job                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `AlertEvaluationJob` que corre cada 30s: obtiene rules habilitadas, agrupa por metric_name, consulta metricas, evalua cada rule con su evaluador correspondiente, crea/resuelve alertas. Implementar `AlertStateMachine` para gestionar transiciones de estado. Implementar `FlappingDetector` que detecta ciclos fire/resolve repetidos y suprime alertas. Usar advisory lock de PostgreSQL para singleton en multi-instancia.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `alert-evaluation-job.test.ts` - una rule threshold habilitada, metricas cumplen condicion -> se crea alerta con status `active` |
| RED 2 | Escribir test: alerta activa, metricas ya no cumplen condicion -> alerta transiciona a `resolved` |
| RED 3 | Escribir test: alerta ya activa para la misma rule y agent -> no se crea duplicada |
| RED 4 | Escribir test: rule con agent_id null -> evalua para todos los agents del tenant |
| RED 5 | Escribir test: `alert-state-machine.test.ts` - transicion `active -> resolved` -> OK; `resolved -> active` -> OK (redisparo); `active -> active` -> no-op |
| RED 6 | Escribir test: `flapping-detector.test.ts` - alerta con 4 ciclos fire/resolve en 30min -> `isFlapping()` devuelve true |
| RED 7 | Escribir test: alerta flapping -> nueva alerta se crea con status `suppressed` en vez de `active` |
| RED 8 | Escribir test: `alert-evaluation-job.test.ts` - dos ejecuciones del job simultaneas (con mock de advisory lock) -> solo una ejecuta |
| GREEN | Implementar AlertEvaluationJob, AlertStateMachine, FlappingDetector |
| REFACTOR | Optimizar queries agrupadas, verificar que el job completa en < 30s con 1000 rules |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "alert-evaluation-job\|alert-state-machine\|flapping"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear rule, inyectar metricas que disparan alerta -> verificar que alerta aparece en BD
- Inyectar metricas que resuelven -> verificar auto-resolve
- Disparar y resolver repetidamente -> verificar que flapping detection funciona

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T4-evaluation-job` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar evaluacion agrupada, advisory locks, flapping algorithms
3. **Entrar en plan mode** -> disenar pipeline de evaluacion, state machine transitions
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-025-sistema-alertas`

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
