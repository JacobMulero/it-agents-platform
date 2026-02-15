# Indice de Historias de Usuario

> 48 HUs en 8 fases. Gaps en numeracion (026, 044, 049, 051) corresponden a historias movidas a Fase Futura.
>
> **Paradigma IA-first**: El agente es un **daemon IA basado en OpenCode**. No ejecuta comandos clasicos predefinidos, sino que recibe **prompts** que el LLM interpreta y ejecuta autonomamente usando las herramientas disponibles (bash, filesystem, etc.). Esto aplica a ejecucion de tareas, metricas, diagnosticos y cualquier interaccion con el sistema operativo.

---

## Fase 0: Fundacion (4 HUs - 12 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-001](./HIST-001-inicializar-monorepo.md) | Inicializar monorepo con pnpm workspaces | M | 5 | Done |
| [HIST-002](./HIST-002-tipos-compartidos-shared.md) | Definir tipos compartidos en shared package | S | 3 | Done |
| [HIST-003](./HIST-003-ci-github-actions.md) | Configurar CI basico con GitHub Actions | S | 2 | Done |
| [HIST-004](./HIST-004-configuracion-env.md) | Configurar variables de entorno y secretos | S | 2 | Done |

## Fase 1: Agent Core (6 HUs - 26 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-005](./HIST-005-conexion-service-bus.md) | Conexion del agent a Azure Service Bus | M | 5 | Done |
| [HIST-006](./HIST-006-device-fingerprint.md) | Generacion de device fingerprint | S | 3 | Done |
| [HIST-007](./HIST-007-registro-agent-cloud.md) | Registro del agent en el cloud | M | 5 | Done |
| [HIST-008](./HIST-008-heartbeat-agent.md) | Heartbeat del agent | M | 5 | Done |
| [HIST-009](./HIST-009-reconexion-agent.md) | Reconexion del agent tras desconexion | M | 5 | Done |
| [HIST-010](./HIST-010-almacenamiento-seguro-credenciales.md) | Almacenamiento local seguro de credenciales | S | 3 | Done |

## Fase 2: Cloud API (6 HUs - 28 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-011](./HIST-011-esquema-bd-postgresql.md) | Esquema de base de datos PostgreSQL inicial | M | 5 | Done |
| [HIST-012](./HIST-012-api-rest-autenticacion.md) | API REST basica con autenticacion | M | 5 | Done |
| [HIST-013](./HIST-013-procesamiento-registro-agents.md) | Cloud: procesamiento de registro de agents | M | 5 | Done |
| [HIST-014](./HIST-014-procesamiento-heartbeats.md) | Cloud: procesamiento de heartbeats | M | 5 | Done |
| [HIST-015](./HIST-015-service-bus-topics.md) | Configuracion de Azure Service Bus topics y subscriptions | M | 5 | Done |
| [HIST-052](./HIST-052-registration-tokens.md) | Generacion de registration tokens para agents | S | 3 | In Progress (T1 done) |

## Fase 3: Ejecucion de prompts y tareas IA (7 HUs - 41 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-016](./HIST-016-cola-comandos.md) | Cola de comandos por agent | M | 5 | Done |
| [HIST-017](./HIST-017-ejecucion-comandos-agent.md) | Agent: recepcion y ejecucion de comandos | L | 8 | Done |
| [HIST-018](./HIST-018-recepcion-resultados-cloud.md) | Cloud: recepcion de resultados de comandos | M | 5 | Done |
| [HIST-019](./HIST-019-api-enviar-comandos.md) | API para enviar comandos a agents | M | 5 | Done |
| [HIST-020](./HIST-020-tareas-cron-agent.md) | Sistema de tareas programadas (prompts IA) en el agent | L | 8 | Pendiente (reescrita v2) |
| [HIST-021](./HIST-021-api-crud-tareas-programadas.md) | API CRUD para tareas programadas | M | 5 | Pendiente |
| [HIST-022](./HIST-022-plantillas-comandos.md) | Plantillas de prompts IA (prompt templates) | M | 5 | Pendiente (reescrita v2) |

## Fase 4: Monitoreo y metricas IA (3 HUs - 24 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-023](./HIST-023-recoleccion-metricas-agent.md) | Agent: recoleccion de metricas via prompts IA | L | 8 | Pendiente (reescrita v2) |
| [HIST-024](./HIST-024-ingesta-metricas-cloud.md) | Cloud: ingesta y almacenamiento de metricas | L | 8 | Pendiente |
| [HIST-025](./HIST-025-sistema-alertas.md) | Sistema de alertas con analisis IA | L | 8 | Pendiente (revisada v2) |

## Fase 5: Dashboard MVP (7 HUs - 38 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-027](./HIST-027-setup-react-auth.md) | Setup del proyecto React con autenticacion Entra ID | M | 5 | Pendiente |
| [HIST-028](./HIST-028-pagina-lista-agents.md) | Pagina de lista de agents | M | 5 | Pendiente |
| [HIST-029](./HIST-029-websocket-realtime.md) | Conexion WebSocket para updates en tiempo real | M | 5 | Pendiente |
| [HIST-030](./HIST-030-detalle-agent-metricas.md) | Pagina de detalle de agent con metricas | L | 8 | Pendiente |
| [HIST-031](./HIST-031-pagina-envio-comandos.md) | Pagina de envio de prompts IA | M | 5 | Pendiente |
| [HIST-032](./HIST-032-pagina-home-overview.md) | Pagina Home / Overview | M | 5 | Pendiente |
| [HIST-033](./HIST-033-gestion-tareas-cron-dashboard.md) | Gestion de tareas programadas en dashboard | M | 5 | Pendiente |

## Fase 6: Human-in-the-loop (5 HUs - 26 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-034](./HIST-034-modelo-approval-requests.md) | Modelo de datos para approval requests | M | 5 | Pendiente |
| [HIST-035](./HIST-035-approval-policies-tenant.md) | Configuracion de approval policies por tenant | M | 5 | Pendiente |
| [HIST-036](./HIST-036-flujo-aprobacion.md) | Flujo de aprobacion: agent solicita, cloud gestiona | L | 8 | Pendiente |
| [HIST-037](./HIST-037-pagina-aprobaciones-dashboard.md) | Pagina de aprobaciones en dashboard | M | 5 | Pendiente |
| [HIST-038](./HIST-038-audit-trail-aprobaciones.md) | Audit trail de aprobaciones | S | 3 | Pendiente |

## Fase 7: Diagnostico IA (4 HUs - 21 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-039](./HIST-039-integracion-azure-openai.md) | Integracion con Azure OpenAI para diagnostico | M | 5 | Pendiente |
| [HIST-040](./HIST-040-recoleccion-contexto-diagnostico.md) | Recoleccion de contexto IA para diagnostico (v2 - IA-first) | L | 8 | Pendiente (reescrita v2) |
| [HIST-041](./HIST-041-flujo-diagnostico-dashboard.md) | Flujo completo de diagnostico en dashboard | L | 8 | Pendiente |
| [HIST-042](./HIST-042-historial-diagnosticos-feedback.md) | Historial de diagnosticos con feedback | S | 3 | Pendiente |

## Fase 8: Polish y produccion (6 HUs - 48 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-043](./HIST-043-gestion-usuarios-roles.md) | Gestion de usuarios y roles | M | 8 | Pendiente |
| [HIST-045](./HIST-045-actualizacion-remota-descarga.md) | Actualizacion remota de agents: notificacion y descarga | M | 8 | Pendiente |
| [HIST-046](./HIST-046-actualizacion-remota-rollback.md) | Actualizacion remota de agents: restart y rollback | M | 8 | Pendiente |
| [HIST-047](./HIST-047-tenant-onboarding-limites.md) | Tenant onboarding y limites | M | 8 | Pendiente |
| [HIST-048](./HIST-048-settings-tenant-dashboard.md) | Pagina de Settings del tenant en dashboard | M | 8 | Pendiente |
| [HIST-050](./HIST-050-health-checks-observabilidad.md) | Health checks y observabilidad del cloud | M | 8 | Pendiente |

---

## Progreso

| Fase | HUs | SP | Completadas | SP Completados |
|------|-----|----|-------------|----------------|
| 0 - Fundacion | 4 | 12 | 4 | 12 |
| 1 - Agent Core | 6 | 26 | 6 | 26 |
| 2 - Cloud API | 6 | 28 | 5 (+1 parcial) | 25 |
| 3 - Ejecucion de prompts IA | 7 | 41 | 4 | 23 |
| 4 - Monitoreo y metricas IA | 3 | 24 | 0 | 0 |
| 5 - Dashboard MVP | 7 | 38 | 0 | 0 |
| 6 - Human-in-the-loop | 5 | 26 | 0 | 0 |
| 7 - Diagnostico IA | 4 | 24 | 0 | 0 |
| 8 - Polish y produccion | 6 | 48 | 0 | 0 |
| **Total** | **48** | **267** | **19** (+1 parcial) | **86** (32%) |

---

## Grafo de Dependencias (simplificado)

```
Fase 0: HIST-001 -> HIST-002, HIST-003, HIST-004

Fase 1: HIST-004 -> HIST-005 -> HIST-007 -> HIST-008 -> HIST-009
                     HIST-005 -> HIST-006 -> HIST-007
                                             HIST-007 -> HIST-010

Fase 2: HIST-002,004 -> HIST-011 -> HIST-012 -> HIST-052
        HIST-004 -> HIST-015
        HIST-011,005 -> HIST-013 -> HIST-014

Fase 3: HIST-011,015 -> HIST-016 -> HIST-017,018
        HIST-012,016 -> HIST-019 -> HIST-022
        HIST-017 -> HIST-020 -> HIST-021

Fase 4: HIST-009 -> HIST-023
        HIST-015,011 -> HIST-024 -> HIST-025

Fase 5: HIST-012 -> HIST-027 -> HIST-028 -> HIST-030,032
        HIST-012 -> HIST-029 -> HIST-031
        HIST-021,027 -> HIST-033

Fase 6: HIST-011 -> HIST-034 -> HIST-035,036
        HIST-029,036 -> HIST-037
        HIST-036 -> HIST-038

Fase 7: HIST-024,025 -> HIST-039
        HIST-017,023 -> HIST-040
        HIST-039,040,030 -> HIST-041 -> HIST-042

Fase 8: HIST-027,012 -> HIST-043
        HIST-017 -> HIST-045 -> HIST-046
        HIST-011,015 -> HIST-047
        HIST-035,027 -> HIST-048
        HIST-012 -> HIST-050
```
