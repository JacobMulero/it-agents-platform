# HIST-058: Inventario automatico de software y servicios

> **Estado**: Propuesta
> **Fase**: 10 - Inventario, Compliance y CMDB
> **Depende de**: [HIST-023](./HIST-023-recoleccion-metricas-agent.md), [HIST-024](./HIST-024-ingesta-metricas-cloud.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador **quiero** que cada agent recopile automaticamente el inventario de software instalado, servicios activos y configuraciones clave **para** tener visibilidad completa de que hay desplegado en cada maquina

---

## Descripcion Tecnica

### Contexto de Mercado
CIO.com (2026) destaca que la gestion de activos IT requiere visibilidad unificada. FleetDM y InvGate ofrecen discovery automatico como feature core. El 73% de las brechas de seguridad explotan software desactualizado que el equipo de IT no sabia que existia (NIST).

### Objetivo
Sistema de inventario automatico basado en prompts IA:
1. El agent ejecuta periodicamente un prompt de inventario que recopila: paquetes instalados, servicios, puertos, usuarios, certificados SSL
2. Envio al cloud como snapshot con diff respecto al anterior
3. API para consultar inventario por agent y buscar cross-fleet
4. Alertas de inventario: software detectado, certificado proximo a expirar

---

## Fuera de Alcance

- Inventario de hardware detallado (BIOS, firmware, modelos de componentes)
- Inventario de licencias de software (compliance de licencias)
- Instalacion/desinstalacion remota de software
- Inventario de contenedores Docker/Kubernetes (fase posterior)
- Agentless discovery (escaneo de red sin agent)

---

## Acceptance Criteria

- [ ] Tarea programada de inventario en el agent (default cada 24h, configurable) que ejecuta prompt IA para recopilar: paquetes instalados (nombre, version, fuente), servicios systemd/Windows (nombre, estado, enabled/disabled), puertos TCP/UDP en escucha, usuarios del sistema con ultimo login, certificados SSL con fecha de expiracion
- [ ] El agent envia el inventario al cloud como `InventorySnapshot` via Service Bus
- [ ] El cloud almacena el snapshot y calcula diff con el anterior: paquetes nuevos, eliminados, actualizados; servicios cambiados; puertos nuevos/cerrados
- [ ] API: GET /agents/:id/inventory -> ultimo snapshot del agent
- [ ] API: GET /agents/:id/inventory/history -> historial de cambios (diffs)
- [ ] API: GET /inventory/search?package=nginx -> buscar un paquete/servicio en todos los agents del tenant
- [ ] Tab "Inventario" en la pagina de detalle del agent (dashboard)
- [ ] Alert rules especiales de inventario: "software X detectado en cualquier agent", "certificado expira en < N dias", "nuevo puerto abierto detectado"
- [ ] RLS en tablas de inventario
- [ ] Envio incremental: solo se envia el diff si no hay cambios significativos (reduce trafico)

---

## Notas Tecnicas

- **IA-first**: El prompt de inventario aprovecha que OpenCode puede ejecutar los comandos necesarios (`dpkg -l`, `rpm -qa`, `systemctl list-units`, `ss -tlnp`, etc.) y estructurar el output en JSON. Esto es mas flexible que parsers hardcodeados porque se adapta automaticamente a distintas distribuciones Linux y versiones de Windows.
- **Diff engine**: Comparar snapshots usando hash por item. Solo almacenar diff para historial (el snapshot completo se almacena una vez, los cambios son incrementales).
- **Tablas**: `inventory_snapshots` (id, agent_id, tenant_id, snapshot JSONB, hash, created_at), `inventory_changes` (id, snapshot_id, change_type enum, item_type, item_name, old_value, new_value, detected_at).
- **Volumen**: Un server tipico tiene ~500-2000 paquetes. El snapshot comprimido ocupa ~50-100KB. Con snapshots diarios y 100 agents = ~5-10MB/dia.

---

## Tareas

### Tarea 1: Implementar prompt de inventario en el agent y tipos compartidos
### Tarea 2: Implementar ingesta, almacenamiento y diff engine en el cloud
### Tarea 3: Implementar API REST y busqueda cross-fleet
### Tarea 4: Implementar alertas de inventario y tab en dashboard
