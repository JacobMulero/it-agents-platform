# HIST-025: Sistema de alertas con analisis IA (v2 - IA-first rewrite)

> **Estado**: Pendiente de sprint planning
> **Fase**: 4 - Monitoreo y metricas IA
> **Depende de**: [HIST-024](./HIST-024-ingesta-metricas-cloud.md), [HIST-017](./HIST-017-ejecucion-comandos-agent.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** configurar alertas sobre metricas con analisis IA opcional **para** ser notificado cuando algo va mal y obtener automaticamente un diagnostico inteligente de la causa raiz

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-024 el cloud almacena metricas en PostgreSQL con indices optimizados y API de consulta. Los operadores pueden ver metricas pero no hay forma de ser notificados proactivamente cuando un valor se sale de rango. Se necesita un sistema de alertas que evalue reglas periodicamente y genere alertas cuando se cumplen las condiciones.

Ademas, tras HIST-017 los agents ya pueden recibir y ejecutar prompts IA via OpenCode. Esto permite que, al dispararse una alerta, el cloud envie un prompt de diagnostico al agent afectado para que el propio agente analice la situacion con su runtime IA. No se necesita Azure OpenAI ni ninguna infraestructura IA adicional: el agent ya tiene capacidades IA nativas via OpenCode.

### Objetivo
Sistema de alertas en el package `cloud-api` que:
1. Permite CRUD de alert rules con tres tipos: threshold, absence, change
2. Evalua reglas periodicamente contra metricas recientes
3. Genera alertas con estado `active` que se auto-resuelven cuando la condicion deja de cumplirse
4. Detecta flapping (alertas que se disparan y resuelven repetidamente)
5. **Analisis IA automatico**: cuando una regla tiene `auto_analyze: true` y se dispara, el cloud envia un prompt de diagnostico al agent afectado via el sistema de comandos existente (HIST-016/017). El agent ejecuta el prompt con OpenCode, y el resultado se almacena como `ai_analysis` en la alerta
6. **Prompt personalizable**: cada regla puede tener un `analysis_prompt` opcional que sobreescribe el prompt de diagnostico por defecto
7. **Cooldown de analisis**: maximo 1 analisis por regla por 15 minutos para evitar uso excesivo de LLM
8. Expone API REST para gestion de reglas y consulta de alertas (incluyendo `ai_analysis` cuando disponible)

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
    "enabled": true,
    "auto_analyze": true,      // NUEVO: activar analisis IA
    "analysis_prompt": null    // NUEVO: null = usar prompt por defecto
  }
      |
  Rule almacenada en tabla alert_rules (con tenant_id via RLS)
      |
  +-----------------------------------------------------+
  | AlertEvaluationJob (cada 30s):                       |
  |                                                      |
  |   Para cada rule habilitada:                         |
  |     |                                                |
  |     Consultar metricas recientes                     |
  |     (ultimos N minutos segun rule.duration)           |
  |     |                                                |
  |     [Tipo de rule?]                                  |
  |       |          |           |                       |
  |   threshold  absence     change                      |
  |       |          |           |                       |
  |   valor >    no hay      metrica                     |
  |   umbral     metricas    cambio de                   |
  |   durante    en periodo  valor                       |
  |   duration              (ej: running                 |
  |       |          |       -> stopped)                 |
  |       |          |           |                       |
  |     [Condicion cumplida?]                            |
  |       |              |                               |
  |      Si             No                               |
  |       |              |                               |
  |   [Alerta ya       [Alerta activa?]                  |
  |    activa?]          |         |                     |
  |     |     |         Si        No                     |
  |    Si    No          |         |                     |
  |     |     |      Auto-resolve  Nada                  |
  |   Nada  Crear     (estado ->                         |
  |         alerta    'resolved')                        |
  |         'active'     |                               |
  |           |     [Flapping?]                          |
  |           |     (>3 resolve en 30min)                |
  |           |       |          |                       |
  |           |      Si         No                       |
  |           |       |          |                       |
  |           |   Marcar       Normal                    |
  |           |   'flapping'   resolve                   |
  |           |   + suprimir                             |
  |           |   nuevas alertas                         |
  |           |   temporalmente                          |
  |           |                                          |
  |      [auto_analyze?]                                 |
  |        |          |                                  |
  |       Si         No                                  |
  |        |          |                                  |
  |   [Cooldown OK?]  Fin                                |
  |   (ultima analisis                                   |
  |    de esta rule                                      |
  |    > 15min atras)                                    |
  |     |         |                                      |
  |    Si        No                                      |
  |     |         |                                      |
  |   Enviar     Skip +                                  |
  |   prompt     log "cooldown                           |
  |   diagnostico active"                                |
  |   al agent                                           |
  |   via cola de                                        |
  |   comandos                                           |
  |   (HIST-016)                                         |
  |     |                                                |
  |   Agent ejecuta                                      |
  |   prompt con                                         |
  |   OpenCode                                           |
  |     |                                                |
  |   Resultado llega                                    |
  |   via Service Bus                                    |
  |   (HIST-018)                                         |
  |     |                                                |
  |   Guardar resultado                                  |
  |   como ai_analysis                                   |
  |   en la alerta                                       |
  +-----------------------------------------------------+
      |
  API: GET /alerts -> lista alertas activas/resueltas (incluye ai_analysis)
  API: GET /alert-rules -> lista reglas
  API: POST /alert-rules -> crear regla
  API: PUT /alert-rules/:id -> modificar regla
  API: DELETE /alert-rules/:id -> eliminar regla
  API: POST /alerts/:id/acknowledge -> marcar como vista
```

**Prompt de diagnostico por defecto:**
```
La alerta '{{alert_name}}' se ha disparado: {{metric_name}} {{condition}} durante {{duration}}.
Analiza por que esta ocurriendo esto, identifica la causa raiz si es posible, y sugiere acciones correctivas.
```

**Flujo de analisis IA:**
```
Alerta se dispara con auto_analyze = true
      |
  [Cooldown check]
  Consultar last_analysis_at para esta rule
      |
  [now - last_analysis_at > 15 min?]
     |            |
    SI           NO
     |            |
     |        Skip analisis
     |        (log + continuar)
     |
  Construir prompt:
    - Si rule.analysis_prompt existe -> usar analysis_prompt
    - Si no -> usar prompt por defecto con variables interpoladas
      |
  Enviar comando al agent via CommandQueueService (HIST-016):
    {
      "type": "prompt",
      "payload": {
        "prompt": "<prompt construido>",
        "source": "alert_analysis",
        "metadata": {
          "alert_id": "uuid",
          "rule_id": "uuid"
        }
      }
    }
      |
  Agent ejecuta prompt con OpenCode (HIST-017)
      |
  Resultado llega al cloud via Service Bus (HIST-018)
      |
  AlertAnalysisHandler (listener del resultado):
    - Filtra comandos con source = "alert_analysis"
    - Extrae output del resultado
    - Actualiza alerta: ai_analysis = output, analyzed_at = now
    - Actualiza rule: last_analysis_at = now
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
+-- services/
|   +-- alerts/
|   |   +-- index.ts                          # Re-exporta
|   |   +-- alert-rule-service.ts             # CRUD de reglas
|   |   +-- alert-evaluation-job.ts           # Evaluacion periodica
|   |   +-- alert-evaluators/
|   |   |   +-- base-evaluator.ts             # Interfaz y clase base
|   |   |   +-- threshold-evaluator.ts        # Evaluador de threshold
|   |   |   +-- absence-evaluator.ts          # Evaluador de ausencia
|   |   |   +-- change-evaluator.ts           # Evaluador de cambio
|   |   |   +-- index.ts                      # Factory de evaluadores
|   |   +-- flapping-detector.ts              # Deteccion de flapping
|   |   +-- alert-state-machine.ts            # Estados: active/resolved/acknowledged/suppressed
|   |   +-- alert-analysis-service.ts         # NUEVO: orquesta analisis IA
|   |   +-- alert-analysis-handler.ts         # NUEVO: procesa resultados de analisis
|   |   +-- analysis-prompt-builder.ts        # NUEVO: construye prompt de diagnostico
|   +-- ...
+-- routes/
|   +-- alert-rules.ts                        # CRUD endpoints
|   +-- alerts.ts                             # Consulta/acknowledge endpoints
+-- repositories/
|   +-- alert-rules-repository.ts             # Data access para reglas
|   +-- alerts-repository.ts                  # Data access para alertas
+-- migrations/
|   +-- 00X_create_alert_rules.ts             # Tabla de reglas (con auto_analyze, analysis_prompt)
|   +-- 00Y_create_alerts.ts                  # Tabla de alertas (con ai_analysis, analyzed_at)
+-- __tests__/
    +-- services/
    |   +-- alerts/
    |       +-- alert-rule-service.test.ts
    |       +-- alert-evaluation-job.test.ts
    |       +-- alert-evaluators/
    |       |   +-- threshold-evaluator.test.ts
    |       |   +-- absence-evaluator.test.ts
    |       |   +-- change-evaluator.test.ts
    |       +-- flapping-detector.test.ts
    |       +-- alert-state-machine.test.ts
    |       +-- alert-analysis-service.test.ts
    |       +-- alert-analysis-handler.test.ts
    |       +-- analysis-prompt-builder.test.ts
    +-- routes/
    |   +-- alert-rules.test.ts
    |   +-- alerts.test.ts
    +-- repositories/
        +-- alert-rules-repository.test.ts
        +-- alerts-repository.test.ts
```

</details>

---

## Fuera de Alcance

- Alertas compuestas (AND/OR de condiciones) - Fase Futura
- Notificaciones externas (email, Slack, webhooks) - Fase Futura
- Triggering automatico de acciones correctivas (HIST-036 human-in-the-loop)
- Visualizacion de alertas en dashboard (HIST-032)
- Notificaciones via WebSocket al dashboard (HIST-029 proporcionara la infraestructura)
- Alertas sobre metricas del propio cloud (HIST-050)
- Escalado de alertas (notificar a distintas personas segun severidad/tiempo)
- Analisis IA cloud-side con Azure OpenAI (HIST-039 pasa a ser complementario/opcional, no bloqueante)
- Analisis IA en alertas con `agent_id: null` (sin agent especifico no se puede enviar prompt; el analisis solo aplica cuando hay un agent concreto afectado)

---

## Acceptance Criteria

### Sistema de alertas base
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

### Analisis IA automatico
- [ ] Campo `auto_analyze` (boolean, default false) en alert rules: cuando `true`, al dispararse la alerta se envia un prompt de diagnostico al agent afectado
- [ ] Campo `analysis_prompt` (text, nullable) en alert rules: prompt personalizado que sobreescribe el prompt por defecto. Soporta variables de interpolacion: `{{alert_name}}`, `{{metric_name}}`, `{{condition}}`, `{{duration}}`, `{{metric_value}}`
- [ ] Prompt por defecto: "La alerta '{{alert_name}}' se ha disparado: {{metric_name}} {{condition}} durante {{duration}}. Analiza por que esta ocurriendo esto, identifica la causa raiz si es posible, y sugiere acciones correctivas."
- [ ] Cooldown de analisis: maximo 1 analisis por alert rule por 15 minutos. Si se intenta disparar antes, se omite con log INFO indicando cooldown activo. Cooldown configurable via env var `ALERT_ANALYSIS_COOLDOWN_MINUTES` (default 15)
- [ ] El prompt se envia al agent como un comando tipo `prompt` via el sistema de cola de comandos existente (HIST-016), con `source: "alert_analysis"` y metadata `{ alert_id, rule_id }`
- [ ] Al recibir el resultado del comando (HIST-018), el `AlertAnalysisHandler` actualiza la alerta con el campo `ai_analysis` (texto del output) y `analyzed_at` (timestamp)
- [ ] La API GET /alerts incluye los campos `ai_analysis` y `analyzed_at` cuando estan disponibles
- [ ] Si `auto_analyze: true` pero `agent_id` es null (regla para todos los agents), el analisis se envia solo al agent concreto que disparo la alerta
- [ ] Si el agent esta offline cuando se intenta enviar el analisis, se registra en log y se omite (no se reintenta; el analisis es best-effort)
- [ ] El analisis IA no bloquea la creacion de la alerta: la alerta se crea inmediatamente y el analisis se envia de forma asincrona

---

## Notas Tecnicas

### Sistema de alertas base
- **Evaluacion eficiente**: el job de evaluacion no debe hacer una query por rule. Agrupar rules por metric_name y agent_id para reducir queries. Ejemplo: si hay 10 rules sobre `cpu.usage_percent`, una sola query trae las metricas y se evaluan las 10 rules en memoria.
- **Tablas**:
  - `alert_rules`: id, tenant_id, agent_id (nullable), metric_name, type (enum), condition (JSONB), duration_seconds, severity (enum), name, description, enabled, **auto_analyze** (boolean default false), **analysis_prompt** (text nullable), **last_analysis_at** (timestamp nullable), created_at, updated_at
  - `alerts`: id, tenant_id, agent_id, rule_id (FK), status (enum: active/resolved/acknowledged/suppressed), severity, metric_name, metric_value (valor que disparo), threshold_value, message, **ai_analysis** (text nullable), **analyzed_at** (timestamp nullable), **analysis_command_id** (uuid nullable, FK a commands para correlacionar), fired_at, resolved_at, acknowledged_at, acknowledged_by, flap_count, created_at
- **Threshold evaluator**: consultar metricas de los ultimos `duration_seconds`, verificar que TODOS los valores cumplen la condicion (no solo el ultimo). Esto evita disparos por spike puntual.
- **Absence evaluator**: consultar timestamp de la ultima metrica del tipo indicado. Si `now() - last_metric_at > duration`, disparar. Cuidado: distinguir entre "agent offline" (no envia nada) y "metrica ausente" (agent envia otras metricas pero no esta).
- **Change evaluator**: almacenar el ultimo valor conocido de la metrica. Si el nuevo valor es diferente, disparar. Usar `condition.from` y `condition.to` opcionales para filtrar cambios especificos (ej: solo alertar si cambia de `running` a `stopped`). Para metricas numericas, usar `condition.change_percent` (ej: cambio > 20%).
- **Flapping**: mantener un contador de `fire/resolve` por alerta en los ultimos 30 minutos. Si supera 3 ciclos, marcar como `suppressed`. Dejar de suprimir despues de 15 minutos sin cambios. Implementar con ventana deslizante (array de timestamps de cambios de estado).
- **State machine de alerta**: `active` -> `resolved` (auto-resolve) -> `active` (redisparo). `active` -> `acknowledged` (operador). `acknowledged` -> `resolved`. `active`/`resolved` -> `suppressed` (flapping). `suppressed` -> `active` (tras cooldown).
- **Concurrencia**: el evaluation job debe ser singleton (usar advisory lock de PostgreSQL) para evitar alertas duplicadas en multi-instancia.
- **Riesgo**: si el evaluation job tarda > 30s (muchas rules), se solapan ejecuciones. Mitigar con lock + skip si ya hay una ejecucion en curso. Monitorizar duracion del job.
- **Volumen**: con 100 agents y 10 rules por agent = 1000 rules. Agrupando por metric_name, son ~10 queries de metricas por ciclo. PostgreSQL maneja esto sin problema.

### Analisis IA
- **Arquitectura IA-first**: el analisis de alertas NO requiere Azure OpenAI ni ningun servicio de IA en el cloud. Se aprovecha que el agent ya tiene OpenCode como runtime IA. El cloud simplemente envia un prompt al agent y recibe el resultado por el canal existente de comandos/resultados (HIST-016/017/018). Esto tiene ventajas:
  - Sin coste adicional de API de IA en el cloud
  - El agent tiene acceso directo al sistema operativo para investigar (puede ejecutar comandos, leer logs, etc.)
  - El analisis es mas preciso porque el agent tiene contexto local
  - Desacoplado: si el modelo del agent cambia, el cloud no necesita modificaciones
- **Impacto en HIST-039**: Azure OpenAI pasa a ser complementario/opcional. HIST-039 puede usarse para analisis cloud-side (ej: correlacionar alertas de multiples agents, analisis de tendencias historicas), pero ya no es el motor principal de diagnostico. La dependencia `HIST-025 -> HIST-039` se invierte: HIST-039 ahora depende de HIST-025 (no al reves), y es opcional.
- **Prompt builder**: el `AnalysisPromptBuilder` interpola variables del contexto de la alerta en el prompt. Variables soportadas: `{{alert_name}}`, `{{metric_name}}`, `{{condition}}` (descripcion legible de la condicion, ej: "> 90% durante 5 minutos"), `{{duration}}`, `{{metric_value}}` (valor actual que disparo la alerta).
- **Cooldown**: se almacena `last_analysis_at` en la tabla `alert_rules`. Antes de enviar un analisis, se verifica `now() - last_analysis_at > COOLDOWN`. Esto es por rule, no por alerta: si la misma regla dispara alertas para 5 agents distintos en 1 minuto, solo el primero obtiene analisis. Esto evita que un fallo masivo genere docenas de llamadas LLM.
- **Correlacion**: el `analysis_command_id` en la tabla `alerts` permite correlacionar la alerta con el comando enviado al agent. Cuando el resultado llega (HIST-018), el `AlertAnalysisHandler` usa el metadata `{ alert_id, rule_id }` del resultado para encontrar la alerta correcta y actualizar `ai_analysis`.
- **Best-effort**: el analisis IA es asincrono y best-effort. Si el agent esta offline, ocupado, o el comando falla, la alerta existe igual sin analisis. No se reintenta. El operador puede disparar manualmente un analisis posterior si lo desea (fuera de alcance de esta HU, pero el diseno lo permite).
- **Seguridad**: el prompt se envia por el mismo canal autenticado de comandos (Service Bus con tenant isolation). No hay riesgo de prompt injection desde el operador porque el prompt se construye server-side (o lo define el operador, que es un usuario de confianza del tenant).

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/alerts/alert-rule-service.ts` [POR CREAR] | CREAR | CRUD de reglas de alerta (con auto_analyze, analysis_prompt) |
| `packages/cloud-api/src/services/alerts/alert-evaluation-job.ts` [POR CREAR] | CREAR | Job de evaluacion periodica + trigger de analisis IA |
| `packages/cloud-api/src/services/alerts/alert-evaluators/base-evaluator.ts` [POR CREAR] | CREAR | Interfaz y clase base de evaluador |
| `packages/cloud-api/src/services/alerts/alert-evaluators/threshold-evaluator.ts` [POR CREAR] | CREAR | Evaluador de threshold |
| `packages/cloud-api/src/services/alerts/alert-evaluators/absence-evaluator.ts` [POR CREAR] | CREAR | Evaluador de ausencia |
| `packages/cloud-api/src/services/alerts/alert-evaluators/change-evaluator.ts` [POR CREAR] | CREAR | Evaluador de cambio de valor |
| `packages/cloud-api/src/services/alerts/alert-evaluators/index.ts` [POR CREAR] | CREAR | Factory de evaluadores |
| `packages/cloud-api/src/services/alerts/flapping-detector.ts` [POR CREAR] | CREAR | Deteccion de flapping |
| `packages/cloud-api/src/services/alerts/alert-state-machine.ts` [POR CREAR] | CREAR | State machine de alertas |
| `packages/cloud-api/src/services/alerts/alert-analysis-service.ts` [POR CREAR] | CREAR | Orquesta envio de prompt IA al agent (cooldown, prompt building, envio via CommandQueueService) |
| `packages/cloud-api/src/services/alerts/alert-analysis-handler.ts` [POR CREAR] | CREAR | Listener que procesa resultados de analisis IA y actualiza alertas |
| `packages/cloud-api/src/services/alerts/analysis-prompt-builder.ts` [POR CREAR] | CREAR | Interpola variables en el prompt de diagnostico |
| `packages/cloud-api/src/services/alerts/index.ts` [POR CREAR] | CREAR | Re-exporta modulo |
| `packages/cloud-api/src/routes/alert-rules.ts` [POR CREAR] | CREAR | Endpoints CRUD de reglas |
| `packages/cloud-api/src/routes/alerts.ts` [POR CREAR] | CREAR | Endpoints consulta/acknowledge |
| `packages/cloud-api/src/repositories/alert-rules-repository.ts` [POR CREAR] | CREAR | Data access para reglas |
| `packages/cloud-api/src/repositories/alerts-repository.ts` [POR CREAR] | CREAR | Data access para alertas |
| `packages/cloud-api/src/migrations/00X_create_alert_rules.ts` [POR CREAR] | CREAR | Migracion tabla alert_rules (incluye auto_analyze, analysis_prompt, last_analysis_at) |
| `packages/cloud-api/src/migrations/00Y_create_alerts.ts` [POR CREAR] | CREAR | Migracion tabla alerts (incluye ai_analysis, analyzed_at, analysis_command_id) |
| `packages/shared/src/types/alerts.ts` [POR CREAR] | CREAR | AlertRule, Alert, AlertSeverity, AlertStatus types (con campos de analisis IA) |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de alertas |
| `packages/cloud-api/src/__tests__/services/alerts/alert-rule-service.test.ts` [POR CREAR] | CREAR | Tests CRUD reglas |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluation-job.test.ts` [POR CREAR] | CREAR | Tests evaluacion + trigger analisis |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluators/threshold-evaluator.test.ts` [POR CREAR] | CREAR | Tests threshold |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluators/absence-evaluator.test.ts` [POR CREAR] | CREAR | Tests absence |
| `packages/cloud-api/src/__tests__/services/alerts/alert-evaluators/change-evaluator.test.ts` [POR CREAR] | CREAR | Tests change |
| `packages/cloud-api/src/__tests__/services/alerts/flapping-detector.test.ts` [POR CREAR] | CREAR | Tests flapping |
| `packages/cloud-api/src/__tests__/services/alerts/alert-state-machine.test.ts` [POR CREAR] | CREAR | Tests state machine |
| `packages/cloud-api/src/__tests__/services/alerts/alert-analysis-service.test.ts` [POR CREAR] | CREAR | Tests del servicio de analisis IA (cooldown, prompt building, envio) |
| `packages/cloud-api/src/__tests__/services/alerts/alert-analysis-handler.test.ts` [POR CREAR] | CREAR | Tests del handler de resultados de analisis |
| `packages/cloud-api/src/__tests__/services/alerts/analysis-prompt-builder.test.ts` [POR CREAR] | CREAR | Tests de interpolacion de prompts |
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
 +-- feature/HIST-025-T1-migraciones-tipos             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Definir en `@it-agents/shared` los tipos `AlertRule`, `AlertRuleType`, `AlertCondition`, `Alert`, `AlertStatus`, `AlertSeverity`. Los tipos deben incluir los campos de analisis IA: `auto_analyze`, `analysis_prompt`, `last_analysis_at` en AlertRule y `ai_analysis`, `analyzed_at`, `analysis_command_id` en Alert. Crear migraciones para tablas `alert_rules` y `alerts` con RLS, indices y enums. Implementar repositories con CRUD basico.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `alert-rules-repository.test.ts` - INSERT alert_rule sin `SET app.current_tenant_id` -> falla por RLS |
| RED 2 | Escribir test: INSERT rule con tenant_id correcto -> exito, devuelve rule con id (incluye auto_analyze = false por defecto) |
| RED 3 | Escribir test: SELECT rules de tenant A no incluye rules de tenant B (RLS isolation) |
| RED 4 | Escribir test: INSERT rule con auto_analyze = true y analysis_prompt personalizado -> exito, campos guardados correctamente |
| RED 5 | Escribir test: `alerts-repository.test.ts` - INSERT alerta con rule_id valido -> exito, ai_analysis es null por defecto |
| RED 6 | Escribir test: UPDATE alerta status de `active` a `resolved` -> actualiza resolved_at |
| RED 7 | Escribir test: UPDATE alerta ai_analysis con texto de analisis -> exito, analyzed_at se actualiza automaticamente |
| GREEN | Crear migraciones, tipos en shared, repositories |
| REFACTOR | Verificar que todos los enums estan correctamente definidos, indices son utiles |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "alert.*repository"` -> pasan
- Migraciones ejecutan sin errores
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar migraciones en PostgreSQL local -> verificar tablas con `\d+ alert_rules` y `\d+ alerts`
- Verificar que columnas auto_analyze, analysis_prompt, ai_analysis, analyzed_at existen

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T1-migraciones-tipos` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar esquema de tablas, enums, JSONB para condiciones, campos de analisis IA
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
 +-- feature/HIST-025-T2-crud-rules                     <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `AlertRuleService` con CRUD completo. Validar condiciones segun tipo de rule (threshold requiere operator y value, absence requiere solo duration, change requiere opcionalmente from/to). Validar campos de analisis IA: `auto_analyze` boolean, `analysis_prompt` string opcional (max 2000 caracteres). Implementar endpoints REST: POST/GET/PUT/DELETE /alert-rules. Incluir endpoint GET /alerts para listar alertas con filtros (respuesta incluye `ai_analysis` y `analyzed_at`).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `alert-rule-service.test.ts` - crear rule tipo threshold con operator ">" y value 90 -> exito |
| RED 2 | Escribir test: crear rule tipo threshold sin value -> falla validacion |
| RED 3 | Escribir test: crear rule con duration < 30s -> falla validacion |
| RED 4 | Escribir test: crear rule con auto_analyze = true -> exito, auto_analyze guardado |
| RED 5 | Escribir test: crear rule con analysis_prompt > 2000 caracteres -> falla validacion |
| RED 6 | Escribir test: `alert-rules.test.ts` (route) - POST /alert-rules con body valido (incluye auto_analyze) -> 201 con rule creada |
| RED 7 | Escribir test: GET /alert-rules -> 200 con array de rules del tenant (incluyen auto_analyze, analysis_prompt) |
| RED 8 | Escribir test: DELETE /alert-rules/:id de otro tenant -> 404 (RLS) |
| RED 9 | Escribir test: `alerts.test.ts` (route) - GET /alerts?status=active -> 200 con alertas activas (incluyen ai_analysis cuando disponible) |
| RED 10 | Escribir test: POST /alerts/:id/acknowledge -> 200, alerta con status acknowledged |
| GREEN | Implementar AlertRuleService, routes, validaciones |
| REFACTOR | Extraer validaciones a funciones reutilizables, verificar respuestas de error consistentes |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "alert-rule-service\|alert.*route"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear rule con auto_analyze via curl -> verificar en BD
- Listar rules -> verificar que solo muestra las del tenant autenticado
- GET /alerts -> verificar que campo ai_analysis aparece (null si no hay analisis)

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T2-crud-rules` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar validaciones por tipo, formato de API, campos IA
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
 +-- feature/HIST-025-T3-evaluators                       <- branch de esta tarea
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
 +-- feature/HIST-025-T4-evaluation-job                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `AlertEvaluationJob` que corre cada 30s: obtiene rules habilitadas, agrupa por metric_name, consulta metricas, evalua cada rule con su evaluador correspondiente, crea/resuelve alertas. Implementar `AlertStateMachine` para gestionar transiciones de estado. Implementar `FlappingDetector` que detecta ciclos fire/resolve repetidos y suprime alertas. Usar advisory lock de PostgreSQL para singleton en multi-instancia. El job NO dispara analisis IA directamente; eso se delega a la Tarea 5.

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
| RED 9 | Escribir test: al crear alerta nueva, el job emite evento `alert.fired` con datos de la alerta (para que el AlertAnalysisService pueda escuchar) |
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
3. **Entrar en plan mode** -> disenar pipeline de evaluacion, state machine transitions, evento alert.fired
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-025-sistema-alertas`

---

### Tarea 5: Implementar analisis IA automatico (prompt builder, analysis service, analysis handler)

**Bloqueada por**: Tarea 4

#### Branch Strategy
```
feature/HIST-025-sistema-alertas                                <- branch de la HU
 +-- feature/HIST-025-T5-ai-analysis                            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar los tres componentes del analisis IA:
1. `AnalysisPromptBuilder`: construye el prompt de diagnostico interpolando variables (`{{alert_name}}`, `{{metric_name}}`, `{{condition}}`, `{{duration}}`, `{{metric_value}}`). Si la rule tiene `analysis_prompt`, lo usa como base; si no, usa el prompt por defecto.
2. `AlertAnalysisService`: escucha el evento `alert.fired` del evaluation job. Si la rule tiene `auto_analyze: true`, verifica cooldown (15 min por rule), construye el prompt, y envia un comando tipo `prompt` al agent afectado via `CommandQueueService` (HIST-016) con metadata `{ alert_id, rule_id, source: "alert_analysis" }`.
3. `AlertAnalysisHandler`: escucha resultados de comandos con `source: "alert_analysis"` (via HIST-018). Extrae el output, actualiza la alerta con `ai_analysis` y `analyzed_at`, y actualiza la rule con `last_analysis_at`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `analysis-prompt-builder.test.ts` - buildPrompt con rule sin analysis_prompt -> devuelve prompt por defecto con variables interpoladas |
| RED 2 | Escribir test: buildPrompt con rule con analysis_prompt personalizado -> devuelve prompt personalizado con variables interpoladas |
| RED 3 | Escribir test: buildPrompt con variable `{{metric_value}}` = 95.3 -> se interpola correctamente en el texto |
| RED 4 | Escribir test: buildPrompt con condition tipo threshold ">" 90 -> `{{condition}}` se renderiza como "> 90%" |
| RED 5 | Escribir test: `alert-analysis-service.test.ts` - alerta fired con auto_analyze = true, sin cooldown -> envia comando al agent via CommandQueueService |
| RED 6 | Escribir test: alerta fired con auto_analyze = true, cooldown activo (last_analysis_at < 15 min) -> NO envia comando, log INFO de cooldown |
| RED 7 | Escribir test: alerta fired con auto_analyze = false -> NO envia comando |
| RED 8 | Escribir test: alerta fired con auto_analyze = true pero agent_id null en la rule -> envia al agent_id concreto de la alerta (no al null) |
| RED 9 | Escribir test: alerta fired con auto_analyze = true pero agent offline -> log warning, no crash, no reintento |
| RED 10 | Escribir test: `alert-analysis-handler.test.ts` - resultado de comando con source "alert_analysis" y metadata { alert_id, rule_id } -> actualiza alerta con ai_analysis = output |
| RED 11 | Escribir test: resultado de comando con source distinta a "alert_analysis" -> handler lo ignora |
| RED 12 | Escribir test: resultado de analisis actualiza last_analysis_at en la alert_rule |
| GREEN | Implementar AnalysisPromptBuilder, AlertAnalysisService, AlertAnalysisHandler |
| REFACTOR | Verificar que el flujo completo funciona end-to-end con mocks, optimizar queries |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "analysis-prompt-builder\|alert-analysis-service\|alert-analysis-handler"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear rule con auto_analyze = true -> inyectar metricas que disparan alerta -> verificar que se envia comando al agent con el prompt correcto
- Verificar que el cooldown funciona: disparar la misma alerta dos veces en 5 minutos -> solo el primer analisis se envia
- Simular resultado de analisis del agent -> verificar que la alerta se actualiza con ai_analysis
- GET /alerts -> verificar que el campo ai_analysis aparece en la respuesta

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-025-T5-ai-analysis` desde `feature/HIST-025-sistema-alertas`
2. **Usar skill `/brainstorming`** -> explorar interpolacion de prompts, integracion con CommandQueueService, patron de handler
3. **Entrar en plan mode** -> disenar flujo completo: prompt builder -> analysis service -> command -> result -> handler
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
