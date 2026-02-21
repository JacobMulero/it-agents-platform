# HIST-054: Self-healing: ejecucion automatica de runbooks ante alertas

> **Estado**: Propuesta
> **Fase**: 9 - Self-Healing y Runbooks
> **Depende de**: [HIST-053](./HIST-053-runbooks-remediacion.md), [HIST-025](./HIST-025-sistema-alertas.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** que cuando se dispare una alerta, el sistema ejecute automaticamente el runbook vinculado **para** que los problemas comunes se resuelvan sin intervencion humana

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-053, el sistema puede definir y ejecutar runbooks multi-paso. Tras HIST-025, el sistema detecta problemas via alertas. Sin embargo, no hay conexion automatica entre ambos: cuando una alerta se dispara, el operador debe ir manualmente al dashboard y lanzar el runbook correspondiente. El gap detection-to-action es el problema #1 citado por Ennetix en su analisis AIOps 2026.

### Contexto de Mercado
Gartner predice que para 2026, mas del 60% de las grandes empresas habran adoptado capacidades de self-healing. PagerDuty, Resolve.io y ServiceNow ya ofrecen auto-remediation como feature core.

### Objetivo
Conectar el sistema de alertas (HIST-025) con los runbooks (HIST-053) para auto-remediacion:
1. Cada regla de alerta puede tener un runbook vinculado (opcional)
2. Politica de ejecucion configurable: `auto-execute`, `require-approval`, `notify-only`
3. Si el runbook resuelve el problema (metrica vuelve a rango normal), la alerta se cierra automaticamente
4. Si el runbook falla, escala al operador con contexto completo
5. Cooldown configurable para evitar loops de remediacion
6. Metricas de efectividad: % de alertas auto-resueltas

---

## Fuera de Alcance

- Self-healing predictivo (ejecutar runbook ANTES de que la alerta se dispare)
- Machine learning para seleccionar automaticamente el runbook correcto
- Self-healing cross-agent (un fallo en agent A dispara runbook en agent B)
- Rollback automatico si el runbook empeora la situacion

---

## Acceptance Criteria

- [ ] Campo `remediation_runbook_id` (FK nullable a runbooks) en tabla `alert_rules`
- [ ] Campo `remediation_policy` (enum: 'auto-execute', 'require-approval', 'notify-only') en tabla `alert_rules`, default 'notify-only'
- [ ] Cuando una alerta se dispara y la rule tiene runbook vinculado con policy 'auto-execute': el runbook se ejecuta automaticamente en el agent afectado
- [ ] Con policy 'require-approval': se crea una approval request con contexto de la alerta y el runbook propuesto. Al aprobar, se ejecuta
- [ ] Con policy 'notify-only': se incluye la sugerencia del runbook en la notificacion de alerta pero no se ejecuta
- [ ] Cooldown configurable por rule: `remediation_cooldown_minutes` (default 30). No se ejecuta el runbook si ya se ejecuto para esta rule+agent en los ultimos N minutos
- [ ] Si tras la ejecucion del runbook la metrica vuelve a rango normal (evaluada en el siguiente ciclo de alertas): la alerta se auto-resuelve con `resolved_by: 'self-healing'`
- [ ] Si el runbook falla: la alerta permanece activa con campo `remediation_status: 'failed'` y `remediation_error` con detalle del fallo
- [ ] La RunbookExecution creada por self-healing tiene `trigger: 'alert'` y `trigger_id` referenciando el alert_id
- [ ] API: PUT /alert-rules/:id acepta campos `remediation_runbook_id`, `remediation_policy`, `remediation_cooldown_minutes`
- [ ] Log de cada decision de self-healing: por que se ejecuto o no (cooldown, policy, agent offline, etc.)
- [ ] No se ejecuta self-healing si el agent esta offline (log + skip)

---

## Notas Tecnicas

- **SelfHealingOrchestrator**: Nuevo servicio que escucha el evento `alert.fired` (emitido por AlertEvaluationJob en HIST-025). Al recibir un evento, consulta la rule para ver si tiene runbook vinculado y evalua la policy y el cooldown antes de decidir.
- **Loop prevention**: El cooldown es critico para evitar que un runbook que no resuelve el problema se ejecute infinitamente. Ademas, si el runbook falla 3 veces consecutivas para la misma rule+agent, se desactiva automaticamente el self-healing para esa combinacion (requiere reactivacion manual).
- **Metricas**: Almacenar en tabla `self_healing_metrics`: rule_id, agent_id, executed_at, resolved (boolean), resolution_time_ms. Esto alimenta las metricas de HIST-057.

---

## Tareas

### Tarea 1: Extender modelo de alert_rules con campos de remediacion
### Tarea 2: Implementar SelfHealingOrchestrator
### Tarea 3: Implementar auto-resolucion y metricas de efectividad
