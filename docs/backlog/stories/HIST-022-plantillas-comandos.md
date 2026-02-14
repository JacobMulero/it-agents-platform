# HIST-022: Plantillas de comandos (command templates)

> **Estado**: Pendiente de sprint planning
> **Fase**: 3 - Ejecucion de comandos y tareas
> **Depende de**: [HIST-019](./HIST-019-api-enviar-comandos.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** plantillas de comandos reutilizables **para** ejecutar operaciones comunes de forma consistente

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-019 existe la API para enviar comandos a agents. Los operadores escriben comandos manualmente cada vez, lo que es propenso a errores y poco consistente. Se necesitan plantillas pre-definidas que estandaricen operaciones comunes y permitan parametrizacion.

### Objetivo
Sistema de command templates en el cloud-api que permita:
- CRUD de plantillas con nombre, descripcion, comando con placeholders y timeout
- Plantillas aisladas por tenant
- Ejecutar una plantilla con parametros que reemplazan los placeholders
- Plantillas predefinidas del sistema (seed) que cada tenant puede copiar/modificar
- Validacion de que todos los placeholders tienen valor al ejecutar

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

**Objetivo:**
```
Admin crea template:
  nombre: "Reiniciar servicio"
  comando: "systemctl restart {{service_name}}"
  parametros: [{ name: "service_name", description: "Nombre del servicio", required: true }]
  timeout: 60
      |
  Persistir en BD con tenant_id
      |
  Retornar 201 con template_id

---

Operador ejecuta template:
  POST /templates/:id/execute
  body: {
    agent_id: "uuid" (o agent_ids para bulk),
    parameters: { "service_name": "nginx" }
  }
      |
  Cargar template de BD
      |
  Validar que todos los parametros required tienen valor
      |
  Renderizar comando: "systemctl restart nginx"
      |
  Sanitizar comando renderizado (mismas reglas que HIST-017)
      |
  Delegar a CommandQueueService.enqueue()
  con el comando renderizado
      |
  Retornar 201 con command_id(s)

---

Placeholders:
  Formato: {{nombre_parametro}}
  Solo alfanumerico y guiones bajos: [a-zA-Z_][a-zA-Z0-9_]*
  No se permite anidamiento: {{{{nested}}}}
  No se permite expresiones: {{1+1}}, {{process.env.SECRET}}
```

**Estructura de ficheros:**
```
packages/cloud-api/src/
├── models/
│   └── command-template.ts              # Modelo/entity CommandTemplate
├── repositories/
│   └── command-template-repository.ts   # Acceso a BD
├── services/
│   └── command-template-service.ts      # Logica de negocio
├── routes/
│   └── template-routes.ts              # Definicion de rutas
├── controllers/
│   └── template-controller.ts          # Handlers de las rutas
├── validators/
│   └── template-validators.ts          # Validacion de request body
├── utils/
│   └── template-renderer.ts            # Renderizado de placeholders
├── migrations/
│   └── XXX-create-command-templates.ts  # Migracion BD
└── __tests__/
    ├── repositories/
    │   └── command-template-repository.test.ts
    ├── services/
    │   └── command-template-service.test.ts
    ├── routes/
    │   └── template-routes.test.ts
    ├── utils/
    │   └── template-renderer.test.ts
    └── validators/
        └── template-validators.test.ts
```

</details>

---

## Fuera de Alcance

- Pagina de gestion de templates en el dashboard (HIST-033 o futuro)
- Templates globales cross-tenant (solo por tenant para MVP)
- Versionado de templates (para MVP, se sobreescriben)
- Templates con logica condicional (if/else, loops)
- Templates con scripts multi-linea (solo comandos de una linea para MVP)
- Marketplace de templates compartidos entre tenants
- Templates que referencien otros templates (composicion)
- Auto-completado de parametros basado en metricas del agent

---

## Acceptance Criteria

- [ ] `POST /templates` - crear template con: name, description, command (con placeholders `{{param}}`), parameters (array de definiciones), timeout_seconds, category (opcional)
- [ ] `GET /templates` - listar templates del tenant con filtros (category) y paginacion
- [ ] `GET /templates/:id` - obtener detalle de un template
- [ ] `PUT /templates/:id` - actualizar template
- [ ] `DELETE /templates/:id` - eliminar template
- [ ] `POST /templates/:id/execute` - ejecutar template con parametros en uno o varios agents
- [ ] Parametros con definicion: name, description, required (boolean), default_value (opcional), validation (opcional: regex pattern)
- [ ] Al ejecutar: validar que todos los parametros `required=true` sin `default_value` tienen valor proporcionado
- [ ] Al ejecutar: reemplazar `{{param}}` con valores proporcionados, usando default_value si no se proporciona valor
- [ ] Al ejecutar: si un parametro tiene `validation` regex, validar el valor contra el pattern
- [ ] Placeholders solo aceptan formato `{{[a-zA-Z_][a-zA-Z0-9_]*}}`; rechazar expresiones o anidamiento
- [ ] Comando renderizado pasa por sanitizacion de HIST-017 antes de encolarse (los templates no bypasan seguridad)
- [ ] RLS en tabla `command_templates` filtrando por tenant_id
- [ ] Solo usuarios con rol `operator` o `admin` pueden gestionar templates (403 si viewer)
- [ ] Seed de templates predefinidos al crear tenant (ej: "Check disk space", "Restart service", "View logs")
- [ ] Tests unitarios e integracion pasan

---

## Notas Tecnicas

- Tabla `command_templates`:
  ```sql
  CREATE TABLE command_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    command TEXT NOT NULL,
    parameters JSONB NOT NULL DEFAULT '[]',
    timeout_seconds INTEGER NOT NULL DEFAULT 300,
    category VARCHAR(50),
    is_system BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  ```
- Campo `parameters` JSONB con schema:
  ```json
  [
    {
      "name": "service_name",
      "description": "Nombre del servicio a reiniciar",
      "required": true,
      "default_value": null,
      "validation": "^[a-zA-Z0-9_.-]+$"
    }
  ]
  ```
- Templates `is_system=true` son los seed y no se pueden eliminar (solo modificar)
- Seed templates sugeridos:
  - "Check disk space": `df -h {{mount_point}}` (mount_point default "/")
  - "Restart service": `systemctl restart {{service_name}}`
  - "View logs": `tail -n {{lines}} {{log_path}}` (lines default "100")
  - "Check memory": `free -h`
  - "List processes": `ps aux --sort=-{{sort_by}}` (sort_by default "%mem")
- **Seguridad critica**: El template renderer NO debe usar `eval()`, `Function()`, ni template literals de JavaScript con interpolacion. Debe hacer reemplazo de strings puro y simple. Un template malicioso no debe poder ejecutar codigo
- Riesgo: command injection via parametros. Ejemplo: template `echo {{message}}`, parametro `message="; rm -rf /"`. Mitigar: el comando renderizado pasa por el mismo `CommandSanitizer` de HIST-017. Ademas, si el parametro tiene `validation` regex, validar antes de renderizar
- Riesgo: template con placeholder que no existe en la lista de parametros. Mitigar: al crear/actualizar template, verificar que todos los `{{placeholders}}` del comando tienen definicion en el array de parametros
- Constraint UNIQUE en `(tenant_id, name)` para evitar templates duplicados dentro del mismo tenant

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/cloud-api/src/migrations/XXX-create-command-templates.ts` [POR CREAR] | CREAR | Migracion: tabla command_templates |
| `packages/cloud-api/src/models/command-template.ts` [POR CREAR] | CREAR | Modelo/entity CommandTemplate |
| `packages/cloud-api/src/repositories/command-template-repository.ts` [POR CREAR] | CREAR | Repository CRUD |
| `packages/cloud-api/src/services/command-template-service.ts` [POR CREAR] | CREAR | Logica de negocio |
| `packages/cloud-api/src/utils/template-renderer.ts` [POR CREAR] | CREAR | Renderizado seguro de placeholders |
| `packages/cloud-api/src/routes/template-routes.ts` [POR CREAR] | CREAR | Definicion de rutas |
| `packages/cloud-api/src/controllers/template-controller.ts` [POR CREAR] | CREAR | Handlers de endpoints |
| `packages/cloud-api/src/validators/template-validators.ts` [POR CREAR] | CREAR | Schemas de validacion |
| `packages/cloud-api/src/__tests__/utils/template-renderer.test.ts` [POR CREAR] | CREAR | Tests del renderer |
| `packages/cloud-api/src/__tests__/repositories/command-template-repository.test.ts` [POR CREAR] | CREAR | Tests del repository |
| `packages/cloud-api/src/__tests__/services/command-template-service.test.ts` [POR CREAR] | CREAR | Tests del servicio |
| `packages/cloud-api/src/__tests__/routes/template-routes.test.ts` [POR CREAR] | CREAR | Tests de integracion |
| `packages/cloud-api/src/__tests__/validators/template-validators.test.ts` [POR CREAR] | CREAR | Tests de validacion |
| `packages/cloud-api/src/routes/index.ts` [MODIFICAR] | MODIFICAR | Registrar rutas de templates |
| `packages/shared/src/types/template.ts` [POR CREAR] | CREAR | Tipos compartidos: CommandTemplate, TemplateParameter |
| `packages/shared/src/index.ts` [MODIFICAR] | MODIFICAR | Re-exportar tipos de template |

</details>

---

## Tareas

### Tarea 1: Crear migracion, modelos y template renderer

**Bloqueada por**: ninguna (HIST-019 debe estar completada)

#### Branch Strategy
```
feature/HIST-022-plantillas                        <- branch de la HU
 └── feature/HIST-022-T1-model-renderer            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear migracion para tabla `command_templates` con RLS e indices. Crear modelo TypeScript y tipos compartidos. Implementar `TemplateRenderer` que reemplaza placeholders `{{param}}` con valores de forma segura (sin eval/interpolacion).

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `template-renderer.test.ts` - renderizar `"systemctl restart {{service}}"` con `{ service: "nginx" }` -> debe retornar `"systemctl restart nginx"` |
| RED 2 | Escribir test: `template-renderer.test.ts` - renderizar con parametro faltante y required=true -> debe lanzar error |
| RED 3 | Escribir test: `template-renderer.test.ts` - renderizar con parametro faltante pero default_value definido -> debe usar default |
| RED 4 | Escribir test: `template-renderer.test.ts` - renderizar con valor que no pasa validation regex -> debe lanzar error |
| RED 5 | Escribir test: `template-renderer.test.ts` - renderizar con placeholder anidado `{{{{nested}}}}` -> debe lanzar error de formato |
| RED 6 | Escribir test: `template-renderer.test.ts` - renderizar con valor que contiene `{{otro}}` -> debe tratar como literal, no re-renderizar |
| RED 7 | Escribir test: `template-renderer.test.ts` - verificar que placeholders en comando coinciden con parametros definidos -> error si hay placeholder sin definicion |
| GREEN | Implementar TemplateRenderer con reemplazo puro de strings |
| REFACTOR | Verificar seguridad: no eval, no interpolacion, no re-renderizado |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests del renderer pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Renderizar template con parametros variados -> verificar output correcto

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-022-T1-model-renderer` desde `feature/HIST-022-plantillas`
2. **Usar skill `/brainstorming`** -> explorar seguridad del renderer, formatos de placeholder
3. **Entrar en plan mode** -> disenar API del renderer, regex para placeholders
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-022-plantillas`

---

### Tarea 2: Implementar CRUD completo de templates (servicio, controller, rutas)

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-022-plantillas                        <- branch de la HU
 └── feature/HIST-022-T2-crud-templates            <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar repository, servicio de negocio, validadores, controller y rutas para CRUD completo de templates. Incluir seed de templates predefinidos.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `template-routes.test.ts` - POST /templates con body valido -> debe retornar 201 con template_id |
| RED 2 | Escribir test: `template-routes.test.ts` - POST /templates con nombre duplicado en mismo tenant -> debe retornar 409 |
| RED 3 | Escribir test: `template-routes.test.ts` - GET /templates -> debe retornar lista paginada |
| RED 4 | Escribir test: `template-routes.test.ts` - PUT /templates/:id -> debe actualizar y retornar 200 |
| RED 5 | Escribir test: `template-routes.test.ts` - DELETE /templates/:id de template is_system -> debe retornar 403 |
| RED 6 | Escribir test: `template-validators.test.ts` - body con placeholder sin definicion de parametro -> debe rechazar |
| RED 7 | Escribir test: `command-template-service.test.ts` - verificar seed de templates al crear tenant -> debe existir templates predefinidos |
| GREEN | Implementar repository, servicio, validadores, controller, rutas, seed |
| REFACTOR | Verificar formato de respuesta, paginacion, manejo de errores |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de rutas, servicio y validadores pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- CRUD completo de template via curl/httpie

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-022-T2-crud-templates` desde `feature/HIST-022-plantillas`
2. **Usar skill `/brainstorming`** -> explorar seed strategy, constraint de nombre unico
3. **Entrar en plan mode** -> disenar endpoints, servicio, validadores
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-022-plantillas`

---

### Tarea 3: Implementar ejecucion de templates con parametros

**Bloqueada por**: Tarea 1, Tarea 2

#### Branch Strategy
```
feature/HIST-022-plantillas                        <- branch de la HU
 └── feature/HIST-022-T3-execute-template          <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Implementar `POST /templates/:id/execute` que recibe agent_id (o agent_ids) y parametros, renderiza el template, sanitiza el comando resultante y lo encola via `CommandQueueService`.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `template-routes.test.ts` - POST /templates/:id/execute con agent_id y parametros validos -> debe retornar 201 con command_id |
| RED 2 | Escribir test: `template-routes.test.ts` - POST /templates/:id/execute sin parametro required -> debe retornar 400 |
| RED 3 | Escribir test: `template-routes.test.ts` - POST /templates/:id/execute con parametro que no pasa validation regex -> debe retornar 400 |
| RED 4 | Escribir test: `template-routes.test.ts` - POST /templates/:id/execute con agent_ids (bulk) -> debe retornar 201 con array de command_ids |
| RED 5 | Escribir test: `command-template-service.test.ts` - ejecutar template con parametro que causa command injection tras renderizar -> debe ser rechazado por sanitizer |
| GREEN | Implementar endpoint execute, integracion con renderer y CommandQueueService |
| REFACTOR | Verificar que sanitizacion se aplica al comando renderizado, no al template |

#### Tests Automaticos
- `pnpm --filter @it-agents/cloud-api test` -> tests de ejecucion pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Ejecutar template "Restart service" con parametro service_name="nginx" -> verificar comando correcto encolado
- Ejecutar template con parametro malicioso -> rechazado

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-022-T3-execute-template` desde `feature/HIST-022-plantillas`
2. **Usar skill `/brainstorming`** -> explorar integracion renderer + sanitizer + queue
3. **Entrar en plan mode** -> disenar flujo de ejecucion, validaciones
4. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
5. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
6. **Verificar antes de completar** -> usar skill `/verification-before-completion`
7. **Code review** -> usar skill `/code-review`
8. **PR a branch de la HU** `feature/HIST-022-plantillas`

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
