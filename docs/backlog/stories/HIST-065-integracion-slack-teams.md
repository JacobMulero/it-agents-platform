# HIST-065: Integracion nativa con Slack/Teams

> **Estado**: Propuesta
> **Fase**: 11 - Integraciones y Notificaciones
> **Depende de**: [HIST-064](./HIST-064-webhooks-genericos.md), [HIST-036](./HIST-036-flujo-aprobacion.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** recibir alertas y approval requests directamente en Slack o Microsoft Teams, y poder aprobar/rechazar desde ahi **para** no necesitar cambiar de herramienta y reducir el tiempo de respuesta

---

## Descripcion Tecnica

### Contexto de Mercado
Microsoft Teams tiene 320M+ usuarios activos mensuales. Slack tiene 35M+. La mayoria de equipos de IT ya viven en estas herramientas. Aprobar una accion con un click desde Teams sin abrir el dashboard reduce el tiempo de respuesta de minutos a segundos.

### Objetivo
Integraciones bidireccionales con Slack y Teams:
1. Notificaciones salientes (alertas, approvals, diagnosticos)
2. Acciones entrantes (aprobar/rechazar desde el chat)
3. Slash commands para consultas rapidas

---

## Fuera de Alcance

- Integracion con Discord, Telegram u otros chats
- Chatbot conversacional con IA (solo acciones estructuradas)
- Creacion de canales automatica
- Threaded conversations (las notificaciones son mensajes simples, no threads)

---

## Acceptance Criteria

### Slack
- [ ] App de Slack con: incoming webhooks para notificaciones, slash commands (/agents status, /agents approve <id>), interactive messages con botones (Approve/Reject)
- [ ] Configuracion en Settings del tenant: Slack webhook URL, canal por defecto, Slack App token
- [ ] Mensajes con bloques rich: resumen del evento, severidad coloreada, link al dashboard, botones de accion

### Microsoft Teams
- [ ] Bot de Teams con: Adaptive Cards para notificaciones con botones, commands (/agents status)
- [ ] Configuracion en Settings del tenant: Teams webhook URL, canal por defecto
- [ ] Adaptive Cards con: titulo, detalle, severidad, botones Approve/Reject

### Comun
- [ ] Configuracion en Settings del tenant: elegir canal (Slack, Teams, ambos, ninguno), canal por defecto para cada tipo de evento
- [ ] Bidireccional: al pulsar Approve/Reject en Slack/Teams, se procesa la accion via la API de approvals (HIST-036) y se confirma en el chat
- [ ] Mensajes incluyen: resumen del evento, link al dashboard, botones de accion donde aplique
- [ ] Notificaciones de: alertas criticas, approval requests, agent offline, incidentes (HIST-055)
- [ ] API: POST /integrations/slack/test y POST /integrations/teams/test para verificar configuracion

---

## Notas Tecnicas

- **Slack App**: Crear una Slack App con Bot Token y configurar Event Subscriptions para interactive components. Los botones de Approve/Reject envian un callback a la cloud API que procesa la accion.
- **Teams Bot**: Usar Bot Framework SDK o Adaptive Cards con Action.Submit que envia POST a la cloud API. Requiere registrar un bot en Azure Bot Service.
- **Seguridad**: Validar firma de Slack (X-Slack-Signature) y de Teams en cada callback para evitar spoofing.
- **Arquitectura**: Un `ChatIntegrationService` abstracto con implementaciones `SlackIntegration` y `TeamsIntegration`. Cada implementacion traduce los eventos del sistema al formato del chat correspondiente.

---

## Tareas

### Tarea 1: Implementar ChatIntegrationService y modelo de configuracion
### Tarea 2: Implementar integracion Slack (notificaciones + interactive messages)
### Tarea 3: Implementar integracion Teams (notificaciones + Adaptive Cards)
### Tarea 4: Implementar acciones bidireccionales (approve/reject desde chat)
