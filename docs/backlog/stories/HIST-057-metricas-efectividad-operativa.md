# HIST-057: Metricas de efectividad operativa (MTTR, auto-resolucion)

> **Estado**: Propuesta
> **Fase**: 9 - Self-Healing y Runbooks
> **Depende de**: [HIST-054](./HIST-054-self-healing-alertas.md), [HIST-025](./HIST-025-sistema-alertas.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin del tenant **quiero** ver metricas operativas (MTTR, porcentaje de alertas auto-resueltas, tendencias) **para** medir el ROI de la plataforma y justificar la inversion

---

## Descripcion Tecnica

### Contexto de Mercado
PwC 2026 indica que ya no hay paciencia para inversiones exploratorias en IA: cada euro invertido debe producir resultados medibles. Sin metricas de ROI, el CTO no puede defender el presupuesto.

### Objetivo
Dashboard de metricas operativas que muestre:
1. MTTR medio (total y por tipo de alerta)
2. % de alertas resueltas automaticamente (self-healing) vs. manualmente
3. Tendencias semanales/mensuales
4. Desglose por agent, por tipo de alerta, por runbook
5. Exportacion a CSV

---

## Fuera de Alcance

- Dashboard customizable con widgets drag-and-drop
- Proyecciones y forecasting
- Benchmarking contra otras organizaciones
- Integracion con BI tools externos (Power BI, Grafana)

---

## Acceptance Criteria

- [ ] API: GET /metrics/operational con parametros: period (7d/30d/90d), group_by (agent/alert_type/runbook)
- [ ] Metricas calculadas: MTTR medio (tiempo entre alert.fired_at y alert.resolved_at), MTTR p50/p90/p95, % alertas auto-resueltas por self-healing, % alertas resueltas por operador, % alertas que requirieron escalacion, numero total de alertas/incidentes/ejecuciones de runbooks
- [ ] Comparativa periodos: "MTTR esta semana vs semana anterior" con delta porcentual
- [ ] Desglose por agent: MTTR por agent, alertas por agent
- [ ] Desglose por runbook: ejecuciones, tasa de exito, tiempo medio de ejecucion
- [ ] API: GET /metrics/operational/export?format=csv -> descarga CSV con datos detallados
- [ ] Pagina en dashboard: "Operaciones" con graficos de lineas (tendencias MTTR), barras (alertas por tipo), KPI cards (MTTR actual, % auto-resolucion)
- [ ] Los calculos usan timestamps reales de las tablas alerts y runbook_executions (no estimaciones)
- [ ] RLS: cada tenant solo ve sus propias metricas

---

## Notas Tecnicas

- **Calculo de MTTR**: `AVG(resolved_at - fired_at)` sobre alertas resueltas en el periodo. Excluir alertas suppressed (flapping). Separar por metodo de resolucion: self-healing, manual, auto-resolve (condicion dejo de cumplirse sin intervencion).
- **Performance**: Con miles de alertas, los calculos deben usar agregaciones SQL (no traer todo a memoria). Considerar materialized views o tablas de agregacion diaria para periodos largos (90d).
- **Export CSV**: Generar server-side con streaming para datasets grandes. Incluir headers descriptivos.

---

## Tareas

### Tarea 1: Implementar servicio de calculo de metricas operativas
### Tarea 2: Implementar API REST y export CSV
### Tarea 3: Implementar pagina de metricas en dashboard
