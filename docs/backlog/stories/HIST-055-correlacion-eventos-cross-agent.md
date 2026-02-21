# HIST-055: Correlacion de eventos cross-agent

> **Estado**: Propuesta
> **Fase**: 9 - Self-Healing y Runbooks
> **Depende de**: [HIST-025](./HIST-025-sistema-alertas.md), [HIST-029](./HIST-029-websocket-realtime.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** que el sistema correlacione alertas y eventos de multiples agents **para** identificar incidentes que afectan a toda la infraestructura en vez de ver alertas individuales aisladas

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-025, cada alerta es individual por agent. Si un fallo de red afecta a 20 servers, el operador ve 20 alertas independientes. Esto genera alert fatigue y dificulta identificar la causa raiz comun.

### Contexto de Mercado
Las consultas sobre sistemas multi-agente aumentaron un 1,445% entre Q1 2024 y Q2 2025 (Gartner). La correlacion de eventos es una capacidad core de plataformas como PagerDuty, Datadog y ServiceNow AIOps.

### Objetivo
Motor de correlacion que agrupa alertas similares en "incidentes":
1. Deteccion automatica: misma metrica, mismo periodo temporal, N+ agents afectados
2. Vista de incidentes en el dashboard con timeline unificado
3. Diagnostico IA con contexto de todos los agents afectados
4. Deduplicacion de notificaciones

---

## Fuera de Alcance

- Correlacion basada en ML/AI (la correlacion es por reglas, no por aprendizaje)
- Incidentes manuales (creados por el operador sin alertas)
- Integracion con sistemas de ticketing externos (JIRA, ServiceNow)
- Topologia de red para correlacion (se usa solo similitud temporal y de metrica)

---

## Acceptance Criteria

- [ ] Motor de correlacion que se ejecuta tras cada ciclo de evaluacion de alertas (HIST-025)
- [ ] Regla de agrupacion: alertas de la misma metric_name, misma severity, disparadas en una ventana temporal configurable (default 5 min), afectando 2+ agents -> se agrupan en un incidente
- [ ] Tabla `incidents`: id, tenant_id, title (auto-generado), severity, status (active/resolved/acknowledged), alert_ids[], agent_ids[], correlation_reason, created_at, resolved_at
- [ ] Cuando se crea un incidente nuevo, alertas individuales se vinculan (campo `incident_id` en alerts)
- [ ] Si llegan nuevas alertas que matchean un incidente activo, se anaden al incidente existente
- [ ] Cuando todas las alertas de un incidente se resuelven, el incidente se auto-resuelve
- [ ] API: GET /incidents con filtros por status, severity, fecha
- [ ] API: GET /incidents/:id con detalle completo (alertas, agents afectados, timeline)
- [ ] API: POST /incidents/:id/acknowledge
- [ ] WebSocket: evento `incident.created`, `incident.updated`, `incident.resolved` para notificacion en tiempo real
- [ ] Deduplicacion de notificaciones: al crear incidente, se suprime la notificacion individual de las alertas agrupadas y se envia una unica notificacion de incidente con scope

---

## Notas Tecnicas

- **Ventana de correlacion**: Configurable por tenant. Default 5 minutos. Si dos alertas de la misma metrica se disparan con mas de 5 minutos de diferencia, son alertas independientes.
- **Titulo auto-generado**: "CPU alta en 15 agents" o "Servicio nginx caido en 3 agents". Formato: "{metrica} {condicion} en {N} agents".
- **Merging**: Si se crea un incidente con 5 agents y luego llega una alerta del agent 6 que matchea, se anade al incidente existente (no se crea uno nuevo).
- **RLS**: incidents hereda tenant_id de las alertas que lo componen.

---

## Tareas

### Tarea 1: Crear modelo de datos para incidentes
### Tarea 2: Implementar motor de correlacion
### Tarea 3: Implementar API REST y eventos WebSocket
