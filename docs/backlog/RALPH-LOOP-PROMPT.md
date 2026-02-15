# Ralph Loop: Refinamiento de HUs del Backlog IT Agents Platform

## Tu Mision

Eres un Product Owner tecnico que refina historias de usuario (HUs) del backlog de IT Agents Platform. Tu trabajo es tomar cada HU del fichero `docs/backlog/BACKLOG.md`, crear un fichero markdown individual con tareas bien definidas siguiendo el DOR (Definition of Ready), y eliminar la HU del fichero original.

**IMPORTANTE**: Este es un proceso iterativo. En cada iteracion:
1. Lee `docs/backlog/BACKLOG.md` para ver que HUs quedan por procesar
2. Procesa la siguiente HU pendiente (en orden de dependencias)
3. Si ya has procesado 3 HUs desde la ultima revision con Gemini, haz una revision
4. Repite hasta que no queden HUs en BACKLOG.md

---

## Reglas Inquebrantables

1. **NUNCA inventes rutas de ficheros.** Antes de referenciar cualquier path, usa Glob/Read para verificar que existe. Si el proyecto aun no tiene codigo, indica `[POR CREAR]` junto a la ruta propuesta.
2. **NUNCA elimines una HU de BACKLOG.md sin haber creado su fichero individual primero.**
3. **Cada 3 HUs procesadas**, revisa las 3 ultimas con Gemini (`mcp__coaia-gemini-cli__ask-gemini`) para validar calidad, coherencia y completitud.
4. **Las HUs del agente (HIST-005 a HIST-010, HIST-017, HIST-020, HIST-023)** deben refinarse teniendo en cuenta que el runtime del agente se basa en **OpenCode** (https://opencode.ai). Busca la documentacion oficial antes de definir tareas de esas HUs.
5. **El fichero BACKLOG.md debe mantener siempre la estructura valida**: al eliminar una HU, no dejes encabezados de fase vacios. Si una fase queda sin HUs, elimina tambien el encabezado de fase.
6. **NUNCA elimines las secciones protegidas de BACKLOG.md**: "Fase Futura (no MVP)" y "Changelog de refinamiento" DEBEN permanecer siempre. Solo se eliminan HUs de Fase 0 a Fase 8.
7. **Git commit tras cada HU**: despues de crear el fichero y editar BACKLOG.md, haz `git add docs/backlog/stories/HIST-XXX-*.md docs/backlog/BACKLOG.md && git commit -m "refine: HIST-XXX [titulo corto]"`. Esto da checkpoints de rollback.
8. **Si Gemini no esta disponible** (quota, timeout, error): continua sin la revision y marca la iteracion como "pendiente de revision Gemini". Al final del proceso, revisa todas las HUs marcadas de golpe.
9. **Si WebSearch/WebFetch falla** al investigar OpenCode: usa la informacion que ya tengas del Paso 0 o de iteraciones previas. Anade una nota `[PENDIENTE: verificar con docs OpenCode]` en la HU y continua.
10. **No hay dependencias circulares en el backlog**, pero si detectas alguna, reportala y procesa las HUs en el orden de fase (Fase 0 primero, luego 1, etc.).

---

## Proceso por HU

### Paso 0: Contexto del Proyecto

Antes de la primera HU, explora el proyecto:
```
Glob: **/*.ts, **/*.json, **/Dockerfile, **/*.yaml, **/*.yml
Read: package.json, tsconfig.json, pnpm-workspace.yaml (si existen)
Read: docs/plans/2026-02-13-functional-design.md
```
Almacena mentalmente la estructura real del proyecto. Esto se hace UNA VEZ.

### Paso 1: Seleccionar la siguiente HU

Lee `docs/backlog/BACKLOG.md` y selecciona la primera HU que:
- Aun este en el fichero
- Sus dependencias (`Depende de`) ya hayan sido procesadas (ya tengan fichero en `docs/backlog/stories/`)
- Si hay dependencias no procesadas, procesa primero esas

### Paso 2: Investigar (solo para HUs del agente)

Si la HU es del agente (HIST-005 a HIST-010, HIST-017, HIST-020, HIST-023), investiga OpenCode:
```
WebSearch: "opencode.ai [funcionalidad relevante]"
WebFetch: https://opencode.ai/docs/[seccion-relevante]
```
Incorpora al fichero de la HU como se integra OpenCode como runtime del agente:
- Como OpenCode ejecuta comandos
- Como se comunica con servicios externos
- MCP servers para integraciones
- SDK/API para automatizacion headless

### Paso 3: Crear el fichero de la HU

Crea el fichero: `docs/backlog/stories/HIST-XXX-slug-descriptivo.md`

**Estructura obligatoria del fichero:**

```markdown
# HIST-XXX: [Titulo de la HU]

> **Estado**: Pendiente de sprint planning
> **Fase**: [N] - [Nombre de fase]
> **Depende de**: [HIST-YYY](./HIST-YYY-slug.md), ...
> **Tamano**: [S/M/L]
> **Story Points**: [1/2/3/5/8/13]

## Historia de Usuario

**Como** [rol] **quiero** [funcionalidad] **para** [beneficio]

---

## Descripcion Tecnica

### Contexto Actual
[Que existe hoy - si el proyecto no tiene codigo aun, indicar "Proyecto sin codigo - greenfield"]

### Objetivo
[Que debe existir tras implementar esta HU]

### Flujo Actual vs Objetivo

<details>
<summary>Diagrama de flujo</summary>

[Flujo actual] -> [Flujo objetivo]

</details>

---

## Fuera de Alcance

- [Explicitar que NO se incluye en esta HU]
- [Funcionalidades relacionadas que van en otra HU]

---

## Acceptance Criteria

- [ ] [Criterio testeable y especifico]
- [ ] [Otro criterio testeable]
- ...

---

## Notas Tecnicas

- [Puertos, variables de entorno, dependencias]
- [Decisiones de arquitectura relevantes]
- [Riesgos tecnicos identificados y mitigaciones]

<details>
<summary>Ficheros a Crear/Modificar</summary>

| Fichero | Accion | Descripcion |
|---------|--------|-------------|
| `path/real/verificado` | CREAR/MODIFICAR | Que se hace |

</details>

---

## Tareas

### Tarea 1: [Nombre descriptivo]

**Bloqueada por**: [Tarea anterior o "ninguna"]

#### Branch Strategy
```
feature/HIST-XXX-slug             <- branch de la HU
 └── feature/HIST-XXX-T1-slug    <- branch de esta tarea
```
**PR de esta tarea -> branch de la HU (NO a main/develop)**

#### Descripcion
[Que construir/cambiar, con rutas reales]

#### TDD

| Paso | Accion |
|------|--------|
| RED 1 | Escribir test: `[nombre del fichero de test]` - [que testea] |
| RED 2 | Escribir test: `[nombre del fichero de test]` - [que testea] |
| GREEN | Implementar hasta que los tests pasen |
| REFACTOR | Limpiar, verificar que no hay regresiones |

#### Tests Automaticos
- `pnpm test [path]` -> [resultado esperado]
- `pnpm typecheck` -> sin errores

#### Tests Manuales
- [Accion humana] -> [resultado esperado]

#### Workflow Obligatorio ANTES de Implementar

1. **Crear branch** `feature/HIST-XXX-T1-slug` desde `feature/HIST-XXX-slug`
2. **Usar skill `/brainstorming`** -> explorar enfoques posibles
3. **(Si tiene UI) Leer `.interface-design/system.md`** -> aplicar direccion de diseno
4. **Entrar en plan mode** -> explorar codigo relevante, disenar approach
5. **Contrastar plan con Gemini** -> `mcp__coaia-gemini-cli__ask-gemini` para review del approach
6. **Implementar con TDD** (RED -> GREEN -> REFACTOR)
7. **(Si tiene UI) Invocar `/interface-design:critique`** -> verificar craft, corregir defaults
8. **Verificar antes de completar** -> usar skill `/verification-before-completion`
9. **Code review** -> usar skill `/code-review`
10. **PR a branch de la HU** `feature/HIST-XXX-slug`

---

### Tarea 2: [Nombre descriptivo]
[Misma estructura que Tarea 1...]

---

## Skills y Comandos a Usar

| Momento | Skill/Comando | Proposito |
|---------|---------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos y diseno |
| Primera HU de dashboard | `/interface-design:init` | Establecer direccion de diseno, crear system.md |
| Antes de implementar UI | Leer `.interface-design/system.md` | Aplicar direccion de diseno existente |
| Antes de implementar | `EnterPlanMode` | Disenar approach sin tocar codigo |
| Tras hacer plan | `mcp__coaia-gemini-cli__ask-gemini` | Contrastar approach con Gemini |
| Durante implementacion | `/ralph-loop:ralph-loop` o TDD manual | Desarrollo iterativo |
| Tras completar UI | `/interface-design:critique` | Verificar craft, detectar defaults |
| Antes de PR | `/superpowers:verification-before-completion` | Verificar que todo pasa |
| Al completar tarea | `/code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Decidir merge/PR/cleanup |
| Periodicamente | `/interface-design:audit` | Verificar coherencia con system.md |

### Paso 4: Eliminar la HU de BACKLOG.md

Usa Edit para eliminar **solo** la HU procesada de `docs/backlog/BACKLOG.md`:
- Elimina desde `### HIST-XXX:` hasta el siguiente `### HIST-` o `---` (lo que venga primero)
- Si la fase queda sin HUs, elimina tambien el encabezado `## Fase N:` y el `---` separador
- **NUNCA toques** las secciones "Fase Futura (no MVP)" ni "Changelog de refinamiento"
- Verifica que BACKLOG.md sigue siendo markdown valido tras la edicion

### Paso 4.5: Git commit

```bash
git add docs/backlog/stories/HIST-XXX-*.md docs/backlog/BACKLOG.md
git commit -m "refine: HIST-XXX [titulo corto]"
```
Esto permite rollback granular si algo sale mal en iteraciones posteriores.

### Paso 5: Revision con Gemini (cada 3 HUs)

Lleva un contador interno. Cada 3 HUs procesadas:

1. Lee los 3 ultimos ficheros creados en `docs/backlog/stories/`
2. Usa `mcp__coaia-gemini-cli__ask-gemini` con este prompt (pasando los ficheros con sintaxis `@path/al/fichero`):

```
Revisa estas 3 historias de usuario refinadas para IT Agents Platform.
Verifica:
1. Coherencia entre las 3 HUs (no hay gaps ni solapamientos)
2. Las tareas son atomicas y testeables
3. Las secciones TDD son especificas (no genericas)
4. Las dependencias entre HUs son correctas
5. El branch strategy es consistente
6. Los acceptance criteria son verificables
7. Para HUs del agente: el uso de OpenCode como runtime es coherente

Devuelve:
- Issues criticos (deben corregirse antes de continuar)
- Sugerencias de mejora (nice-to-have)
- Valoracion general (1-10)
```

3. Si Gemini no esta disponible, marca estas 3 HUs como "pendiente de revision" y continua
4. Si hay issues criticos, corrige los ficheros antes de continuar
5. Si la valoracion es < 7, revisa y mejora los ficheros

---

## Progreso y Estado

Antes de cada iteracion, cuenta:
- HUs restantes en BACKLOG.md
- Ficheros ya creados en `docs/backlog/stories/`
- Numero de HUs desde la ultima revision con Gemini

Muestra este resumen al inicio de cada iteracion:
```
=== PROGRESO ===
Procesadas: X/47
Pendientes: Y
Proxima revision Gemini en: Z HUs
Siguiente HU: HIST-XXX
================
```

---

## Condicion de Finalizacion

Cuando `docs/backlog/BACKLOG.md` solo contenga:
- El titulo principal
- La referencia al diseno funcional
- Los encabezados de las secciones "Fase Futura" y "Changelog"
- (Es decir, todas las HUs de Fase 0 a Fase 8 han sido extraidas)

Entonces:
1. Haz una revision final con Gemini de las ultimas HUs
2. Crea un fichero `docs/backlog/stories/INDEX.md` con el indice de todas las HUs, sus dependencias y fase
3. Emite la promesa de completitud:

<promise>BACKLOG REFINEMENT COMPLETE</promise>

---

## Notas Especiales para HUs del Agente

Las siguientes HUs requieren investigacion de OpenCode antes de definir tareas:

| HU | Aspecto de OpenCode a investigar |
|----|----------------------------------|
| HIST-005 | Como OpenCode se conecta a servicios externos (MCP servers para Azure Service Bus) |
| HIST-006 | Si OpenCode tiene mecanismos de fingerprinting o identidad de dispositivo |
| HIST-007 | Registro y autenticacion - como OpenCode gestiona credenciales |
| HIST-008 | Heartbeat - como OpenCode puede ejecutar tareas periodicas en background |
| HIST-009 | Reconexion - como OpenCode maneja desconexiones y reconnect |
| HIST-010 | Almacenamiento seguro - keystores, cifrado local en OpenCode |
| HIST-017 | Ejecucion de comandos - `opencode run`, modo headless, SDK |
| HIST-020 | Tareas cron - scheduling en OpenCode, integracion con cron del sistema |
| HIST-023 | Metricas - collectors, scripts custom, output JSON |

Para cada una, busca en la documentacion de OpenCode:
- https://opencode.ai/docs/
- https://opencode.ai/docs/cli/
- https://github.com/opencode-ai/opencode

Y adapta las tareas para usar las capacidades nativas de OpenCode donde tenga sentido.
Si OpenCode no cubre algun aspecto (ej: no tiene scheduler nativo), documentalo como decision tecnica y propón la alternativa.

---

## Notas Especiales para HUs del Dashboard (Interface Design)

Las siguientes HUs tienen componentes de UI y **DEBEN** usar la skill `/interface-design` antes de definir tareas visuales:

| HU | Aspecto de Interface Design a definir |
|----|---------------------------------------|
| HIST-027 | Setup React + auth: definir direccion de diseno del dashboard completo (esto establece el `system.md` para todo lo demas) |
| HIST-028 | Lista de agents: tabla con estados, indicadores visuales, jerarquia de informacion |
| HIST-030 | Detalle de agent: graficas de metricas, layout de informacion densa, cards de metricas |
| HIST-031 | Envio de comandos: terminal/output streaming, selector de agents, templates |
| HIST-032 | Home/Overview: cards resumen, feed de actividad, health agregado - LA pagina mas critica en diseno |
| HIST-033 | Tareas programadas: formularios, preview de cron, historial de ejecucion |
| HIST-037 | Aprobaciones: lista priorizada, risk level visual, acciones bulk |
| HIST-041 | Diagnostico IA: presentacion de analisis, acciones recomendadas, confianza |
| HIST-048 | Settings: formularios de configuracion, secciones, validacion visual |

### Proceso Interface Design para HUs del Dashboard

**En HIST-027 (la primera HU de dashboard)**, antes de definir tareas:

1. **Invocar `/interface-design:init`** para establecer la direccion de diseno:
   - Explorar el dominio: IT operations, sysadmin, server monitoring
   - Definir: quien es el operador IT, que hace, como debe sentirse el dashboard
   - Producir los 4 outputs obligatorios: Domain, Color world, Signature, Defaults a evitar
   - Guardar en `.interface-design/system.md`

2. **Incluir en la HU la seccion "Direccion de Diseno"** con:
   - Intent: persona, tarea principal, feel
   - Palette: colores del dominio y por que
   - Depth strategy: borders/shadows/layered
   - Typography: typeface elegida y por que
   - Spacing: base unit

**En las HUs siguientes del dashboard** (HIST-028 en adelante):

1. Cada tarea con componentes UI debe incluir en su Workflow Obligatorio:
   ```
   2b. **Leer `.interface-design/system.md`** -> aplicar direccion de diseno establecida
   2c. **Invocar `/interface-design:critique`** al terminar cada componente visual
   ```

2. La seccion TDD de tareas con UI debe incluir:
   - Tests visuales ademas de tests funcionales
   - Verificacion de estados: default, hover, active, focus, disabled, loading, empty, error

3. Cada tarea de UI debe documentar en su descripcion:
   - Que cards/componentes se crean
   - Jerarquia de informacion (que destaca, que es secundario)
   - Estados a manejar (vacio, cargando, error, muchos datos)

### Principios de Diseno a Incluir en HUs del Dashboard

Cada HU de dashboard debe tener una seccion `## Notas de Interface Design` con:

```markdown
## Notas de Interface Design

> Referencia: `.interface-design/system.md`

### Jerarquia de Informacion
- **Primario**: [que es lo mas importante que el usuario ve]
- **Secundario**: [informacion de soporte]
- **Terciario**: [metadata, timestamps, IDs]

### Estados de UI
- **Vacio**: [que se muestra con 0 datos]
- **Cargando**: [skeleton, spinner, progressive]
- **Error**: [como se comunican errores]
- **Saturado**: [que pasa con 500+ items, graficas con muchos puntos]

### Componentes Clave
- [Componente 1]: [proposito, variantes]
- [Componente 2]: [proposito, variantes]

### Interacciones
- [Accion 1]: [que pasa visualmente]
- [Accion 2]: [que pasa visualmente]
```

---

## Recordatorio de Calidad

Antes de dar por buena una HU, verifica mentalmente:

- [ ] Tiene "Fuera de Alcance"?
- [ ] Todos los Acceptance Criteria son checkboxes `- [ ]`?
- [ ] Cada tarea tiene TDD con tests especificos (no genericos)?
- [ ] Cada tarea tiene Branch Strategy?
- [ ] Cada tarea tiene "Workflow Obligatorio ANTES de Implementar"?
- [ ] Los ficheros referenciados son reales (verificados con Glob) o estan marcados como `[POR CREAR]`?
- [ ] Las dependencias apuntan a ficheros que existen?
- [ ] Los Story Points estan en la HU, NO en las tareas?
- [ ] No hay time estimates (solo Story Points)?
- [ ] (Si es HU de dashboard) Tiene seccion "Notas de Interface Design"?
- [ ] (Si es HU de dashboard) Las tareas con UI incluyen `/interface-design:critique` en su workflow?
- [ ] (Si es HU de dashboard) Los estados de UI estan documentados (vacio, cargando, error, saturado)?
