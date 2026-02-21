# HIST-053: Runbooks: flujos de remediacion multi-paso

> **Estado**: Propuesta
> **Fase**: 9 - Self-Healing y Runbooks
> **Depende de**: [HIST-025](./HIST-025-sistema-alertas.md), [HIST-022](./HIST-022-plantillas-comandos.md), [HIST-036](./HIST-036-flujo-aprobacion.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** definir runbooks (secuencias ordenadas de prompts IA con condiciones) **para** que el sistema ejecute flujos de remediacion complejos de forma automatizada

---

## Descripcion Tecnica

### Contexto Actual
Tras las fases 0-8, el sistema puede ejecutar prompts individuales en agents (HIST-017), gestionar tareas programadas (HIST-020), y tiene un sistema de alertas con analisis IA (HIST-025). Sin embargo, la remediacion de incidentes requiere frecuentemente multiples pasos encadenados: diagnosticar, limpiar disco, reiniciar servicio, verificar que el servicio responde. Actualmente, cada paso requiere intervencion manual del operador.

### Contexto de Mercado
PagerDuty y Resolve.io reportan que el 70% de los incidentes se resuelven con los mismos 15-20 procedimientos estandar. Automatizar estos flujos reduce el MTTR en un 60% segun Ennetix AIOps 2026.

### Objetivo
Implementar un sistema de runbooks en `cloud-api` que permita:
1. Definir runbooks como secuencias de pasos, cada uno con: prompt IA, condicion de exito (evaluada sobre el output), accion en caso de fallo, timeout por paso
2. Pasos condicionales (if/else basado en output del paso anterior)
3. Vinculacion de runbooks a alertas para ejecucion automatica (HIST-054)
4. Respeto de approval policies del tenant (si un paso requiere aprobacion, pausa y espera)
5. Historico de ejecuciones con resultado por paso
6. API CRUD para runbooks + endpoints de ejecucion manual

### Modelo de Datos

```typescript
interface Runbook {
  id: string;
  tenant_id: string;
  name: string;
  description: string;
  steps: RunbookStep[];
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface RunbookStep {
  order: number;
  name: string;
  prompt: string;                    // Prompt IA a ejecutar
  success_condition?: string;        // Expresion evaluada sobre el output (ej: "exit_code == 0")
  on_failure: 'stop' | 'skip' | 'retry';
  max_retries: number;
  timeout_seconds: number;
  requires_approval: boolean;
  condition?: {                      // Condicion para ejecutar este paso
    type: 'output_contains' | 'output_not_contains' | 'previous_step_succeeded' | 'always';
    value?: string;
  };
}

interface RunbookExecution {
  id: string;
  runbook_id: string;
  agent_id: string;
  tenant_id: string;
  trigger: 'manual' | 'alert' | 'cron';
  trigger_id?: string;              // alert_id o task_id si aplica
  status: 'running' | 'completed' | 'failed' | 'paused' | 'cancelled';
  current_step: number;
  step_results: StepResult[];
  started_at: string;
  completed_at?: string;
}

interface StepResult {
  step_order: number;
  status: 'pending' | 'running' | 'success' | 'failure' | 'skipped' | 'waiting_approval';
  output?: string;
  command_id?: string;               // Referencia al comando ejecutado
  started_at?: string;
  completed_at?: string;
  error?: string;
}
```

### Flujo

<details>
<summary>Diagrama de flujo</summary>

```
Operador crea runbook via API:
  POST /runbooks { name, description, steps[] }
      |
  Runbook almacenado en tabla runbooks (con tenant_id via RLS)
      |
  Operador ejecuta manualmente o se vincula a alerta (HIST-054):
  POST /runbooks/:id/execute { agent_id }
      |
  +--------------------------------------------------------+
  | RunbookExecutionEngine:                                |
  |                                                        |
  |   Crear RunbookExecution con status 'running'          |
  |       |                                                |
  |   Para cada step en orden:                             |
  |       |                                                |
  |   [step.condition evaluada?]                           |
  |     |           |                                      |
  |    false       true                                    |
  |     |           |                                      |
  |   Skip step  [step.requires_approval?]                 |
  |                 |           |                           |
  |                No          Yes                         |
  |                 |           |                           |
  |              Ejecutar   Crear approval request          |
  |              prompt     (HIST-036)                      |
  |              en agent       |                          |
  |              (HIST-017)  [Aprobado?]                   |
  |                 |         |       |                    |
  |                 |        Si      No                    |
  |                 |         |       |                    |
  |                 |      Ejecutar  Cancel                |
  |                 |         |       execution            |
  |                 |         |                            |
  |              [Resultado]                               |
  |                |         |                             |
  |            Success    Failure                          |
  |                |         |                             |
  |            Siguiente  [on_failure?]                    |
  |            step         |        |       |             |
  |                      'stop'   'skip'  'retry'          |
  |                        |        |       |              |
  |                     Fail     Next    [retries left?]   |
  |                     execution step     |        |      |
  |                                       Yes      No      |
  |                                        |        |      |
  |                                     Retry     Fail     |
  +--------------------------------------------------------+
      |
  RunbookExecution actualizada con resultado final
  API: GET /runbooks/:id/executions -> historial
```

</details>

---

## Fuera de Alcance

- Runbooks cross-agent (un runbook que ejecute pasos en multiples agents) - seria HIST siguiente
- Editor visual de runbooks (el MVP es API + JSON, la UI se hace en dashboard por separado)
- Versionado de runbooks (editar un runbook no versiona, simplemente actualiza)
- Importacion/exportacion de runbooks (formato YAML/JSON portable)
- Runbooks como codigo (Git-backed runbooks)
- Marketplace de runbooks compartidos entre tenants

---

## Acceptance Criteria

- [ ] CRUD de runbooks: POST /runbooks (crear), GET /runbooks (listar), GET /runbooks/:id (detalle), PUT /runbooks/:id (modificar), DELETE /runbooks/:id (eliminar)
- [ ] Cada runbook tiene: name, description, steps[] (array ordenado de pasos), enabled
- [ ] Cada step tiene: order, name, prompt, success_condition (opcional), on_failure ('stop'|'skip'|'retry'), max_retries (default 3), timeout_seconds (default 300), requires_approval (boolean), condition (opcional)
- [ ] Endpoint de ejecucion: POST /runbooks/:id/execute { agent_id } -> crea RunbookExecution y comienza ejecucion asincrona
- [ ] El engine ejecuta pasos en orden secuencial, enviando el prompt de cada paso al agent via el sistema de comandos existente (HIST-016/017)
- [ ] success_condition se evalua sobre el output del comando: soporta `exit_code == 0`, `output_contains("texto")`, `output_not_contains("error")`
- [ ] on_failure 'stop': la ejecucion se detiene y se marca como `failed`; 'skip': se salta al siguiente paso; 'retry': reintenta hasta max_retries con backoff exponencial
- [ ] Si step.requires_approval es true, la ejecucion se pausa (status 'paused') y crea una approval request (HIST-036). Al aprobar, continua; al rechazar, cancela
- [ ] step.condition permite ejecutar pasos condicionalmente: 'always' (default), 'previous_step_succeeded', 'output_contains("texto")', 'output_not_contains("texto")'
- [ ] Historico de ejecuciones: GET /runbooks/:id/executions con filtros por status, fecha, agent_id
- [ ] Cada ejecucion registra step_results[] con status, output, timestamps por paso
- [ ] RLS en todas las tablas (runbooks, runbook_executions) con FORCE ROW LEVEL SECURITY
- [ ] Validacion: minimo 1 step por runbook, prompt no vacio, timeout entre 10s y 3600s

---

## Notas Tecnicas

- **RunbookExecutionEngine**: Implementar como un servicio asincrono que procesa pasos secuencialmente. Cada paso envia un comando al agent y espera el resultado. El engine mantiene el estado en BD para resiliencia (si el cloud se reinicia, puede retomar ejecuciones en curso).
- **Evaluacion de condiciones**: Implementar un mini-evaluador de expresiones para success_condition. Usar una whitelist de funciones permitidas para evitar inyeccion de codigo. No usar eval().
- **Integracion con approval system**: Cuando un paso requiere aprobacion, el engine crea una approval request con metadata `{ runbook_id, execution_id, step_order }`. El approval handler (HIST-036) al resolver la request emite un evento que el engine escucha para continuar.
- **Timeout por paso vs timeout global**: Cada paso tiene su timeout individual. No hay timeout global del runbook (la suma de timeouts de todos los pasos es el maximo teorico).
- **Concurrencia**: Un agent solo puede ejecutar un runbook a la vez. Si se intenta ejecutar otro mientras hay uno en curso, retornar 409 Conflict.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/shared/src/types/runbooks.ts` [POR CREAR] | CREAR | Tipos Runbook, RunbookStep, RunbookExecution, StepResult |
| `packages/cloud-api/src/services/runbooks/runbook-service.ts` [POR CREAR] | CREAR | CRUD de runbooks |
| `packages/cloud-api/src/services/runbooks/runbook-execution-engine.ts` [POR CREAR] | CREAR | Motor de ejecucion de runbooks |
| `packages/cloud-api/src/services/runbooks/condition-evaluator.ts` [POR CREAR] | CREAR | Evaluador de condiciones de exito y paso |
| `packages/cloud-api/src/routes/runbooks.ts` [POR CREAR] | CREAR | Endpoints CRUD + ejecucion |
| `packages/cloud-api/src/repositories/runbook-repository.ts` [POR CREAR] | CREAR | Data access para runbooks y ejecuciones |
| `packages/cloud-api/src/migrations/00X_create_runbooks.ts` [POR CREAR] | CREAR | Tablas runbooks, runbook_executions |

</details>

---

## Tareas

### Tarea 1: Crear modelo de datos y tipos compartidos para runbooks

**Bloqueada por**: ninguna

#### Branch Strategy
```
feature/HIST-053-runbooks                              <- branch de la HU
 └── feature/HIST-053-T1-modelo-datos                  <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Definir en `@it-agents/shared` los tipos para runbooks. Crear migraciones para tablas `runbooks` y `runbook_executions` con RLS, indices y enums. Implementar repository con CRUD basico.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `runbook-repository.test.ts` - INSERT runbook sin tenant -> falla por RLS |
| RED 2 | Escribir test: INSERT runbook con steps validos -> exito, devuelve runbook con id |
| RED 3 | Escribir test: SELECT runbooks de tenant A no incluye runbooks de tenant B |
| RED 4 | Escribir test: INSERT runbook_execution vinculada a runbook -> exito |
| RED 5 | Escribir test: UPDATE execution status de 'running' a 'completed' -> actualiza completed_at |
| GREEN | Crear migraciones, tipos en shared, repository |
| REFACTOR | Verificar indices, enums correctos |

### Tarea 2: Implementar CRUD de runbooks y API REST

**Bloqueada por**: Tarea 1

#### Descripcion
Implementar `RunbookService` con CRUD completo y validaciones. Implementar endpoints REST.

### Tarea 3: Implementar RunbookExecutionEngine y evaluador de condiciones

**Bloqueada por**: Tarea 2

#### Descripcion
Implementar el motor de ejecucion asincrona de runbooks. Cada paso se ejecuta secuencialmente, enviando prompts al agent via HIST-016/017 y evaluando condiciones de exito. Integrar con sistema de aprobaciones (HIST-036) para pasos que requieren approval.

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
