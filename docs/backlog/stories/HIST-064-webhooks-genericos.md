# HIST-064: Webhooks genericos para integraciones externas

> **Estado**: Propuesta
> **Fase**: 11 - Integraciones y Notificaciones
> **Depende de**: [HIST-025](./HIST-025-sistema-alertas.md), [HIST-012](./HIST-012-api-rest-autenticacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin del tenant **quiero** configurar webhooks que envien eventos de la plataforma a URLs externas **para** integrar IT Agents con cualquier herramienta (Slack, Teams, PagerDuty, JIRA, etc.)

---

## Descripcion Tecnica

### Contexto de Mercado
Los webhooks son el mecanismo de integracion mas universal en SaaS. Permiten conectar con Slack (incoming webhooks), Microsoft Teams (connectors), PagerDuty (events API v2), JIRA (automation triggers), y cualquier sistema con HTTP endpoint, sin necesidad de integraciones nativas especificas.

### Objetivo
Sistema de webhooks genericos:
1. CRUD de webhooks con URL, secret, eventos a enviar
2. Firma HMAC-SHA256 para validacion
3. Retry con backoff
4. Log de entregas

---

## Fuera de Alcance

- Transformacion de payload (mapping personalizado de campos)
- Webhooks de entrada (recibir eventos de sistemas externos)
- Rate limiting por webhook individual
- Webhook templates pre-configurados para servicios populares

---

## Acceptance Criteria

- [ ] API CRUD: POST/GET/PUT/DELETE /webhooks con campos: url, secret (para firma HMAC), events[] (array de tipos de evento a enviar), enabled, description, headers (custom headers opcionales)
- [ ] Eventos disponibles: alert.fired, alert.resolved, incident.created, incident.resolved, approval.requested, approval.decided, agent.online, agent.offline, command.completed, diagnostic.completed, self_healing.executed, runbook.completed
- [ ] Payload JSON estandar: { event_type, timestamp, tenant_id, data: { ...evento especifico } }
- [ ] Firma HMAC-SHA256 en header `X-Webhook-Signature` usando el secret del webhook. El receptor puede validar autenticidad
- [ ] Retry con exponential backoff: 3 intentos (1s, 4s, 16s) si el endpoint no responde 2xx en 10s
- [ ] Log de entregas: GET /webhooks/:id/deliveries con: timestamp, event_type, status_code, response_time_ms, success (boolean), request_payload, response_body (truncado)
- [ ] API: POST /webhooks/:id/test -> envia evento de prueba para validar configuracion
- [ ] Filtros opcionales por webhook: agent_id (solo eventos de un agent especifico), severity (solo alertas de severidad >= N)
- [ ] RLS: cada tenant solo gestiona sus propios webhooks
- [ ] Maximo 10 webhooks por tenant (configurable)

---

## Notas Tecnicas

- **WebhookDispatcher**: Servicio que escucha todos los eventos del sistema y para cada evento, consulta los webhooks del tenant que estan suscritos a ese tipo de evento. Envia en paralelo (no secuencial) para no bloquear.
- **HMAC**: `HMAC-SHA256(payload_json, webhook_secret)`. El header `X-Webhook-Signature` contiene el hash. El receptor recalcula con su copia del secret para validar.
- **Async**: Los webhooks se envian de forma asincrona (no bloquean la operacion que genero el evento). Usar una cola interna o Bull/BullMQ para gestion de retries.
- **Seguridad**: Solo HTTPS URLs permitidas. Validar que la URL no apunta a redes internas (SSRF prevention): bloquear 127.0.0.1, 10.x.x.x, 172.16-31.x.x, 192.168.x.x.

---

## Tareas

### Tarea 1: Implementar CRUD de webhooks y modelo de datos
### Tarea 2: Implementar WebhookDispatcher con firma HMAC y retry
### Tarea 3: Implementar log de entregas y endpoint de test
