# HIST-042: Historial de diagnosticos con feedback

> **Estado**: Pendiente de sprint planning
> **Fase**: 7 - Diagnostico IA
> **Depende de**: [HIST-041](./HIST-041-flujo-diagnostico-dashboard.md)
> **Tamano**: S
> **Story Points**: 3

## Historia de Usuario

**Como** operador **quiero** dar feedback sobre la utilidad de los diagnosticos y que el sistema use diagnosticos pasados como contexto **para** que los futuros analisis sean mas precisos y relevantes

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield - monorepo pnpm. Tras HIST-041 existe el flujo completo de diagnostico: el operador solicita un diagnostico, ve los resultados y puede actuar sobre las recomendaciones. Los diagnosticos se almacenan en la tabla `diagnostics` con su contexto y resultado de IA. Falta el mecanismo de feedback post-resolucion ("Resolvio el problema? Si/No"), la inclusion de diagnosticos previos como contexto para nuevos analisis, y una API de consulta con filtros para el historial.

### Objetivo
Implementar tres funcionalidades:
1. **Feedback post-resolucion**: Tras resolver un diagnostico (accion ejecutada con exito), mostrar un prompt al operador preguntando si el diagnostico resolvio el problema. Almacenar el feedback junto al diagnostico.
2. **Diagnosticos previos como contexto**: Al generar un nuevo diagnostico, incluir diagnosticos previos similares (mismo agent, misma categoria de alerta) como contexto adicional en el prompt de OpenAI, priorizando los que tuvieron feedback positivo.
3. **API de consulta**: Endpoint GET /diagnostics con filtros (agent_id, date range, status, feedback, trigger) y paginacion.

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de Feedback:**
```
Operador acepta accion del diagnostico
      |
  Comando se ejecuta (flujo normal HIST-017/019)
      |
  Comando completado (success o failure)
      |
  [Comando fue exitoso?]
     |          |
    SI         NO
     |          |
  Mostrar     No mostrar
  feedback    feedback (el
  prompt      problema no
              se resolvio
              con la accion)
     |
  "El diagnostico resolvio el problema?"
  [Si]    [No]    [Omitir]
     |      |        |
  feedback  feedback  feedback
  = true   = false   = null
     |      |        |
  Almacenar feedback en diagnostic
     |
  Feedback incluido en
  contexto de futuros diagnosticos
```

**Flujo de Contexto Historico:**
```
Nuevo diagnostico solicitado
      |
  1. Buscar diagnosticos previos relevantes:
     - Mismo agent_id (max 5)
     - Misma categoria de alerta si aplica (max 3)
     - Ordenados por feedback (positivo primero)
       y fecha (recientes primero)
      |
  2. Seleccionar max 3 diagnosticos
     como contexto
      |
  3. Incluir en prompt de OpenAI:
     - Root cause de cada diagnostico previo
     - Accion tomada
     - Feedback del operador
      |
  4. Truncar si contexto excede
     limite de tokens (max 2000 tokens
     para historial)
```

**API de consulta:**
```
GET /diagnostics
  ?agent_id=<uuid>
  &status=completed|failed
  &feedback=true|false|null
  &trigger=manual|alert
  &from=<ISO date>
  &to=<ISO date>
  &page=1
  &limit=20

Response:
{
  "data": [DiagnosticSummary],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 47,
    "total_pages": 3
  }
}
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── services/
│   └── diagnostics/
│       ├── feedback-service.ts           # Gestion de feedback
│       ├── history-provider.ts           # Seleccion de diagnosticos como contexto
│       └── ...
├── routes/
│   └── diagnostics.ts                    # (MODIFICAR) anadir endpoints feedback + query
└── __tests__/
    └── services/
        └── diagnostics/
            ├── feedback-service.test.ts
            └── history-provider.test.ts

packages/dashboard/src/
├── pages/
│   └── diagnostics/
│       └── components/
│           ├── FeedbackPrompt.tsx         # Prompt "Resolvio el problema?"
│           └── DiagnosticsListPage.tsx    # Pagina de historial con filtros
├── hooks/
│   └── useDiagnostic.ts                  # (MODIFICAR) anadir feedback
└── __tests__/
    └── pages/
        └── diagnostics/
            ├── FeedbackPrompt.test.tsx
            └── DiagnosticsListPage.test.tsx
```

</details>

---

## Fuera de Alcance

- Reentrenamiento del modelo con feedback (fase futura, requiere fine-tuning)
- Analisis de tendencias o dashboards de efectividad de diagnosticos
- Exportacion del historial de diagnosticos
- Busqueda full-text en el contenido de diagnosticos
- Agrupacion automatica de diagnosticos similares (clustering)
- Notificaciones cuando un diagnostico similar ocurre de nuevo

---

## Acceptance Criteria

- [ ] Tras la ejecucion exitosa de una accion aceptada, se muestra prompt de feedback: "El diagnostico resolvio el problema? Si / No / Omitir"
- [ ] Feedback almacenado en tabla `diagnostics` con columna `feedback` (boolean nullable) y `feedback_at` (timestamp)
- [ ] Feedback no se muestra si el comando fallo (no tiene sentido preguntar)
- [ ] API: PATCH /diagnostics/:id/feedback con body `{ resolved: boolean | null }` -> retorna 200
- [ ] Al solicitar un nuevo diagnostico, se incluyen hasta 3 diagnosticos previos relevantes como contexto en el prompt de OpenAI
- [ ] Diagnosticos previos priorizados: feedback positivo > feedback negativo > sin feedback, y recientes > antiguos
- [ ] Contexto historico truncado si excede 2000 tokens (estimacion por caracteres)
- [ ] API: GET /diagnostics con filtros: agent_id, status, feedback, trigger, from, to
- [ ] API: GET /diagnostics con paginacion: page, limit (default 20, max 100)
- [ ] Respuesta de GET /diagnostics incluye `pagination` con page, limit, total, total_pages
- [ ] Si hay demasiados diagnosticos previos como contexto (>3), seleccionar los mas relevantes, no todos
- [ ] Feedback incorrecto del operador no corrompe futuros diagnosticos (es un data point mas, no verdad absoluta)

---

## Notas Tecnicas

- **Columnas a anadir a tabla diagnostics**: `feedback BOOLEAN DEFAULT NULL`, `feedback_at TIMESTAMPTZ DEFAULT NULL`, `feedback_comment TEXT DEFAULT NULL`. Migracion ALTER TABLE.
- **Seleccion de diagnosticos como contexto (history-provider.ts)**:
  ```sql
  SELECT id, root_cause_summary, action_taken, feedback
  FROM diagnostics
  WHERE agent_id = $1
    AND status = 'completed'
    AND id != $2  -- excluir el diagnostico actual
  ORDER BY
    CASE WHEN feedback = true THEN 0
         WHEN feedback = false THEN 1
         ELSE 2 END,
    created_at DESC
  LIMIT 5;
  ```
  Luego filtrar en codigo a max 3 y truncar por tokens.
- **Truncado de tokens**: Estimacion simple: 1 token ~ 4 caracteres en ingles. Limite de 2000 tokens ~ 8000 caracteres. Si el historial serializado supera ese limite, ir eliminando diagnosticos menos relevantes hasta que quepa.
- **Feedback incorrecto**: El operador puede decir "Si resolvio" cuando no fue asi, o "No resolvio" cuando si lo hizo. El sistema debe tratar el feedback como una senal probabilistica, no como verdad absoluta. En el prompt de OpenAI, presentar el feedback como "El operador indico que [resolvio/no resolvio] el problema" sin darle peso absoluto.
- **Integracion con prompt-builder.ts (HIST-039)**: Modificar `buildPrompt()` para aceptar un parametro opcional `previousDiagnostics` y anadir una seccion "Diagnosticos previos en este agente" al prompt.
- **Paginacion**: Usar `OFFSET/LIMIT` en PostgreSQL. Para datasets grandes, considerar cursor-based pagination en el futuro, pero OFFSET es suficiente para MVP.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/services/diagnostics/feedback-service.ts` [POR CREAR] | CREAR | Guardar y consultar feedback de diagnosticos |
| `packages/cloud-api/src/services/diagnostics/history-provider.ts` [POR CREAR] | CREAR | Seleccion de diagnosticos previos como contexto |
| `packages/cloud-api/src/db/migrations/XXX_add_diagnostics_feedback.sql` [POR CREAR] | CREAR | ALTER TABLE diagnostics ADD feedback, feedback_at, feedback_comment |
| `packages/cloud-api/src/routes/diagnostics.ts` | MODIFICAR | Anadir PATCH /diagnostics/:id/feedback, GET /diagnostics con filtros |
| `packages/cloud-api/src/services/diagnostics/prompt-builder.ts` | MODIFICAR | Aceptar previousDiagnostics como contexto en el prompt |
| `packages/cloud-api/src/services/diagnostics/diagnostic-orchestrator.ts` | MODIFICAR | Llamar a history-provider antes de invocar OpenAI |
| `packages/dashboard/src/pages/diagnostics/components/FeedbackPrompt.tsx` [POR CREAR] | CREAR | Componente de prompt de feedback |
| `packages/dashboard/src/pages/diagnostics/components/DiagnosticsListPage.tsx` [POR CREAR] | CREAR | Pagina de historial con filtros y paginacion |
| `packages/dashboard/src/hooks/useDiagnostic.ts` | MODIFICAR | Anadir funcion de envio de feedback |
| `packages/dashboard/src/services/diagnostics-api.ts` | MODIFICAR | Anadir llamadas de feedback y listado con filtros |
| `packages/cloud-api/src/__tests__/services/diagnostics/feedback-service.test.ts` [POR CREAR] | CREAR | Tests del servicio de feedback |
| `packages/cloud-api/src/__tests__/services/diagnostics/history-provider.test.ts` [POR CREAR] | CREAR | Tests del proveedor de historial |
| `packages/dashboard/src/__tests__/pages/diagnostics/FeedbackPrompt.test.tsx` [POR CREAR] | CREAR | Tests del componente de feedback |
| `packages/dashboard/src/__tests__/pages/diagnostics/DiagnosticsListPage.test.tsx` [POR CREAR] | CREAR | Tests de la pagina de historial |

</details>

---

## Tareas

### Tarea 1: Implementar feedback service y migracion

**Bloqueada por**: ninguna (HIST-041 debe estar completada)

#### Branch Strategy
```
feature/HIST-042-diagnostics-feedback                <- branch de la HU
 └── feature/HIST-042-T1-feedback-service            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear la migracion SQL que anade las columnas `feedback`, `feedback_at` y `feedback_comment` a la tabla `diagnostics`. Crear `feedback-service.ts` que gestiona guardar y consultar feedback. Anadir el endpoint PATCH /diagnostics/:id/feedback a la ruta existente. Validar que solo se puede dar feedback a diagnosticos completados y con al menos una accion ejecutada.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `feedback-service.test.ts` - `saveFeedback(diagnosticId, { resolved: true })` -> actualiza feedback y feedback_at en BD |
| RED 2 | Escribir test: `saveFeedback()` en diagnostico con status != "completed" -> lanza error "can only provide feedback on completed diagnostics" |
| RED 3 | Escribir test: `saveFeedback()` con resolved = null (omitir) -> almacena null, feedback_at con timestamp |
| RED 4 | Escribir test: endpoint PATCH /diagnostics/:id/feedback con body valido -> retorna 200 |
| RED 5 | Escribir test: endpoint PATCH /diagnostics/:id/feedback en diagnostico inexistente -> retorna 404 |
| GREEN | Implementar migracion, feedback-service y endpoint |
| REFACTOR | Validar idempotencia (feedback se puede cambiar), mejorar mensajes de error |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "feedback"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Dar feedback a un diagnostico completado -> campo actualizado en BD
- Intentar feedback en diagnostico pendiente -> error 400

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-042-T1-feedback-service` desde `feature/HIST-042-diagnostics-feedback`
2. **Usar skill `/brainstorming`** -> explorar modelo de feedback, validaciones, idempotencia
3. **Entrar en plan mode** -> disenar servicio, migracion, endpoint
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-042-diagnostics-feedback`

---

### Tarea 2: Implementar history provider y contexto en prompt

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-042-diagnostics-feedback                     <- branch de la HU
 └── feature/HIST-042-T2-history-provider                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `history-provider.ts` que selecciona diagnosticos previos relevantes como contexto para nuevos analisis. Modificar `prompt-builder.ts` (HIST-039) para aceptar diagnosticos previos y anadir seccion de historial al prompt. Modificar `diagnostic-orchestrator.ts` (HIST-041) para llamar al history provider antes de invocar OpenAI. Implementar truncado por tokens y priorizacion.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `history-provider.test.ts` - `getRelevantHistory(agentId, currentDiagnosticId)` con 5 diagnosticos previos -> retorna max 3, priorizando feedback positivo |
| RED 2 | Escribir test: `getRelevantHistory()` sin diagnosticos previos -> retorna array vacio |
| RED 3 | Escribir test: `getRelevantHistory()` con historial que excede 2000 tokens -> retorna subconjunto truncado |
| RED 4 | Escribir test: `getRelevantHistory()` prioriza diagnosticos con feedback = true sobre feedback = false sobre feedback = null |
| RED 5 | Escribir test: `prompt-builder.test.ts` (MODIFICAR) - `buildPrompt(context, { previousDiagnostics })` incluye seccion "Previous diagnostics" en el prompt |
| RED 6 | Escribir test: `buildPrompt(context, { previousDiagnostics: [] })` NO incluye seccion de diagnosticos previos |
| GREEN | Implementar history-provider, modificar prompt-builder y orchestrator |
| REFACTOR | Optimizar query de seleccion, mejorar estimacion de tokens |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test -- --grep "history-provider\|prompt-builder"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Crear multiples diagnosticos con feedback -> nuevo diagnostico incluye historial en el prompt (verificar en logs)
- Verificar que el prompt no excede limites razonables

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-042-T2-history-provider` desde `feature/HIST-042-diagnostics-feedback`
2. **Usar skill `/brainstorming`** -> explorar seleccion de contexto relevante, truncado de tokens
3. **Entrar en plan mode** -> disenar query de seleccion, integracion con prompt builder
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-042-diagnostics-feedback`

---

### Tarea 3: Implementar UI de feedback y pagina de historial

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-042-diagnostics-feedback                     <- branch de la HU
 └── feature/HIST-042-T3-feedback-ui                      <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `FeedbackPrompt.tsx` que muestra el prompt de feedback cuando una accion de diagnostico se ejecuta con exito. Crear `DiagnosticsListPage.tsx` con la pagina de historial de diagnosticos con filtros (agent, status, feedback, fecha) y paginacion. Modificar `useDiagnostic.ts` para anadir funcion de envio de feedback. Anadir ruta de navegacion a la pagina de historial.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `FeedbackPrompt.test.tsx` - renderiza prompt con botones "Si", "No", "Omitir" cuando accion ejecutada con exito |
| RED 2 | Escribir test: `FeedbackPrompt.test.tsx` - NO renderiza cuando accion no fue ejecutada o fallo |
| RED 3 | Escribir test: `FeedbackPrompt.test.tsx` - click en "Si" llama PATCH /diagnostics/:id/feedback con { resolved: true } |
| RED 4 | Escribir test: `FeedbackPrompt.test.tsx` - tras enviar feedback, prompt desaparece y muestra "Gracias por tu feedback" |
| RED 5 | Escribir test: `DiagnosticsListPage.test.tsx` - renderiza lista de diagnosticos con columnas: fecha, agent, trigger, estado, confianza, feedback |
| RED 6 | Escribir test: `DiagnosticsListPage.test.tsx` - filtrar por agent_id -> actualiza lista |
| RED 7 | Escribir test: `DiagnosticsListPage.test.tsx` - paginacion: click en pagina 2 -> carga siguiente pagina |
| GREEN | Implementar FeedbackPrompt, DiagnosticsListPage, modificar hook |
| REFACTOR | Mejorar UX de filtros (debounce en inputs), verificar accesibilidad |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "FeedbackPrompt\|DiagnosticsListPage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar accion de diagnostico exitosamente -> prompt de feedback aparece
- Dar feedback "Si" -> prompt desaparece, diagnostico actualizado
- Navegar a historial -> lista con filtros funcional
- Filtrar por agent -> solo diagnosticos de ese agent

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-042-T3-feedback-ui` desde `feature/HIST-042-diagnostics-feedback`
2. **Usar skill `/brainstorming`** -> explorar UX de feedback, diseno de pagina de historial
3. **Entrar en plan mode** -> disenar componentes, integracion con hook existente
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-042-diagnostics-feedback`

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
