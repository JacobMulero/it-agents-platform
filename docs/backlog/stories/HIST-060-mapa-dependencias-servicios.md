# HIST-060: Mapa de dependencias entre servicios

> **Estado**: Propuesta
> **Fase**: 10 - Inventario, Compliance y CMDB
> **Depende de**: [HIST-058](./HIST-058-inventario-software-servicios.md), [HIST-040](./HIST-040-recoleccion-contexto-diagnostico.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** visualizar las dependencias entre servicios y agents **para** evaluar el impacto antes de hacer cambios y entender cascadas de fallos

---

## Descripcion Tecnica

### Contexto de Mercado
ServiceNow CMDB y Freshservice destacan el mapeo de dependencias como feature critica. TeamDynamix lo usa para impact analysis antes de cambios. Sin mapa de dependencias, un cambio en un server puede causar cascada de fallos imprevistos.

### Objetivo
Descubrimiento y visualizacion de dependencias:
1. Descubrimiento automatico via prompt IA: conexiones de red activas entre agents, configuraciones de servicios que referencian otros hosts
2. Mapa visual en dashboard (grafo de nodos y aristas)
3. Impact analysis: "Si este agent se cae, que servicios se ven afectados?"
4. Dependencias manuales ademas de las auto-descubiertas

---

## Fuera de Alcance

- Mapeo de dependencias de aplicacion (microservicios internos)
- Tracing distribuido (OpenTelemetry)
- Dependencias de red (routers, switches, firewalls)
- Dependencias cloud (Azure resources, VNets)

---

## Acceptance Criteria

- [ ] Prompt IA periodico en el agent (default semanal) que descubre: conexiones TCP establecidas a otros hosts conocidos, configuraciones de servicios que referencian otros hosts (nginx upstream, database connection strings, etc.)
- [ ] El cloud recibe las dependencias descubiertas y las almacena como grafo dirigido: source_agent -> target_agent, service_name, port, discovery_method (auto/manual)
- [ ] API: GET /dependencies -> grafo completo del tenant
- [ ] API: GET /agents/:id/dependencies -> dependencias directas de un agent (entrantes y salientes)
- [ ] API: GET /agents/:id/impact -> "Si este agent se cae, que agents/servicios se ven afectados?" (recorrido del grafo)
- [ ] API: POST /dependencies (manual) -> el operador puede definir dependencias que el descubrimiento automatico no detecta
- [ ] Vista en dashboard: grafo visual con nodos (agents) y aristas (dependencias), coloreado por estado del agent
- [ ] Actualizacion periodica del mapa (no es estatico), con diff para detectar cambios
- [ ] RLS: cada tenant solo ve su propio grafo

---

## Notas Tecnicas

- **Grafo en BD**: Almacenar como tabla de aristas `service_dependencies` (source_agent_id, target_agent_id, service_name, port, type enum auto/manual, last_seen). El recorrido BFS para impact analysis se hace en SQL con CTE recursivo o en el servicio.
- **Descubrimiento IA**: El prompt analiza `ss -tnp` para conexiones establecidas, ficheros de configuracion de servicios comunes (nginx.conf, pg_hba.conf, .env files) para encontrar hostnames/IPs de otros agents.
- **Visualizacion**: Usar libreria de grafos en React (d3-force, react-flow, o cytoscape.js). El backend envia nodos y aristas, el frontend renderiza con layout force-directed.

---

## Tareas

### Tarea 1: Implementar descubrimiento de dependencias en el agent
### Tarea 2: Implementar almacenamiento de grafo y API REST
### Tarea 3: Implementar impact analysis y vista de grafo en dashboard
