# HIST-048: Pagina de Settings del tenant en dashboard

> **Estado**: Pendiente de sprint planning
> **Fase**: 8 - Polish y produccion
> **Depende de**: [HIST-035](./HIST-035-approval-policies-tenant.md), [HIST-027](./HIST-027-setup-react-auth.md)
> **Tamano**: M
> **Story Points**: 8

## Historia de Usuario

**Como** admin **quiero** configurar los ajustes de mi tenant desde el dashboard **para** no depender de llamadas directas a la API

---

## Descripcion Tecnica

### Contexto Actual
Proyecto greenfield. Tras HIST-035 existen las APIs para consultar y actualizar la politica de aprobacion del tenant (GET/PUT /tenant/settings/approval-policy) y HIST-027 proporciona el dashboard React con autenticacion. Los settings del tenant (approval policy, retencion, alertas) se gestionan exclusivamente via API - no hay interfaz visual para configurarlos.

### Objetivo
Crear una pagina de Settings en el dashboard con multiples secciones que permitan al admin configurar todos los ajustes del tenant de forma visual:
1. **General**: Nombre del tenant, informacion basica
2. **Approval Policy**: Seleccion de politica (always-ask, allowlist, critical-only, autonomous) con configuracion de allowlist
3. **Retencion**: Periodo de retencion de metricas (dias)
4. **Alertas**: Thresholds por defecto para alertas de CPU, memoria, disco

### Flujo

<details>
<summary>Diagrama de flujo</summary>

**Flujo de edicion de settings:**
```
Admin navega a Settings en dashboard
      |
  Pagina carga: GET /tenant/settings
  Muestra tabs/secciones: General | Approval | Retention | Alerts
      |
  Admin selecciona seccion
      |
  Formulario con valores actuales pre-cargados
      |
  Admin modifica valores
      |
  Validacion client-side en tiempo real (formulario)
      |
  Admin pulsa "Save Changes"
      |
  PUT /tenant/settings/<seccion>
      |
  ┌────────────────────────┐     ┌────────────────────────────┐
  │ Respuesta 200          │     │ Respuesta 4xx/5xx          │
  │ Toast "Settings saved" │     │ Toast error con mensaje    │
  │ Formulario actualizado │     │ Formulario NO se resetea   │
  └────────────────────────┘     └────────────────────────────┘
```

**Estructura de ficheros:**
```
packages/dashboard/src/
├── pages/
│   └── settings/
│       ├── SettingsPage.tsx             # Layout con tabs/navegacion lateral
│       ├── GeneralSettingsSection.tsx   # Seccion general
│       ├── ApprovalSettingsSection.tsx  # Seccion approval policy
│       ├── RetentionSettingsSection.tsx # Seccion retencion
│       └── AlertSettingsSection.tsx     # Seccion alertas
├── components/
│   └── settings/
│       ├── SettingsSidebar.tsx          # Navegacion lateral de secciones
│       ├── ApprovalPolicySelector.tsx   # Radio group con descripcion de cada politica
│       ├── AllowlistEditor.tsx          # Editor de acciones permitidas (solo para allowlist)
│       ├── RetentionSlider.tsx          # Slider para dias de retencion
│       └── ThresholdInput.tsx           # Input numerico con unidad (%, dias, etc.)
├── hooks/
│   └── useTenantSettings.ts            # Hook para leer/actualizar settings
├── __tests__/
│   └── pages/
│       └── settings/
│           ├── SettingsPage.test.tsx
│           ├── ApprovalSettingsSection.test.tsx
│           └── RetentionSettingsSection.test.tsx
```

</details>

---

## Fuera de Alcance

- Gestion de usuarios (HIST-043 tiene su propia pagina en Settings)
- Gestion de tenants como super-admin (HIST-047 se gestiona via API)
- Configuracion de integraciones externas (Slack, email, webhooks - fase futura)
- Configuracion de agent groups (fase futura)
- Configuracion de command templates (se gestiona desde la pagina de Commands)
- Historial de cambios de settings (audit trail)
- Exportacion/importacion de settings
- Permisos granulares por seccion (todo Settings requiere rol admin)

---

## Acceptance Criteria

- [ ] Pagina de Settings accesible desde navegacion principal del dashboard (icono de engranaje o similar)
- [ ] Pagina solo accesible para usuarios con rol `admin` (operator y viewer ven redirect o 403)
- [ ] Seccion General: muestra nombre del tenant (editable), tenant ID (solo lectura), fecha de creacion
- [ ] Seccion Approval Policy: radio group con las 4 politicas (always-ask, allowlist, critical-only, autonomous)
- [ ] Seccion Approval Policy: cuando se selecciona `allowlist`, aparece editor de acciones permitidas
- [ ] Seccion Approval Policy: descripcion clara de cada politica visible junto a la opcion
- [ ] Seccion Retention: slider o input numerico para dias de retencion (min 1, max 365)
- [ ] Seccion Retention: muestra nota sobre impacto de cambiar retencion ("Metrics older than X days will be deleted")
- [ ] Seccion Alerts: inputs para thresholds por defecto: CPU (%), memoria (%), disco (%)
- [ ] Seccion Alerts: validacion de rangos (0-100 para porcentajes)
- [ ] Formularios con validacion client-side en tiempo real (bordes rojos, mensajes de error inline)
- [ ] Boton "Save Changes" deshabilitado si no hay cambios o si hay errores de validacion
- [ ] Al guardar: loading state en boton, toast de exito/error
- [ ] Cambios se aplican inmediatamente (sin necesidad de re-deploy o restart)
- [ ] Si dos admins editan settings simultaneamente, el ultimo en guardar gana (sin optimistic locking en MVP)

---

## Notas de Interface Design

### Jerarquia de Informacion
1. **Titulo de pagina**: "Settings" con breadcrumb si viene de otra pagina
2. **Navegacion lateral**: Lista de secciones con iconos (General, Approval, Retention, Alerts, Users)
3. **Area de contenido**: Formulario de la seccion seleccionada con titulo y descripcion
4. **Footer de seccion**: Boton "Save Changes" alineado a la derecha, "Discard Changes" como texto link

### Estados de UI
- **Loading**: Skeleton de formulario mientras carga settings del servidor
- **Pristine**: Formulario cargado con datos actuales, boton "Save" deshabilitado (gris)
- **Dirty**: Usuario ha modificado algo, boton "Save" activo (color primario)
- **Validating**: Bordes rojos en campos invalidos, mensajes de error inline debajo del campo
- **Saving**: Boton "Save" muestra spinner, campos deshabilitados temporalmente
- **Saved**: Toast verde "Settings updated successfully"
- **Error**: Toast rojo con mensaje de error del servidor, formulario mantiene valores editados
- **Navigating away with unsaved changes**: Confirm dialog "You have unsaved changes. Leave anyway?"

### Componentes Clave
- `SettingsSidebar`: Navegacion vertical con items [General (icono info), Approval (icono shield), Retention (icono clock), Alerts (icono bell), Users (icono people - link a UsersPage de HIST-043)]
- `ApprovalPolicySelector`: Radio group estilo card (cada opcion es un card con titulo, descripcion y icono). Al seleccionar `allowlist`, expande editor de acciones inline.
- `AllowlistEditor`: Lista editable de acciones permitidas. Cada fila: accion (text input), boton delete. Boton "Add action" al final. Acciones pueden ser strings exactos o patrones con wildcard (*).
- `RetentionSlider`: Slider horizontal con labels en extremos (1 day - 365 days), valor actual mostrado en badge. Input numerico alternativo para precision.
- `ThresholdInput`: Input numerico con label, unidad (%), rango min-max, stepper +/-.

### Interacciones
- Navegar entre secciones: click en sidebar -> contenido cambia sin perder datos de secciones no guardadas (cada seccion es independiente)
- Editar campo: cambio en cualquier campo -> boton "Save" se activa -> indicador visual de campo modificado (opcional: highlight amarillo)
- Cambiar approval policy: click en radio -> si cambia a allowlist, editor aparece con animacion slide-down -> si cambia desde allowlist, confirmar "Your allowlist will be preserved but inactive"
- Guardar: click "Save" -> spinner en boton -> toast success/error -> boton vuelve a estado deshabilitado
- Descartar: click "Discard Changes" -> campos vuelven a valores originales -> boton "Save" se desactiva

---

## Notas Tecnicas

- **API de Settings**: Reutilizar el endpoint GET/PUT /tenant/settings existente de HIST-035. Extender si es necesario para soportar las secciones adicionales (general, retention, alerts). Estructura esperada:
  ```json
  {
    "general": { "name": "Acme Corp" },
    "approval_policy": { "mode": "allowlist", "allowlist": ["restart_service", "check_*"] },
    "retention": { "days": 30 },
    "alerts": { "cpu_threshold": 90, "memory_threshold": 90, "disk_threshold": 85 }
  }
  ```

- **Formularios**: Usar React Hook Form o similar para gestion de estado de formulario, validacion y dirty tracking. Cada seccion es un formulario independiente (guardar una seccion no afecta a otra).

- **Unsaved changes guard**: Usar `window.onbeforeunload` para navegacion fuera del SPA y un guard de React Router para navegacion dentro del SPA.

- **Responsive**: En mobile, el sidebar se convierte en tabs horizontales o un dropdown selector de seccion.

- **Accesibilidad**: Labels para todos los inputs, aria-describedby para mensajes de error, keyboard navigation entre secciones (Tab + Arrow keys en sidebar).

- **Race condition entre admins**: En MVP, se acepta "last write wins". Si dos admins editan simultaneamente, no hay merge ni conflicto visible. Futuro: optimistic locking con ETag/version field.

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `packages/dashboard/src/pages/settings/SettingsPage.tsx` [POR CREAR] | CREAR | Layout principal con sidebar y area de contenido |
| `packages/dashboard/src/pages/settings/GeneralSettingsSection.tsx` [POR CREAR] | CREAR | Formulario de settings generales |
| `packages/dashboard/src/pages/settings/ApprovalSettingsSection.tsx` [POR CREAR] | CREAR | Formulario de approval policy con allowlist editor |
| `packages/dashboard/src/pages/settings/RetentionSettingsSection.tsx` [POR CREAR] | CREAR | Formulario de retencion con slider |
| `packages/dashboard/src/pages/settings/AlertSettingsSection.tsx` [POR CREAR] | CREAR | Formulario de thresholds de alertas |
| `packages/dashboard/src/components/settings/SettingsSidebar.tsx` [POR CREAR] | CREAR | Navegacion lateral de secciones |
| `packages/dashboard/src/components/settings/ApprovalPolicySelector.tsx` [POR CREAR] | CREAR | Radio group estilo card para politicas |
| `packages/dashboard/src/components/settings/AllowlistEditor.tsx` [POR CREAR] | CREAR | Editor de acciones permitidas |
| `packages/dashboard/src/components/settings/RetentionSlider.tsx` [POR CREAR] | CREAR | Slider de dias de retencion |
| `packages/dashboard/src/components/settings/ThresholdInput.tsx` [POR CREAR] | CREAR | Input numerico con validacion de rango |
| `packages/dashboard/src/hooks/useTenantSettings.ts` [POR CREAR] | CREAR | Hook para CRUD de settings |
| `packages/dashboard/src/__tests__/pages/settings/SettingsPage.test.tsx` [POR CREAR] | CREAR | Tests de pagina completa |
| `packages/dashboard/src/__tests__/pages/settings/ApprovalSettingsSection.test.tsx` [POR CREAR] | CREAR | Tests de approval section |
| `packages/dashboard/src/__tests__/pages/settings/RetentionSettingsSection.test.tsx` [POR CREAR] | CREAR | Tests de retention section |

</details>

---

## Tareas

### Tarea 1: Implementar layout de Settings con navegacion y seccion General

**Bloqueada por**: ninguna (HIST-035 y HIST-027 deben estar completadas)

#### Branch Strategy
```
feature/HIST-048-settings-dashboard                  <- branch de la HU
 └── feature/HIST-048-T1-settings-layout             <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `SettingsPage.tsx` con el layout principal: sidebar de navegacion lateral y area de contenido. Crear `SettingsSidebar.tsx` con las secciones. Implementar la seccion General con formulario para nombre del tenant y datos de solo lectura. Crear `useTenantSettings.ts` hook para comunicacion con la API. Proteger la pagina para que solo sea accesible para admins.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `SettingsPage.test.tsx` - renderiza sidebar con secciones (General, Approval, Retention, Alerts, Users) |
| RED 2 | Escribir test: click en seccion del sidebar -> muestra contenido de esa seccion |
| RED 3 | Escribir test: usuario con rol `operator` ve redirect a home (no accede a Settings) |
| RED 4 | Escribir test: seccion General muestra nombre editable y tenant ID readonly |
| RED 5 | Escribir test: modificar nombre -> boton "Save" se activa |
| RED 6 | Escribir test: submit General -> llama PUT /tenant/settings con datos actualizados |
| GREEN | Implementar layout, sidebar, seccion General, hook |
| REFACTOR | Verificar responsive (sidebar -> tabs en mobile), accesibilidad |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "SettingsPage"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Navegar a Settings como admin -> sidebar y seccion General visibles
- Editar nombre -> guardar -> toast success
- Navegar a Settings como viewer -> redirect a home

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-048-T1-settings-layout` desde `feature/HIST-048-settings-dashboard`
2. **Leer `.interface-design/system.md`** -> comprender sistema de diseno y componentes disponibles
3. **Usar skill `/brainstorming`** -> explorar layout de settings, patron de navegacion lateral
4. **Entrar en plan mode** -> disenar componentes, estados, routing
5. **Usar skill `/interface-design:critique`** -> validar diseno de interface antes de implementar
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-048-settings-dashboard`

---

### Tarea 2: Implementar seccion Approval Policy con selector y editor de allowlist

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-048-settings-dashboard                      <- branch de la HU
 └── feature/HIST-048-T2-approval-section                <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `ApprovalSettingsSection.tsx` con el radio group de politicas (estilo card), `ApprovalPolicySelector.tsx` como componente reutilizable, y `AllowlistEditor.tsx` para gestionar la lista de acciones permitidas cuando la politica es `allowlist`. Conectar con la API PUT /tenant/settings/approval-policy.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `ApprovalSettingsSection.test.tsx` - renderiza 4 opciones de politica con la actual seleccionada |
| RED 2 | Escribir test: seleccionar 'allowlist' -> editor de acciones aparece |
| RED 3 | Escribir test: cambiar desde 'allowlist' a otra -> confirmar dialog "Allowlist will be preserved but inactive" |
| RED 4 | Escribir test: anadir accion a allowlist -> aparece en la lista |
| RED 5 | Escribir test: eliminar accion de allowlist -> desaparece de la lista |
| RED 6 | Escribir test: guardar -> llama PUT con politica y allowlist actualizadas |
| GREEN | Implementar componentes de approval settings |
| REFACTOR | Verificar animaciones, accesibilidad del radio group |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "ApprovalSettings"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Cambiar politica de always-ask a allowlist -> editor aparece con animacion
- Anadir acciones a allowlist -> guardar -> recargar pagina -> acciones persisten
- Cambiar a autonomous -> warning visible sobre riesgos

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-048-T2-approval-section` desde `feature/HIST-048-settings-dashboard`
2. **Leer `.interface-design/system.md`** -> comprender componentes de formulario disponibles
3. **Usar skill `/brainstorming`** -> explorar UX del radio group estilo card, editor de lista
4. **Entrar en plan mode** -> disenar interaccion de cambio de politica, transiciones
5. **Usar skill `/interface-design:critique`** -> validar diseno de approval settings
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-048-settings-dashboard`

---

### Tarea 3: Implementar secciones Retention y Alerts

**Bloqueada por**: Tarea 1

#### Branch Strategy
```
feature/HIST-048-settings-dashboard                       <- branch de la HU
 └── feature/HIST-048-T3-retention-alerts                 <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
Crear `RetentionSettingsSection.tsx` con slider de dias de retencion y nota de impacto. Crear `AlertSettingsSection.tsx` con inputs de thresholds para CPU, memoria y disco. Crear componentes reutilizables `RetentionSlider.tsx` y `ThresholdInput.tsx`. Implementar unsaved changes guard para toda la pagina de Settings.

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `RetentionSettingsSection.test.tsx` - renderiza slider con valor actual del tenant |
| RED 2 | Escribir test: mover slider -> nota de impacto actualiza "Metrics older than X days will be deleted" |
| RED 3 | Escribir test: valor fuera de rango (0 o 366) -> error de validacion |
| RED 4 | Escribir test: `AlertSettingsSection.test.tsx` - renderiza 3 inputs (CPU, memory, disk) con valores actuales |
| RED 5 | Escribir test: valor de threshold > 100 -> error de validacion |
| RED 6 | Escribir test: guardar thresholds -> llama PUT con valores actualizados |
| RED 7 | Escribir test: navegar fuera con cambios sin guardar -> dialog de confirmacion |
| GREEN | Implementar componentes de retention, alerts, unsaved changes guard |
| REFACTOR | Verificar accesibilidad de slider, keyboard navigation |

#### Tests Automaticos
- `pnpm --filter @it-agents/dashboard test -- --grep "RetentionSettings"` -> pasan
- `pnpm --filter @it-agents/dashboard test -- --grep "AlertSettings"` -> pasan
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- Mover slider de retencion -> nota cambia en tiempo real
- Guardar thresholds de alertas -> recargar -> valores persisten
- Editar campo y navegar a otra pagina -> dialog "unsaved changes"

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-048-T3-retention-alerts` desde `feature/HIST-048-settings-dashboard`
2. **Leer `.interface-design/system.md`** -> comprender componentes de formulario disponibles
3. **Usar skill `/brainstorming`** -> explorar UX de slider, inputs con validacion
4. **Entrar en plan mode** -> disenar interacciones, validacion, unsaved changes guard
5. **Usar skill `/interface-design:critique`** -> validar diseno de retention y alerts
6. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review
7. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-048-settings-dashboard`

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Antes de UI | Leer `.interface-design/system.md` | Comprender sistema de diseno |
| Antes de UI | `/interface-design:critique` | Validar diseno de interface |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | TDD manual | Desarrollo iterativo |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
