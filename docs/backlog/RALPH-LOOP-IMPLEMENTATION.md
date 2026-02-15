# Ralph Loop: Implementacion de IT Agents Platform (Fases 0-3)

## Objetivo

Implementar las 20 historias de usuario necesarias para un flujo E2E testeable:
**Agent se registra → envia heartbeats → recibe comando → lo ejecuta → cloud recibe resultado**

Al terminar este loop, deberas poder:
1. `docker compose up -d` para levantar PostgreSQL
2. `pnpm --filter @it-agents/cloud-api dev` para arrancar la API
3. Arrancar el agent y que se registre automaticamente en el cloud
4. Ver el agent online via `GET /agents`
5. Enviar un comando via `POST /agents/:id/commands`
6. Ver el resultado via `GET /agents/:id/commands/:id`

**Total: 20 HUs, ~89 Story Points**

---

## Prerequisitos (ya completados)

- [x] Azure Service Bus namespace `sb-it-agents-jmulero` creado (Standard, swedencentral)
- [x] 5 topics + 5 subscriptions creados en Azure
- [x] Entra ID App Registration `it-agents-platform` (client_id: `a5d0d03c-b534-4980-a6d7-0857c4e4fe68`)
- [x] AI Foundry `foundry-jmulero` con modelos desplegados
- [x] `.env` con todas las credenciales
- [x] `.env.example` commiteado
- [x] `docker-compose.yml` con PostgreSQL 16
- [x] 48 HUs refinadas en `docs/backlog/stories/`

---

## Orden de Implementacion (respeta dependencias)

```
#   | ID       | Titulo                                    | SP | Fase | Depende de
----|----------|-------------------------------------------|----|------|------------------
 1  | HIST-001 | Inicializar monorepo con pnpm workspaces  |  5 |  0   | -
 2  | HIST-002 | Definir tipos compartidos en shared        |  3 |  0   | 001
 3  | HIST-003 | Configurar CI basico con GitHub Actions    |  2 |  0   | 001
 4  | HIST-004 | Configurar variables de entorno y secretos |  2 |  0   | 001
 5  | HIST-006 | Generacion de device fingerprint           |  3 |  1   | 001
 6  | HIST-011 | Esquema de BD PostgreSQL inicial           |  5 |  2   | 002, 004
 7  | HIST-005 | Conexion del agent a Azure Service Bus     |  5 |  1   | 002, 004
 8  | HIST-015 | Config Service Bus topics y subscriptions  |  5 |  2   | 004
 9  | HIST-012 | API REST basica con autenticacion          |  5 |  2   | 011
10  | HIST-052 | Generacion de registration tokens          |  3 |  2   | 012
11  | HIST-013 | Cloud: procesamiento de registro de agents |  5 |  2   | 011, 005
12  | HIST-007 | Registro del agent en el cloud             |  5 |  1   | 005, 006
13  | HIST-014 | Cloud: procesamiento de heartbeats         |  5 |  2   | 013
14  | HIST-010 | Almacenamiento local seguro de credenciales|  3 |  1   | 007
15  | HIST-008 | Heartbeat del agent                       |  5 |  1   | 007
16  | HIST-009 | Reconexion del agent tras desconexion      |  5 |  1   | 008
17  | HIST-016 | Cola de comandos por agent                 |  5 |  3   | 011, 015
18  | HIST-019 | API para enviar comandos a agents          |  5 |  3   | 012, 016
19  | HIST-017 | Agent: recepcion y ejecucion de comandos   |  8 |  3   | 016, 009
20  | HIST-018 | Cloud: recepcion de resultados de comandos |  5 |  3   | 016
```

---

## Reglas Inquebrantables

1. **Lee el fichero de la HU COMPLETO antes de tocar codigo.** Cada HU tiene tareas, TDD, acceptance criteria y notas tecnicas definidas. No improvises.
2. **Sigue el Workflow Obligatorio de cada tarea.** Cada tarea en cada HU define: brainstorming -> plan mode -> Gemini review -> TDD -> verification -> code review -> PR. NO te saltes pasos.
3. **TDD es obligatorio.** RED primero (test que falla), GREEN despues (implementacion minima), REFACTOR al final. Si una HU define pasos TDD especificos, sigue esos exactamente.
4. **Todos los tests deben pasar antes de avanzar.** `pnpm test` y `pnpm typecheck` deben ser verdes antes de dar una tarea por completada.
5. **Branch strategy por tarea.** Cada tarea va en su branch (`feature/HIST-XXX-T1-slug`), PR a branch de la HU (`feature/HIST-XXX-slug`), y al completar la HU merge a `main`.
6. **Commit atomico por tarea completada.** No commits de WIP ni de codigo roto.
7. **Si un test falla y no puedes resolverlo en 3 intentos**, para y reporta. No continues con la siguiente tarea ni HU.
8. **No sobreingenieria.** Implementa exactamente lo que dice la HU. Si dice "mock de X", mockea. Si dice "sin UI", no hagas UI.
9. **Docker Compose debe estar levantado.** Antes de cualquier tarea que use PostgreSQL, verifica que `docker compose up -d` esta corriendo.
10. **Usa las credenciales del .env.** No hardcodees connection strings, API keys, ni tenant IDs.

---

## Proceso por HU

### Paso 0: Contexto (solo primera vez)

Antes de la primera HU:
```
1. Read docs/plans/2026-02-13-functional-design.md
2. Glob **/*.ts **/*.json **/pnpm-workspace.yaml **/tsconfig.json
3. docker compose up -d  (levantar PostgreSQL)
4. Verificar: docker compose ps (postgres healthy)
```

### Paso 1: Leer la HU completa

```
Read docs/backlog/stories/HIST-XXX-slug.md
```

Identifica:
- Cuantas tareas tiene
- Que dependencias tiene (ya implementadas?)
- Que paquete(s) afecta (agent, cloud-api, shared, dashboard)
- Tecnologias/dependencias npm nuevas

### Paso 2: Crear branch de la HU

```bash
git checkout main
git pull
git checkout -b feature/HIST-XXX-slug
```

### Paso 3: Iterar por cada tarea

Para cada tarea de la HU, en orden:

#### 3a. Crear branch de la tarea
```bash
git checkout feature/HIST-XXX-slug
git checkout -b feature/HIST-XXX-T{N}-slug
```

#### 3b. Brainstorming (obligatorio)
```
Invocar /brainstorming
```
Explorar: intent del usuario, requisitos, edge cases, enfoques posibles.

#### 3c. Plan mode
```
EnterPlanMode
```
- Explorar codigo existente relevante
- Disenar approach concreto
- Definir ficheros a crear/modificar
- Salir con ExitPlanMode cuando el plan este listo

#### 3d. Review del plan con Gemini
```
mcp__coaia-gemini-cli__ask-gemini (modelo: gemini-2.5-flash)
```
Pasar el plan y pedir review. Si hay issues criticos, ajustar antes de implementar.

**Si Gemini no esta disponible**: continua sin review, marca como "pendiente revision Gemini".

#### 3e. Implementar con TDD

Seguir los pasos TDD definidos en la HU:

1. **RED**: Escribir test(s) que fallan
   ```bash
   pnpm --filter @it-agents/{package} test  # debe FALLAR
   ```
2. **GREEN**: Implementar codigo minimo para que pasen
   ```bash
   pnpm --filter @it-agents/{package} test  # debe PASAR
   ```
3. **REFACTOR**: Limpiar, sin romper tests
   ```bash
   pnpm --filter @it-agents/{package} test  # debe seguir PASANDO
   pnpm typecheck  # sin errores
   ```

#### 3f. Verificacion
```
Invocar /superpowers:verification-before-completion
```

#### 3g. Code review
```
Invocar /superpowers:requesting-code-review
```

#### 3h. Commit y PR de la tarea
```bash
git add -A
git commit -m "feat(HIST-XXX): T{N} - {descripcion corta}"
git checkout feature/HIST-XXX-slug
git merge feature/HIST-XXX-T{N}-slug --no-ff
```

### Paso 4: Completar la HU

Cuando todas las tareas de la HU estan merged en su branch:

```bash
# Verificacion final
pnpm test
pnpm typecheck

# Merge a main
git checkout main
git merge feature/HIST-XXX-slug --no-ff -m "feat: HIST-XXX {titulo}"
```

### Paso 5: Revision con Gemini (cada 3 HUs)

Cada 3 HUs implementadas, usar Gemini para revisar:
```
Revisa el codigo implementado en las ultimas 3 HUs de IT Agents Platform:
- HIST-XXX, HIST-YYY, HIST-ZZZ

Verifica:
1. El codigo sigue los patrones definidos en las HUs
2. Los tests cubren los acceptance criteria
3. No hay vulnerabilidades de seguridad obvias
4. La arquitectura es coherente entre los paquetes
5. Los tipos compartidos se usan correctamente
6. No hay codigo muerto ni dependencias innecesarias

Devuelve:
- Issues criticos (deben corregirse)
- Sugerencias de mejora
- Valoracion general (1-10)
```

### Paso 6: Test E2E informal (cada fase completada)

**Tras Fase 0** (HUs 1-4):
```bash
pnpm test        # todos los tests pasan
pnpm typecheck   # sin errores
pnpm build       # compila sin errores
```

**Tras Fase 1 + Fase 2** (HUs 5-16):
```bash
docker compose up -d
pnpm --filter @it-agents/cloud-api dev  # API arranca sin errores
# En otra terminal:
curl http://localhost:3001/health       # 200 OK
# Arrancar agent -> debe registrarse y enviar heartbeats
curl http://localhost:3001/agents       # debe mostrar el agent online
```

**Tras Fase 3** (HUs 17-20) - TEST COMPLETO:
```bash
# Con cloud-api y agent corriendo:
# 1. Crear registration token
curl -X POST http://localhost:3001/registration-tokens -H "Authorization: Bearer {token}"
# 2. Agent se registra con el token
# 3. Verificar agent online
curl http://localhost:3001/agents
# 4. Enviar comando
curl -X POST http://localhost:3001/agents/{id}/commands \
  -H "Authorization: Bearer {token}" \
  -d '{"command": "hostname", "timeout_seconds": 30}'
# 5. Ver resultado
curl http://localhost:3001/agents/{id}/commands/{cmd_id}
# Debe mostrar status: "completed" con el hostname del agent
```

---

## Progreso y Estado

Antes de cada iteracion, muestra:
```
╔══════════════════════════════════════════════╗
║  RALPH LOOP - IT AGENTS PLATFORM             ║
║  Implementacion Fases 0-3                    ║
╠══════════════════════════════════════════════╣
║  Completadas: X/20 HUs                      ║
║  SP completados: Y/89                        ║
║  Fase actual: {N} - {nombre}                 ║
║  Siguiente: HIST-XXX - {titulo}              ║
║  Review Gemini en: Z HUs                     ║
║  Tests: {PASS/FAIL}                          ║
╚══════════════════════════════════════════════╝
```

---

## Notas Especiales

### HUs del Agent (requieren investigacion OpenCode)
Las HUs HIST-005, HIST-006, HIST-007, HIST-008, HIST-009, HIST-010, HIST-017 son del agent que usa **OpenCode** como runtime. Antes del brainstorming de cada una:
```
WebSearch: "opencode.ai {funcionalidad relevante}"
WebFetch: https://opencode.ai/docs/
```
Cada HU del agent ya tiene una seccion detallando como se integra OpenCode. Sigue esas indicaciones.

### HIST-015: Service Bus topics (ya parcialmente hecho)
Los topics y subscriptions ya estan creados en Azure via `az cli`. Esta HU se centra en crear el **codigo** que define la topologia (constants.ts, topology.ts) y el provisioner idempotente (provisioner.ts). El provisioner debe detectar que ya existen y no recrearlos.

### Credenciales disponibles en .env
```
AZURE_SERVICEBUS_CONNECTION_STRING  -> Service Bus
AZURE_TENANT_ID / AZURE_CLIENT_ID  -> Entra ID
AZURE_OPENAI_ENDPOINT / API_KEY    -> AI Foundry (no necesario hasta Fase 7)
POSTGRES_*                          -> PostgreSQL local (docker compose)
```

### Primera HU con UI (fuera de este loop)
Este loop NO incluye dashboard (Fase 5). Si al terminar quieres continuar con el dashboard, las HUs HIST-027 y HIST-028 son las primeras y requieren `/interface-design:init` antes de implementar.

---

## Condicion de Finalizacion

Cuando las 20 HUs esten implementadas, mergeadas a main, y el test E2E informal de Fase 3 pase:

```
1. Agent se registra automaticamente al arrancar
2. Agent envia heartbeats cada 30 segundos
3. Cloud muestra agent como "online" en GET /agents
4. Se puede enviar un comando via POST /agents/:id/commands
5. Agent ejecuta el comando y reporta resultado
6. Cloud muestra resultado en GET /agents/:id/commands/:id
```

Entonces emite:

<promise>E2E MVP IMPLEMENTATION COMPLETE - Fases 0-3</promise>

---

## Skills y Herramientas

| Momento | Skill/Herramienta | Proposito |
|---------|-------------------|-----------|
| Antes de cada tarea | `/brainstorming` | Explorar intent, requisitos, edge cases |
| Antes de implementar | `EnterPlanMode` | Disenar approach |
| Tras el plan | `mcp__coaia-gemini-cli__ask-gemini` | Review con Gemini (gemini-2.5-flash) |
| Durante implementacion | TDD (RED/GREEN/REFACTOR) | Desarrollo iterativo |
| Antes de dar por completada | `/superpowers:verification-before-completion` | Verificar tests y tipos |
| Al completar tarea | `/superpowers:requesting-code-review` | Review de calidad |
| Al completar HU | `/superpowers:finishing-a-development-branch` | Merge strategy |
| Cada 3 HUs | `mcp__coaia-gemini-cli__ask-gemini` | Review batch |
| Para HUs del agent | `WebSearch/WebFetch` OpenCode docs | Investigar runtime |