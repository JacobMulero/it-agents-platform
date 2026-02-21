# HIST-062: Gobernanza de IA: trazabilidad de decisiones autonomas

> **Estado**: Propuesta
> **Fase**: 10 - Inventario, Compliance y CMDB
> **Depende de**: [HIST-039](./HIST-039-integracion-azure-openai.md), [HIST-040](./HIST-040-recoleccion-contexto-diagnostico.md), [HIST-061](./HIST-061-audit-log-compliance-report.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** admin del tenant **quiero** que cada decision tomada por la IA quede registrada con su razonamiento completo **para** demostrar compliance con el EU AI Act y poder auditar el comportamiento del sistema

---

## Descripcion Tecnica

### Contexto de Mercado
El EU AI Act (en pleno vigor 2025) clasifica los sistemas IA por niveles de riesgo. Un sistema que toma decisiones operativas sobre infraestructura critica es high-risk y requiere documentacion detallada, supervision humana y trazabilidad de decisiones. Las multas pueden llegar a 35M EUR o 7% del revenue global. ISO 42001 establece requisitos para la gestion de sistemas IA.

### Objetivo
Registro completo de cada invocacion de IA:
1. Prompt enviado completo
2. Respuesta recibida
3. Decision tomada basada en la respuesta
4. Contexto que llevo a la invocacion
5. Resultado de la accion (si se ejecuto)
6. Posibilidad de marcar decisiones como incorrectas (feedback)

---

## Fuera de Alcance

- Explicabilidad del modelo (XAI, attention visualization)
- Bias detection en las decisiones de IA
- Cumplimiento detallado por articulo del EU AI Act
- Auditoria por terceros certificados

---

## Acceptance Criteria

- [ ] Tabla `ai_decision_log`: id, tenant_id, agent_id, timestamp, decision_type (diagnostic/alert_analysis/self_healing/metric_collection), prompt_sent (text completo), response_received (text completo), context (JSONB: que disparo la invocacion, metricas relevantes), decision_made (que accion se decidio), action_result (resultado si se ejecuto la accion), model_used, confidence_level (si el modelo lo reporta), tokens_used, duration_ms
- [ ] Cada invocacion de IA del sistema registra automaticamente en esta tabla (diagnosticos HIST-040, analisis de alertas HIST-025, self-healing HIST-054, metricas IA HIST-023)
- [ ] API: GET /ai-decisions con filtros: decision_type, agent_id, date_range, con paginacion
- [ ] API: POST /ai-decisions/:id/feedback { correct: boolean, comment: string } -> el operador marca si la decision fue correcta o no
- [ ] Vista en dashboard: "Decision Log IA" con tabla filtrable, detalle expandible mostrando prompt y respuesta completos
- [ ] Estadisticas: % de decisiones marcadas como correctas vs incorrectas, por tipo de decision
- [ ] Export para auditores externos: GET /ai-decisions/export?format=json
- [ ] RLS: cada tenant solo ve sus propias decisiones IA
- [ ] Retencion minima 2 anos (requisito EU AI Act para sistemas high-risk)

---

## Notas Tecnicas

- **Integracion**: Cada punto del sistema que invoca IA (alert analysis service, diagnostic requester, self-healing orchestrator, metric collection) debe llamar al `AIDecisionLogger` antes y despues de la invocacion.
- **Volumen**: Depende de la actividad del tenant. Estimar ~50-500 decisiones IA/dia por tenant activo. Con retencion de 2 anos y 100 tenants = ~3-36M registros. Considerar particionamiento.
- **Prompt completo**: Almacenar el prompt tal cual se envio (no el template). Esto permite auditar exactamente que informacion se compartio con el modelo.
- **Feedback loop**: El campo `correct` alimenta metricas de calidad de IA. A futuro, este feedback podria usarse para mejorar los prompts (fuera de alcance de esta HU).

---

## Tareas

### Tarea 1: Crear tabla ai_decision_log y AIDecisionLogger service
### Tarea 2: Integrar AIDecisionLogger en todos los puntos de invocacion de IA
### Tarea 3: Implementar API, vista en dashboard y export
