# HIST-069: Dashboard movil (responsive / PWA)

> **Estado**: Propuesta
> **Fase**: 12 - Escalabilidad y UX avanzada
> **Depende de**: [HIST-027](./HIST-027-setup-react-auth.md), [HIST-029](./HIST-029-websocket-realtime.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** operador de guardia **quiero** acceder al dashboard desde el movil para aprobar acciones y ver alertas **para** responder a incidentes sin estar frente al ordenador

---

## Descripcion Tecnica

### Contexto de Mercado
Los turnos de guardia (on-call) son una realidad en cualquier equipo de IT. PagerDuty, Datadog y OpsGenie ofrecen apps moviles. Sin acceso movil, el operador de guardia necesita abrir el portatil para aprobar una accion urgente, anadiendo minutos criticos al MTTR.

### Objetivo
Progressive Web App con:
1. Dashboard responsive para pantallas moviles
2. Push notifications nativas
3. Vista movil optimizada para acciones rapidas
4. Offline: ultimo estado conocido

---

## Fuera de Alcance

- App nativa iOS/Android (solo PWA)
- Todas las funcionalidades del desktop (solo las criticas para on-call)
- Graficos complejos de metricas en movil (solo KPIs y sparklines)
- Gestion de configuracion desde movil (solo lectura y acciones rapidas)

---

## Acceptance Criteria

- [ ] Dashboard responsive: todas las paginas se adaptan a pantallas < 768px con layout movil (cards en vez de tablas, menu hamburguesa, bottom navigation)
- [ ] PWA: manifest.json, service worker con cache strategy, instalable en home screen
- [ ] Push notifications nativas via Web Push API: alertas criticas, approval requests pendientes, agent offline
- [ ] Configuracion de push notifications por usuario (mismas preferencias que email, HIST-063)
- [ ] Vista movil prioriza: alertas activas (con swipe para acknowledge), approval requests pendientes (con botones Approve/Reject prominentes), estado de agents (lista con status badges)
- [ ] Acciones rapidas: aprobar/rechazar approval request, acknowledge alerta, ver detalle de agent
- [ ] Offline: el service worker cachea el ultimo estado conocido. Si no hay conexion, muestra datos en cache con indicador "Offline - datos de hace X minutos"
- [ ] Al recuperar conexion, sincroniza automaticamente y procesa acciones pendientes
- [ ] Performance: First Contentful Paint < 2s en 3G, Lighthouse PWA score > 90

---

## Notas Tecnicas

- **Service Worker**: Usar Workbox (Google) para gestion de cache. Strategy: network-first para API calls, cache-first para assets estaticos.
- **Web Push**: Requiere VAPID keys. El backend (cloud-api) envia push notifications usando la Web Push Protocol. El frontend registra la suscripcion y la envia al backend.
- **Offline**: Para acciones offline (ej: aprobar un request sin conexion), almacenar la accion en IndexedDB y sincronizar cuando vuelva la conexion (background sync).
- **Responsive**: Las paginas existentes ya tienen algo de responsive (mencionado en HIST-028, 030, 032). Esta HU lo lleva al siguiente nivel: navegacion movil completa, bottom tabs, touch-friendly interactions.

---

## Tareas

### Tarea 1: Implementar PWA (manifest, service worker, offline cache)
### Tarea 2: Adaptar todas las paginas a layout movil responsive
### Tarea 3: Implementar push notifications (Web Push API + backend)
### Tarea 4: Implementar acciones offline y background sync
