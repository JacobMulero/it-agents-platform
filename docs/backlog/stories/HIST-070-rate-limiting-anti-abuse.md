# HIST-070: Rate limiting y proteccion anti-abuse

> **Estado**: Propuesta
> **Fase**: 12 - Escalabilidad y UX avanzada
> **Depende de**: [HIST-012](./HIST-012-api-rest-autenticacion.md), [HIST-047](./HIST-047-tenant-onboarding-limites.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin de la plataforma **quiero** que el sistema tenga rate limiting granular por tenant y por agent **para** que un tenant no pueda afectar el rendimiento de otros (noisy neighbor)

---

## Descripcion Tecnica

### Contexto Actual
HIST-012 implementa rate limiting basico (100 req/min por IP). Sin embargo, en un entorno multi-tenant SaaS, el rate limiting debe ser por tenant para evitar el problema del "noisy neighbor". Un agent mal configurado que envie metricas cada segundo o un script que bombardee la API puede degradar el servicio para todos los tenants.

### Objetivo
Rate limiting granular:
1. Por tenant: requests/minuto para API REST
2. Por agent: heartbeats, metricas, resultados
3. Respuesta 429 con Retry-After
4. Dashboard de consumo

---

## Fuera de Alcance

- Rate limiting adaptativo (ajuste automatico segun carga)
- Pricing tiers basados en rate limits
- DDoS protection (eso es infraestructura Azure)
- Rate limiting por endpoint individual

---

## Acceptance Criteria

- [ ] Rate limiting por tenant configurable: max_api_requests_per_minute (default 1000), max_service_bus_messages_per_minute (default 5000)
- [ ] Rate limiting por agent: max_heartbeats_per_minute (default 3, 1 cada 30s con margen), max_metric_batches_per_minute (default 10), max_command_results_per_minute (default 20)
- [ ] Respuesta HTTP 429 con header `Retry-After` (en segundos) cuando se excede el limite
- [ ] Para Service Bus: mensajes que excedan el rate limit se descartan con log WARNING (no se puede responder 429 en Service Bus)
- [ ] Limites configurables por tenant via tabla `tenant_limits` (extender HIST-047)
- [ ] API admin: GET /tenants/:id/usage -> consumo actual (requests en la ultima hora, mensajes Service Bus, storage usado)
- [ ] Dashboard admin: vista de consumo por tenant con graficos de uso vs limite
- [ ] Alerta interna cuando un tenant alcanza el 80% de su limite (notificacion al admin de la plataforma)
- [ ] Los limites por defecto son razonables para el tier del tenant (configurable en tenant onboarding)
- [ ] Implementacion con sliding window (no fixed window) para evitar bursts en los bordes de ventana
- [ ] Metricas de rate limiting integradas en observabilidad (HIST-050): rate_limit_hits, rate_limit_tenant_id

---

## Notas Tecnicas

- **Sliding window**: Implementar con Redis (si disponible) o con PostgreSQL + cache in-memory. Redis es ideal por su atomicidad con MULTI/EXEC y expiry nativo. Si no hay Redis, usar una tabla `rate_limit_counters` con cleanup periodico.
- **Granularidad**: El rate limit por tenant se aplica en el middleware de la API REST (antes de llegar al handler). El rate limit por agent se aplica en los listeners de Service Bus.
- **Noisy neighbor**: El rate limit por tenant es critico. Sin el, un tenant con 100 agents puede generar 100x mas carga que uno con 1 agent. Los limites deben escalar con el tier del tenant.
- **Monitoring**: Cada hit de rate limit se registra como metrica en Prometheus/OpenTelemetry para alerting del equipo de platform.

---

## Tareas

### Tarea 1: Implementar rate limiter con sliding window
### Tarea 2: Integrar rate limiting en API REST middleware y Service Bus listeners
### Tarea 3: Implementar API de consumo y dashboard admin
