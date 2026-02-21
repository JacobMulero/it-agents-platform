# HIST-061: Audit log exportable y compliance report

> **Estado**: Propuesta
> **Fase**: 10 - Inventario, Compliance y CMDB
> **Depende de**: [HIST-038](./HIST-038-audit-trail-aprobaciones.md), [HIST-050](./HIST-050-health-checks-observabilidad.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin del tenant **quiero** exportar un log de auditoria completo y generar informes de compliance **para** cumplir con los requisitos de NIS2, DORA y auditorias internas

---

## Descripcion Tecnica

### Contexto de Mercado
DORA (en vigor enero 2025) exige clausulas de resiliencia operativa en contratos SaaS. NIS2 requiere gestion de riesgos cyber y reporting de incidentes. El MVP tiene audit trail de aprobaciones (HIST-038), pero falta un audit log centralizado y exportable que cubra todas las acciones del sistema.

### Objetivo
Audit log centralizado append-only con:
1. Todas las acciones de usuarios (login, comandos, aprobaciones, configuracion)
2. Todas las acciones autonomas del agent (diagnosticos, self-healing, tareas cron)
3. Cambios de configuracion del tenant
4. Exportacion CSV/JSON con filtros
5. Informe de compliance pre-formateado

---

## Fuera de Alcance

- Cumplimiento especifico de un framework (SOC 2, ISO 27001 mapping detallado)
- Firma digital de logs (tamper-proof con criptografia)
- Envio de logs a SIEM externo (Splunk, Sentinel)
- Retencion cold-storage en Azure Blob

---

## Acceptance Criteria

- [ ] Tabla `audit_log` append-only: id, tenant_id, timestamp, actor_type (user/agent/system), actor_id, action (enum), resource_type, resource_id, details (JSONB), ip_address, user_agent
- [ ] Eventos registrados: user_login, user_logout, command_sent, command_executed, approval_requested, approval_decided, alert_fired, alert_resolved, diagnostic_requested, self_healing_executed, config_changed, agent_registered, agent_deleted, runbook_executed, user_created, user_deleted, role_changed
- [ ] La tabla NO permite UPDATE ni DELETE (append-only, enforced via PostgreSQL trigger o revoke de permisos)
- [ ] API: GET /audit-log con filtros: actor, action, resource_type, date_range, con paginacion
- [ ] API: GET /audit-log/export?format=csv|json&from=&to= -> descarga del log completo filtrado
- [ ] API: GET /compliance/report?period=monthly -> informe pre-formateado con: resumen de incidentes, tiempos de respuesta, acciones IA con justificacion, cambios de configuracion
- [ ] Retencion minima configurable (default 365 dias, minimo 365 por requisito NIS2)
- [ ] Job de limpieza que elimina registros mas antiguos que la retencion configurada
- [ ] RLS: cada tenant solo ve su propio audit log
- [ ] Indices optimizados para consultas por fecha, actor y action (las consultas mas frecuentes)

---

## Notas Tecnicas

- **Append-only**: Implementar con REVOKE DELETE, UPDATE en el rol de la aplicacion sobre la tabla audit_log. Un trigger BEFORE UPDATE/DELETE puede lanzar excepcion como seguridad adicional.
- **Volumen**: Con 50 agents activos, estimar ~1000-5000 eventos/dia. Con retencion de 1 ano = ~1-2M registros. PostgreSQL maneja esto sin problema con indices adecuados. Considerar particionamiento por mes si crece.
- **Compliance report**: Formato Markdown o PDF que incluye secciones estandar: resumen ejecutivo, incidentes y respuesta, acciones de IA (con prompts y justificaciones), cambios de configuracion, accesos de usuario.
- **Integracion**: Cada servicio existente (command-service, approval-service, alert-service, etc.) debe emitir eventos al audit log. Implementar via un `AuditLogger` middleware/decorator que se inyecta en los servicios.

---

## Tareas

### Tarea 1: Crear tabla audit_log y AuditLogger service
### Tarea 2: Integrar AuditLogger en todos los servicios existentes
### Tarea 3: Implementar API de consulta, export y compliance report
