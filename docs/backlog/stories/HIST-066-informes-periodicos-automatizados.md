# HIST-066: Informes periodicos automatizados

> **Estado**: Propuesta
> **Fase**: 11 - Integraciones y Notificaciones
> **Depende de**: [HIST-063](./HIST-063-notificaciones-email.md), [HIST-057](./HIST-057-metricas-efectividad-operativa.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin del tenant **quiero** recibir un informe semanal/mensual por email con el estado de la infraestructura **para** mantener informados a los stakeholders sin esfuerzo manual

---

## Descripcion Tecnica

### Contexto de Mercado
Los CIOs necesitan reportes ejecutivos para justificar presupuestos y demostrar valor. PwC 2026 enfatiza que cada inversion en IA debe producir resultados medibles y comunicables.

### Objetivo
Informes periodicos automaticos:
1. Configurables: frecuencia, destinatarios, secciones incluidas
2. Multiples secciones: salud, alertas, MTTR, acciones IA, vulnerabilidades
3. Email HTML + adjunto PDF
4. Generacion on-demand desde dashboard

---

## Fuera de Alcance

- Informes interactivos (los informes son estaticos, PDF/email)
- Informes ad-hoc con query builder
- Scheduling avanzado (solo semanal/mensual)
- Distribucion por canal diferente a email

---

## Acceptance Criteria

- [ ] Configuracion de informe: POST /reports/schedule con: frequency ('weekly'|'monthly'), recipients[] (emails), sections[] (array de secciones a incluir), day_of_week (para weekly), day_of_month (para monthly)
- [ ] Secciones disponibles: health_summary (agents online/offline, uptime %), top_alerts (top 5 alertas mas frecuentes), mttr_trends (MTTR medio y tendencia), ai_actions (acciones IA realizadas y efectividad), inventory_changes (cambios en inventario de software), vulnerabilities (CVEs criticos abiertos), approval_summary (aprobaciones realizadas/rechazadas)
- [ ] Generacion automatica segun schedule configurado (cron job)
- [ ] Email HTML con graficos inline (charts generados server-side como imagenes PNG)
- [ ] Adjunto PDF con el mismo contenido para archivo
- [ ] API: POST /reports/generate -> generacion on-demand, retorna URL del PDF
- [ ] GET /reports/history -> historial de informes generados con link de descarga
- [ ] Cada informe generado se almacena 90 dias para consulta posterior
- [ ] RLS: cada tenant solo ve y configura sus propios informes

---

## Notas Tecnicas

- **Generacion de graficos**: Usar una libreria server-side para generar charts como imagenes (chart.js con node-canvas, o vega-lite). Los graficos se embeben en el email HTML como imagenes base64 y en el PDF como imagenes vectoriales.
- **PDF**: Usar puppeteer o pdfkit para generar el PDF a partir del HTML del informe.
- **Cron**: Un job que se ejecuta diariamente, revisa los schedules activos y genera informes para los que correspondan (lunes para weekly, dia 1 para monthly).
- **Volumen**: Un informe por tenant por semana/mes. Con 100 tenants = 100 PDFs/semana max. Generacion en background, no bloquea la API.

---

## Tareas

### Tarea 1: Implementar ReportGenerator con secciones modulares
### Tarea 2: Implementar generacion de graficos y PDF
### Tarea 3: Implementar scheduling, envio por email y API
