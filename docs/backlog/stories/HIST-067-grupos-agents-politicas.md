# HIST-067: Grupos de agents con politicas diferenciadas

> **Estado**: Propuesta
> **Fase**: 12 - Escalabilidad y UX avanzada
> **Depende de**: [HIST-028](./HIST-028-pagina-lista-agents.md), [HIST-035](./HIST-035-approval-policies-tenant.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin del tenant **quiero** organizar los agents en grupos logicos (produccion, staging, desarrollo) con politicas diferenciadas **para** aplicar reglas distintas segun el entorno

---

## Descripcion Tecnica

### Contexto
Estaba en Fase Futura como HIST-044 ("con pocos agents en MVP, no es necesario"). Al salir del MVP y tener clientes reales, la segmentacion por entornos es imprescindible. FleetDM, Datadog y Ansible AWX implementan grupos/labels como primitiva basica. Un operador no deberia poder ejecutar comandos destructivos en produccion con la misma facilidad que en staging.

### Objetivo
Sistema de grupos con tags y politicas:
1. CRUD de grupos con nombre, descripcion, etiquetas
2. Un agent puede pertenecer a multiples grupos (tags, no jerarquia exclusiva)
3. Politicas por grupo: approval policy override, umbrales de alerta diferenciados
4. Filtrado por grupo en todas las vistas del dashboard

---

## Fuera de Alcance

- Jerarquia de grupos (grupos dentro de grupos)
- Grupos automaticos por reglas (auto-assign basado en hostname pattern)
- Herencia de politicas entre grupos
- Permisos por grupo (operador X solo puede ver grupo Y)

---

## Acceptance Criteria

- [ ] API CRUD: POST/GET/PUT/DELETE /groups con: name, description, tags[], approval_policy_override (opcional), alert_threshold_overrides (opcional JSONB)
- [ ] API: POST /groups/:id/agents { agent_ids[] } -> asignar agents a grupo
- [ ] API: DELETE /groups/:id/agents/:agent_id -> desasignar agent de grupo
- [ ] Un agent puede pertenecer a 0..N grupos simultaneamente
- [ ] Si un grupo tiene approval_policy_override, esta politica aplica para acciones en agents de ese grupo (tiene precedencia sobre la politica del tenant)
- [ ] Si un grupo tiene alert_threshold_overrides, los umbrales de alerta se ajustan para agents de ese grupo
- [ ] API: POST /groups/:id/commands -> enviar comando a todos los agents del grupo (bulk)
- [ ] Filtrado por grupo en: GET /agents?group=produccion, GET /alerts?group=produccion, GET /metrics?group=produccion
- [ ] Dashboard: selector de grupo en la barra de navegacion que filtra todas las vistas
- [ ] Dashboard: en la lista de agents, mostrar los grupos de cada agent como tags/badges
- [ ] RLS: grupos pertenecen a un tenant

---

## Notas Tecnicas

- **Modelo relacional**: Tabla `groups` (id, tenant_id, name, description, approval_policy_override, alert_threshold_overrides JSONB, created_at). Tabla many-to-many `agent_groups` (agent_id, group_id). Indices en ambas.
- **Precedencia de politicas**: Si un agent pertenece a multiples grupos con politicas diferentes, se aplica la mas restrictiva (ej: si un grupo dice 'always-ask' y otro 'critical-only', aplica 'always-ask').
- **Bulk commands**: Reutilizar el sistema de cola de comandos existente (HIST-016). Crear un comando por agent del grupo.

---

## Tareas

### Tarea 1: Crear modelo de datos y API CRUD de grupos
### Tarea 2: Implementar asignacion de agents y precedencia de politicas
### Tarea 3: Implementar filtrado por grupo en dashboard y API
