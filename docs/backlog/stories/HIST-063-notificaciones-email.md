# HIST-063: Notificaciones por email

> **Estado**: Propuesta
> **Fase**: 11 - Integraciones y Notificaciones
> **Depende de**: [HIST-025](./HIST-025-sistema-alertas.md), [HIST-036](./HIST-036-flujo-aprobacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** recibir notificaciones por email cuando se disparen alertas criticas o haya approval requests pendientes **para** no necesitar estar mirando el dashboard constantemente

---

## Descripcion Tecnica

### Contexto de Mercado
Todas las plataformas comparables (Datadog, PagerDuty, FleetDM) ofrecen notificaciones multi-canal. El 82% de los IT managers consideran las notificaciones por email como imprescindibles (Gartner ITSM 2025). Actualmente la unica via de notificacion es WebSocket, que requiere tener el dashboard abierto.

### Objetivo
Sistema de notificaciones por email:
1. Configuracion por usuario de que eventos notificar
2. Templates HTML con branding
3. Throttling anti-spam
4. Opcion de digest diario

---

## Fuera de Alcance

- Push notifications nativas (eso es HIST-069 PWA)
- SMS/llamadas telefonicas
- Integracion con PagerDuty/OpsGenie (se puede hacer via webhooks HIST-064)
- Notificaciones in-app (ya existen via WebSocket)

---

## Acceptance Criteria

- [ ] Configuracion por usuario: GET/PUT /users/me/notification-preferences con campos: alert_critical (boolean), alert_warning (boolean), approval_pending (boolean), agent_offline (boolean), diagnostic_completed (boolean), self_healing_executed (boolean), digest_enabled (boolean), digest_frequency ('daily'|'weekly')
- [ ] Templates de email HTML responsive con: logo del tenant (si configurado), titulo del evento, detalle, link directo al dashboard para la accion correspondiente, footer con unsubscribe
- [ ] Throttling por usuario: maximo N emails por hora (configurable por tenant, default 20). Si se supera, las notificaciones se acumulan en un digest que se envia al final de la hora
- [ ] Digest configurable: resumen diario/semanal con: alertas activas, approval requests pendientes, agents offline, resumen de acciones IA
- [ ] Integracion via Azure Communication Services o SMTP configurable por tenant (host, port, user, password, from_address)
- [ ] API: POST /notifications/test -> envia email de prueba al usuario actual
- [ ] Retry con backoff exponencial si el envio falla (3 intentos)
- [ ] Log de notificaciones enviadas: GET /notifications/log con status (sent/failed/throttled)
- [ ] Unsubscribe link funcional en cada email (desactiva la preferencia correspondiente)

---

## Notas Tecnicas

- **NotificationService**: Servicio central que escucha eventos del sistema (alert.fired, approval.created, agent.offline, etc.) y para cada evento, consulta las preferencias de los usuarios del tenant y envia emails a quienes lo tengan habilitado.
- **Templates**: Usar un motor de templates (Handlebars o similar) para generar HTML. Templates pre-definidos por tipo de evento, customizables por tenant.
- **SMTP**: El default para MVP puede ser Azure Communication Services (ya en el stack Azure). Configuracion SMTP custom permite a tenants usar su propio servidor de correo.
- **Volumen**: Con 20 usuarios por tenant y throttling de 20/hora, maximo 400 emails/hora por tenant.

---

## Tareas

### Tarea 1: Implementar NotificationService y preferencias de usuario
### Tarea 2: Implementar templates de email y envio via SMTP/Azure
### Tarea 3: Implementar throttling, digest y log de notificaciones
