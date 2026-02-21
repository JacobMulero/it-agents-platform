# HIST-056: Acciones post-diagnostico automatizadas

> **Estado**: Propuesta
> **Fase**: 9 - Self-Healing y Runbooks
> **Depende de**: [HIST-041](./HIST-041-flujo-diagnostico-dashboard.md), [HIST-017](./HIST-017-ejecucion-comandos-agent.md), [HIST-036](./HIST-036-flujo-aprobacion.md)
> **Tamano**: M
> **Story Points**: 5

## Historia de Usuario

**Como** operador **quiero** que tras un diagnostico IA, pueda aprobar una recomendacion y que se ejecute inmediatamente como prompt en el agent **para** no tener que copiar-pegar comandos manualmente y mantener trazabilidad completa

---

## Descripcion Tecnica

### Contexto Actual
Tras HIST-041, el dashboard muestra diagnosticos IA con recomendaciones. Sin embargo, las recomendaciones son informativas: el operador debe ir manualmente a la pagina de comandos, copiar el comando sugerido y ejecutarlo. Esto rompe el flujo y pierde la trazabilidad diagnostico -> accion -> resultado.

### Objetivo
Conectar el flujo de diagnostico con la ejecucion de acciones:
1. Cada recomendacion del diagnostico incluye un boton "Ejecutar" en el dashboard
2. Al pulsar, se envia el prompt/comando al agent respetando approval policies
3. El resultado se vincula al diagnostico original (trazabilidad)
4. Feedback automatico: tras ejecucion, re-evalua metricas para confirmar resolucion

---

## Fuera de Alcance

- Ejecucion automatica sin intervencion (eso es self-healing, HIST-054)
- Ejecucion batch de todas las recomendaciones de un diagnostico
- Recomendaciones cross-agent (ejecutar en un agent diferente al diagnosticado)

---

## Acceptance Criteria

- [ ] API: POST /diagnostics/:id/recommendations/:index/execute { agent_id } -> ejecuta el prompt de la recomendacion en el agent
- [ ] Si la approval policy del tenant requiere aprobacion para el tipo de accion, se crea approval request en vez de ejecutar directamente
- [ ] El comando ejecutado tiene metadata `{ diagnostic_id, recommendation_index }` para trazabilidad
- [ ] El resultado de la ejecucion se almacena en la tabla de diagnosticos como `recommendation_result` vinculado al diagnostico
- [ ] Tras ejecucion exitosa, el sistema espera 60 segundos y luego re-evalua las metricas del agent para comprobar si el problema se resolvio
- [ ] Campo `effectiveness` en la recomendacion: 'resolved' (metricas mejoraron), 'no_change' (sin efecto), 'worsened' (metricas empeoraron)
- [ ] El dashboard muestra el estado de cada recomendacion: pendiente, ejecutando, completada (con resultado), fallida
- [ ] WebSocket: evento `recommendation.executed` con resultado para actualizar el dashboard en tiempo real

---

## Notas Tecnicas

- **Re-evaluacion post-ejecucion**: Usar el mismo evaluador de alertas (HIST-025) para verificar si la metrica que disparo el diagnostico ha vuelto a rango normal. Esto requiere que el diagnostico tenga referencia a la alerta original (si fue disparado por una alerta).
- **Trazabilidad**: diagnostic_id -> recommendation -> command_id -> command_result. Esta cadena permite auditar completamente que se hizo y por que.
- **Seguridad**: El prompt de la recomendacion fue generado por la IA del agent (HIST-040). El operador aprueba explicitamente la ejecucion. El cloud no modifica el prompt.

---

## Tareas

### Tarea 1: Implementar API de ejecucion de recomendaciones
### Tarea 2: Implementar re-evaluacion y feedback automatico
