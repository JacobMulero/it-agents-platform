# HIST-068: Busqueda global y filtrado avanzado

> **Estado**: Propuesta
> **Fase**: 12 - Escalabilidad y UX avanzada
> **Depende de**: [HIST-032](./HIST-032-pagina-home-overview.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** buscar en toda la plataforma desde una barra de busqueda unica **para** encontrar lo que necesito sin navegar por multiples paginas

---

## Descripcion Tecnica

### Contexto de Mercado
Con 50+ agents, cientos de alertas diarias y miles de ejecuciones de comandos, encontrar informacion especifica es cada vez mas dificil. ServiceNow y Freshservice ofrecen busqueda unificada como feature core. Sin esto, los operadores pierden minutos valiosos durante incidentes.

### Objetivo
Busqueda global unificada:
1. Barra de busqueda en la barra de navegacion
2. Busqueda por: nombre de agent, hostname, IP, contenido de comandos, texto de alertas, nombre de runbook
3. Resultados agrupados por tipo
4. Filtros avanzados

---

## Fuera de Alcance

- Busqueda semantica con IA (busqueda por significado, no por texto)
- Busqueda en el contenido de metricas (solo metadata)
- Busqueda en logs del agent
- Indexacion full-text con Elasticsearch (usar PostgreSQL full-text search)

---

## Acceptance Criteria

- [ ] Barra de busqueda global en la barra de navegacion del dashboard, accesible con Cmd/Ctrl+K
- [ ] API: GET /search?q=texto&types=agents,alerts,commands,runbooks -> resultados agrupados por tipo
- [ ] Busqueda en: agents (name, hostname, ip), alerts (message, metric_name), commands (prompt, output), runbooks (name, description), diagnostics (summary)
- [ ] Resultados agrupados por tipo con contador: "Agents (3), Alertas (12), Comandos (5)"
- [ ] Filtros avanzados opcionales: date_range, status, severity, agent_id, group_id
- [ ] Resultados en < 500ms para datasets tipicos (100 agents, 10K alertas, 50K comandos)
- [ ] PostgreSQL full-text search con indices GIN en las columnas buscables
- [ ] Highlight de terminos de busqueda en los resultados
- [ ] Maximo 10 resultados por tipo (con link "ver todos" que lleva a la pagina especifica con el filtro aplicado)
- [ ] RLS: solo busca dentro del tenant del usuario
- [ ] Busqueda vacia (sin query) muestra items recientes (ultimas alertas, ultimos comandos)

---

## Notas Tecnicas

- **PostgreSQL full-text search**: Usar `tsvector` y `tsquery` con indices GIN. Crear columnas `search_vector tsvector` en las tablas buscables, actualizadas via trigger. La query combina resultados de multiples tablas con UNION ALL y ranking por ts_rank.
- **Performance**: Los indices GIN hacen que la busqueda full-text sea eficiente incluso con millones de registros. Limitar resultados por tipo (10 por tipo) y usar LIMIT en cada subquery.
- **UI**: Usar un componente tipo "command palette" (como VS Code Cmd+P). Al escribir, se muestra un dropdown con resultados agrupados. Al seleccionar, navega a la pagina correspondiente.

---

## Tareas

### Tarea 1: Implementar indices full-text y API de busqueda
### Tarea 2: Implementar componente de busqueda global en dashboard
