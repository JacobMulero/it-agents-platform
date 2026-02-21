# Indice de Historias de Usuario

> 66 HUs en 12 fases (48 MVP completadas + 18 post-MVP propuestas). Gaps en numeracion (026, 044, 049, 051) corresponden a historias movidas a Fase Futura.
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
| [HIST-052](./HIST-052-registration-tokens.md) | Generacion de registration tokens para agents | S | 3 | Done |

## Fase 3: Ejecucion de prompts y tareas IA (7 HUs - 41 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-016](./HIST-016-cola-comandos.md) | Cola de comandos por agent | M | 5 | Done |
| [HIST-017](./HIST-017-ejecucion-comandos-agent.md) | Agent: recepcion y ejecucion de comandos | L | 8 | Done |
| [HIST-018](./HIST-018-recepcion-resultados-cloud.md) | Cloud: recepcion de resultados de comandos | M | 5 | Done |
| [HIST-019](./HIST-019-api-enviar-comandos.md) | API para enviar comandos a agents | M | 5 | Done |
| [HIST-020](./HIST-020-tareas-cron-agent.md) | Sistema de tareas programadas (prompts IA) en el agent | L | 8 | Done |
| [HIST-021](./HIST-021-api-crud-tareas-programadas.md) | API CRUD para tareas programadas | M | 5 | Done |
| [HIST-022](./HIST-022-plantillas-comandos.md) | Plantillas de prompts IA (prompt templates) | M | 5 | Done |

## Fase 4: Monitoreo y metricas IA (3 HUs - 24 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-023](./HIST-023-recoleccion-metricas-agent.md) | Agent: recoleccion de metricas via prompts IA | L | 8 | Done |
| [HIST-024](./HIST-024-ingesta-metricas-cloud.md) | Cloud: ingesta y almacenamiento de metricas | L | 8 | Done |
| [HIST-025](./HIST-025-sistema-alertas.md) | Sistema de alertas con analisis IA | L | 8 | Done |

## Fase 5: Dashboard MVP (7 HUs - 38 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-027](./HIST-027-setup-react-auth.md) | Setup del proyecto React con autenticacion Entra ID | M | 5 | Done |
| [HIST-028](./HIST-028-pagina-lista-agents.md) | Pagina de lista de agents | M | 5 | Done |
| [HIST-029](./HIST-029-websocket-realtime.md) | Conexion WebSocket para updates en tiempo real | M | 5 | Done |
| [HIST-030](./HIST-030-detalle-agent-metricas.md) | Pagina de detalle de agent con metricas | L | 8 | Done |
| [HIST-031](./HIST-031-pagina-envio-comandos.md) | Pagina de envio de prompts IA | M | 5 | Done |
| [HIST-032](./HIST-032-pagina-home-overview.md) | Pagina Home / Overview | M | 5 | Done |
| [HIST-033](./HIST-033-gestion-tareas-cron-dashboard.md) | Gestion de tareas programadas en dashboard | M | 5 | Done |

## Fase 6: Human-in-the-loop (5 HUs - 26 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-034](./HIST-034-modelo-approval-requests.md) | Modelo de datos para approval requests | M | 5 | Done |
| [HIST-035](./HIST-035-approval-policies-tenant.md) | Configuracion de approval policies por tenant | M | 5 | Done |
| [HIST-036](./HIST-036-flujo-aprobacion.md) | Flujo de aprobacion: agent solicita, cloud gestiona | L | 8 | Done |
| [HIST-037](./HIST-037-pagina-aprobaciones-dashboard.md) | Pagina de aprobaciones en dashboard | M | 5 | Done |
| [HIST-038](./HIST-038-audit-trail-aprobaciones.md) | Audit trail de aprobaciones | S | 3 | Done |

## Fase 7: Diagnostico IA (4 HUs - 24 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-039](./HIST-039-integracion-azure-openai.md) | Integracion con Azure OpenAI para diagnostico | M | 5 | Done |
| [HIST-040](./HIST-040-recoleccion-contexto-diagnostico.md) | Recoleccion de contexto IA para diagnostico (v2 - IA-first) | L | 8 | Done |
| [HIST-041](./HIST-041-flujo-diagnostico-dashboard.md) | Flujo completo de diagnostico en dashboard | L | 8 | Done |
| [HIST-042](./HIST-042-historial-diagnosticos-feedback.md) | Historial de diagnosticos con feedback | S | 3 | Done |

## Fase 8: Polish y produccion (6 HUs - 48 SP) - COMPLETADA

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-043](./HIST-043-gestion-usuarios-roles.md) | Gestion de usuarios y roles | M | 8 | Done |
| [HIST-045](./HIST-045-actualizacion-remota-descarga.md) | Actualizacion remota de agents: notificacion y descarga | M | 8 | Done |
| [HIST-046](./HIST-046-actualizacion-remota-rollback.md) | Actualizacion remota de agents: restart y rollback | M | 8 | Done |
| [HIST-047](./HIST-047-tenant-onboarding-limites.md) | Tenant onboarding y limites | M | 8 | Done |
| [HIST-048](./HIST-048-settings-tenant-dashboard.md) | Pagina de Settings del tenant en dashboard | M | 8 | Done |
| [HIST-050](./HIST-050-health-checks-observabilidad.md) | Health checks y observabilidad del cloud | M | 8 | Done |

## Fase 8.5: Refinamiento MVP (1 HU - 21 SP) - BLOQUEANTE

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-071](./HIST-071-refinamiento-mvp-bugs-completitud.md) | Refinamiento MVP: bugs, completitud y estabilidad | XL | 21 | Done |

> **BLOQUEANTE**: Esta HU debe completarse antes de iniciar Fase 9. Corrige bugs criticos, conecta funcionalidades stubbed y completa flujos incompletos en todas las HUs de Fases 0-8.

---

## Fase 9: Self-Healing y Runbooks (5 HUs - 34 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-053](./HIST-053-runbooks-remediacion.md) | Runbooks: flujos de remediacion multi-paso | L | 8 | Propuesta |
| [HIST-054](./HIST-054-self-healing-alertas.md) | Self-healing: ejecucion automatica de runbooks ante alertas | L | 8 | Propuesta |
| [HIST-055](./HIST-055-correlacion-eventos-cross-agent.md) | Correlacion de eventos cross-agent | L | 8 | Propuesta |
| [HIST-056](./HIST-056-acciones-post-diagnostico.md) | Acciones post-diagnostico automatizadas | M | 5 | Propuesta |
| [HIST-057](./HIST-057-metricas-efectividad-operativa.md) | Metricas de efectividad operativa (MTTR, auto-resolucion) | M | 5 | Propuesta |

## Fase 10: Inventario, Compliance y CMDB (5 HUs - 34 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-058](./HIST-058-inventario-software-servicios.md) | Inventario automatico de software y servicios | L | 8 | Propuesta |
| [HIST-059](./HIST-059-deteccion-vulnerabilidades-cve.md) | Deteccion de vulnerabilidades (CVE matching) | L | 8 | Propuesta |
| [HIST-060](./HIST-060-mapa-dependencias-servicios.md) | Mapa de dependencias entre servicios | L | 8 | Propuesta |
| [HIST-061](./HIST-061-audit-log-compliance-report.md) | Audit log exportable y compliance report | M | 5 | Propuesta |
| [HIST-062](./HIST-062-gobernanza-ia-trazabilidad.md) | Gobernanza de IA: trazabilidad de decisiones autonomas | M | 5 | Propuesta |

## Fase 11: Integraciones y Notificaciones (4 HUs - 23 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-063](./HIST-063-notificaciones-email.md) | Notificaciones por email | M | 5 | Propuesta |
| [HIST-064](./HIST-064-webhooks-genericos.md) | Webhooks genericos para integraciones externas | M | 5 | Propuesta |
| [HIST-065](./HIST-065-integracion-slack-teams.md) | Integracion nativa con Slack/Teams | L | 8 | Propuesta |
| [HIST-066](./HIST-066-informes-periodicos-automatizados.md) | Informes periodicos automatizados | M | 5 | Propuesta |

## Fase 12: Escalabilidad y UX avanzada (4 HUs - 23 SP)

| ID | Historia | Tamano | SP | Estado |
|----|----------|--------|----|--------|
| [HIST-067](./HIST-067-grupos-agents-politicas.md) | Grupos de agents con politicas diferenciadas | M | 5 | Propuesta |
| [HIST-068](./HIST-068-busqueda-global-filtrado.md) | Busqueda global y filtrado avanzado | M | 5 | Propuesta |
| [HIST-069](./HIST-069-dashboard-movil-pwa.md) | Dashboard movil (responsive / PWA) | L | 8 | Propuesta |
| [HIST-070](./HIST-070-rate-limiting-anti-abuse.md) | Rate limiting y proteccion anti-abuse | M | 5 | Propuesta |

---

## Progreso

| Fase | HUs | SP | Completadas | SP Completados |
|------|-----|----|-------------|----------------|
| 0 - Fundacion | 4 | 12 | 4 | 12 |
| 1 - Agent Core | 6 | 26 | 6 | 26 |
| 2 - Cloud API | 6 | 28 | 6 | 28 |
| 3 - Ejecucion de prompts IA | 7 | 41 | 7 | 41 |
| 4 - Monitoreo y metricas IA | 3 | 24 | 3 | 24 |
| 5 - Dashboard MVP | 7 | 38 | 7 | 38 |
| 6 - Human-in-the-loop | 5 | 26 | 5 | 26 |
| 7 - Diagnostico IA | 4 | 24 | 4 | 24 |
| 8 - Polish y produccion | 6 | 48 | 6 | 48 |
| 9 - Self-Healing y Runbooks | 5 | 34 | 0 | 0 |
| 10 - Inventario, Compliance y CMDB | 5 | 34 | 0 | 0 |
| 11 - Integraciones y Notificaciones | 4 | 23 | 0 | 0 |
| 12 - Escalabilidad y UX avanzada | 4 | 23 | 0 | 0 |
| **Total MVP (Fases 0-8)** | **48** | **267** | **48** | **267** (100%) |
| **Total Global (Fases 0-12)** | **66** | **381** | **48** | **267** (70%) |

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

Fase 9: HIST-025,022,036 -> HIST-053 -> HIST-054
        HIST-025 -> HIST-055
        HIST-041,053 -> HIST-056
        HIST-054,025 -> HIST-057

Fase 10: HIST-023,017 -> HIST-058 -> HIST-059
         HIST-058 -> HIST-060
         HIST-038,050 -> HIST-061
         HIST-039,041 -> HIST-062

Fase 11: HIST-025,047 -> HIST-063
         HIST-012,015 -> HIST-064
         HIST-063,064 -> HIST-065
         HIST-063,057 -> HIST-066

Fase 12: HIST-047,035 -> HIST-067
         HIST-012,011 -> HIST-068
         HIST-027 -> HIST-069
         HIST-012,047 -> HIST-070
```
