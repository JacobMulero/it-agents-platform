# IT Agents Platform - Product Backlog

> Backlog derivado del [diseño funcional](../plans/2026-02-13-functional-design.md).
> Cada historia es implementable en 1-3 dias. Ordenadas por dependencia dentro de cada fase.

---

## Fase 0: Fundacion (monorepo, shared types, CI basico)

### HIST-002: Definir tipos compartidos en shared package
- **Como** desarrollador **quiero** tipos TypeScript compartidos **para** tener contratos tipados entre agent y cloud-api
- **Acceptance Criteria:**
  - [ ] Tipos para: AgentStatus, HeartbeatPayload, CommandPayload, MetricPayload, ApprovalRequest
  - [ ] Enums para estados del agent: online, offline, busy, error, maintenance, pending
  - [ ] Tipos exportados y consumibles desde agent y cloud-api
  - [ ] Tests de compilacion que validen que los tipos son consistentes
- **Edge cases:** Versionado de tipos cuando agent y cloud-api se despliegan en momentos distintos
- **Riesgo tecnico:** Breaking changes en tipos compartidos rompen agent y cloud-api simultaneamente
- **Tamano:** S
- **Depende de:** HIST-001

### HIST-003: Configurar CI basico con GitHub Actions
- **Como** desarrollador **quiero** CI que ejecute lint, typecheck y tests en cada PR **para** mantener la calidad del codigo
- **Acceptance Criteria:**
  - [ ] Pipeline ejecuta: install, lint, typecheck, test para los 4 packages
  - [ ] Pipeline falla si alguno de los pasos falla
  - [ ] Cache de node_modules y pnpm store entre ejecuciones
  - [ ] Tiempo de ejecucion < 3 minutos para pipeline vacio
- **Edge cases:** Cache invalidation cuando cambian lockfiles
- **Tamano:** S
- **Depende de:** HIST-001

### HIST-004: Configurar variables de entorno y secretos
- **Como** desarrollador **quiero** un sistema de configuracion por entorno **para** manejar secretos y settings sin hardcodear valores
- **Acceptance Criteria:**
  - [ ] Fichero `.env.example` con todas las variables necesarias documentadas
  - [ ] Validacion de variables de entorno al arrancar cada servicio (fail-fast si faltan)
  - [ ] Tipos TypeScript para la configuracion de cada package
  - [ ] `.env` en .gitignore
- **Edge cases:** Variables con valores vacios vs no definidas; caracteres especiales en valores
- **Tamano:** S
- **Depende de:** HIST-001

---

## Fase 1: Agent Core (registro, heartbeat, comunicacion)

### HIST-005: Conexion del agent a Azure Service Bus
- **Como** agent **quiero** conectarme a Azure Service Bus **para** comunicarme con el cloud de forma bidireccional
- **Acceptance Criteria:**
  - [ ] Agent se conecta a Service Bus usando connection string de config
  - [ ] Agent puede enviar mensajes a un topic
  - [ ] Agent puede recibir mensajes de una subscription
  - [ ] Reconexion automatica con exponential backoff (1s, 2s, 4s... max 60s)
  - [ ] Logs de conexion/desconexion/reconexion
- **Edge cases:** Service Bus no disponible al arrancar; credenciales expiradas; network partition intermitente
- **Riesgo tecnico:** La libreria @azure/service-bus puede tener memory leaks en reconexiones rapidas (reportado en AWX con conexiones similares)
- **Tamano:** M
- **Depende de:** HIST-002, HIST-004

### HIST-006: Generacion de device fingerprint
- **Como** agent **quiero** generar un fingerprint unico del dispositivo **para** identificarme de forma persistente ante el cloud
- **Acceptance Criteria:**
  - [ ] Fingerprint generado a partir de: hardware ID, hostname, OS info
  - [ ] Fingerprint es determinista (misma maquina = mismo fingerprint)
  - [ ] Fingerprint se almacena localmente para reutilizacion
  - [ ] Funciona en Linux, macOS y Windows
- **Edge cases:** VM clonadas con mismo hardware ID; cambio de hostname; contenedores Docker con hardware IDs identicos; maquinas sin ID de hardware accesible
- **Riesgo tecnico:** En SaltStack, fingerprints duplicados causan conflictos de registro silenciosos
- **Tamano:** S
- **Depende de:** HIST-001

### HIST-007: Registro del agent en el cloud
- **Como** agent **quiero** registrarme en el cloud la primera vez que arranco **para** obtener un ID, API key y configuracion inicial
- **Acceptance Criteria:**
  - [ ] Agent envia registration request con: fingerprint, OS metadata, version, hostname, registration_token
  - [ ] Cloud valida el request y crea registro en BD
  - [ ] Cloud responde con: agent_id (UUID), api_key, tenant_id, config inicial
  - [ ] Agent almacena credenciales localmente de forma cifrada
  - [ ] En arranques posteriores, agent se autentica con api_key + fingerprint sin re-registrar
  - [ ] Si fingerprint ya existe, cloud rechaza registro duplicado con error claro
- **Edge cases:** Registro concurrente desde misma maquina; fingerprint colision entre maquinas diferentes; cloud no disponible durante primer arranque; credenciales locales corruptas
- **Riesgo tecnico:** Race condition si agent arranca dos veces rapido (SaltStack tenia este bug)
- **Tamano:** M
- **Depende de:** HIST-005, HIST-006

### HIST-008: Heartbeat del agent
- **Como** agent **quiero** enviar heartbeats periodicos al cloud **para** que el cloud sepa que estoy activo
- **Acceptance Criteria:**
  - [ ] Agent envia heartbeat cada 30 segundos via Service Bus
  - [ ] Heartbeat incluye: agent_id, timestamp, metricas basicas (CPU, memoria, uptime)
  - [ ] Cloud actualiza TTL del agent (60s) al recibir heartbeat
  - [ ] Si TTL expira sin heartbeat, cloud marca agent como offline
  - [ ] Transiciones de estado se persisten en BD con timestamp
- **Edge cases:** Clock skew entre agent y cloud; heartbeat llega justo despues de TTL expiration; Service Bus delay causa falsos offline
- **Riesgo tecnico:** FleetDM anade buffer de 60s extra para evitar flapping online/offline innecesario
- **Tamano:** M
- **Depende de:** HIST-007

### HIST-009: Reconexion del agent tras desconexion
- **Como** agent **quiero** reconectarme automaticamente cuando pierdo conexion **para** retomar operaciones sin intervencion manual
- **Acceptance Criteria:**
  - [ ] Reconexion con exponential backoff + jitter aleatorio: 1s, 2s, 4s, 8s, 16s, 32s, cap 60s + random(0-5s)
  - [ ] Al reconectar: re-autenticacion con api_key
  - [ ] Al reconectar: envio de full status report
  - [ ] Al reconectar: solicitar comandos pendientes de la cola
  - [ ] Al reconectar: reanudar tareas cron pausadas
  - [ ] Cloud replay de comandos no-acknowledged
- **Edge cases:** Reconexion durante una desconexion de Service Bus a nivel regional; agent tiene comandos locales en conflicto con cola del cloud; thundering herd: 1000 agents reconectando simultaneamente tras outage regional (mitigar con jitter)
- **Tamano:** M
- **Depende de:** HIST-008

### HIST-010: Almacenamiento local seguro de credenciales del agent
- **Como** agent **quiero** almacenar mis credenciales de forma cifrada localmente **para** que no sean accesibles en texto plano
- **Acceptance Criteria:**
  - [ ] API key y agent_id cifrados en disco con clave derivada del sistema
  - [ ] Fichero de credenciales con permisos restrictivos (600)
  - [ ] Si fichero corrupto, agent intenta re-registrarse
  - [ ] No se loguean credenciales en ningun nivel de log
- **Edge cases:** Disco lleno al escribir credenciales; cambio de permisos por otro proceso; migracion de credenciales entre versiones
- **Riesgo tecnico:** AWX ha tenido CVEs por loguear credenciales en texto plano
- **Tamano:** S
- **Depende de:** HIST-007

---

## Fase 2: Cloud API (API, Service Bus, PostgreSQL)

### HIST-011: Esquema de base de datos PostgreSQL inicial
- **Como** desarrollador **quiero** el esquema inicial de BD **para** persistir agents, tenants y configuracion
- **Acceptance Criteria:**
  - [ ] Tablas: tenants, agents, users, agent_configurations
  - [ ] Columna tenant_id en todas las tablas relevantes
  - [ ] Row-Level Security (RLS) habilitado con FORCE ROW LEVEL SECURITY en todas las tablas
  - [ ] Rol de aplicacion sin BYPASSRLS (nunca usar superuser para queries)
  - [ ] Migraciones gestionadas con herramienta de migracion (ej: Drizzle, Prisma, Knex)
  - [ ] Indices en: agents(tenant_id), agents(status), agents(fingerprint)
  - [ ] Tests que validen que RLS filtra correctamente por tenant (testeando con rol de app, no superuser)
  - [ ] Vistas creadas con security_invoker = true (Postgres 15+)
- **Edge cases:** Migraciones concurrentes en despliegue multi-instancia; RLS bypass en queries raw; SECURITY DEFINER views que bypasan RLS; table owner bypasa RLS sin FORCE; materialized views no protegidas por RLS
- **Riesgo tecnico:** RLS mal configurado expone datos entre tenants. Footguns comunes: superuser bypasa RLS, views SECURITY DEFINER bypasan RLS, USING vs WITH CHECK confusion permite INSERT de datos de otro tenant. En Azure PostgreSQL Flexible Server, habilitar PgBouncer con pool_mode=transaction y monitorizar connection limits
- **Tamano:** M
- **Depende de:** HIST-002, HIST-004

### HIST-012: API REST basica con autenticacion
- **Como** dashboard **quiero** una API REST autenticada **para** consultar y gestionar agents
- **Acceptance Criteria:**
  - [ ] Servidor Express/Fastify con TypeScript
  - [ ] Endpoints: GET /agents, GET /agents/:id, GET /health
  - [ ] Autenticacion via Azure Entra ID (JWT validation)
  - [ ] Middleware de tenant isolation: toda query filtrada por tenant del usuario autenticado
  - [ ] Rate limiting basico
  - [ ] Respuestas con formato estandar (JSON API o similar)
- **Edge cases:** Token expirado mid-request; usuario sin tenant asignado; request sin header Authorization
- **Tamano:** M
- **Depende de:** HIST-011

### HIST-013: Cloud: procesamiento de registro de agents
- **Como** cloud **quiero** procesar las solicitudes de registro de agents **para** darles de alta en el sistema
- **Acceptance Criteria:**
  - [ ] Cloud escucha mensajes de registro en topic de Service Bus
  - [ ] Agent envia un registration_token (generado por admin desde dashboard) para vincularse a un tenant
  - [ ] Valida registration_token: pertenece a un tenant valido y no ha expirado
  - [ ] Valida fingerprint: rechaza duplicados dentro del mismo tenant
  - [ ] Verifica limites del tenant: no supera max_agents
  - [ ] Crea registro en BD con estado `pending`
  - [ ] Genera API key unica
  - [ ] Responde al agent con: agent_id, api_key, tenant_id, config
  - [ ] Loguea evento de registro
- **Edge cases:** Mensaje de registro duplicado por retry de Service Bus; fingerprint collision; BD no disponible durante procesamiento; registration_token usado multiples veces (one-use vs multi-use); token expirado; tenant con max agents alcanzado
- **Tamano:** M
- **Depende de:** HIST-011, HIST-005

### HIST-014: Cloud: procesamiento de heartbeats
- **Como** cloud **quiero** procesar heartbeats de los agents **para** mantener su estado actualizado
- **Acceptance Criteria:**
  - [ ] Cloud recibe heartbeats del topic de Service Bus
  - [ ] Actualiza last_heartbeat_at y estado del agent en BD
  - [ ] Actualiza metricas basicas del heartbeat
  - [ ] Job periodico (cada 30s) que detecta agents con TTL expirado y los marca offline
  - [ ] Emite evento de cambio de estado para notificacion en tiempo real
- **Edge cases:** Heartbeat de agent no registrado; heartbeat con timestamp en el futuro (clock skew); rafaga de heartbeats tras reconexion masiva
- **Riesgo tecnico:** Rafaga de heartbeats de muchos agents tras un outage de Service Bus (thundering herd)
- **Tamano:** M
- **Depende de:** HIST-013

### HIST-015: Configuracion de Azure Service Bus topics y subscriptions
- **Como** cloud **quiero** topics y subscriptions configurados en Service Bus **para** comunicarme con los agents de forma organizada
- **Acceptance Criteria:**
  - [ ] Topic para: agent-registration, agent-heartbeat, agent-commands, agent-metrics
  - [ ] Subscriptions filtradas por tenant_id donde aplique
  - [ ] Dead-letter queue habilitada para mensajes fallidos
  - [ ] TTL configurado en mensajes (evitar mensajes huerfanos)
  - [ ] MaxDeliveryCount configurado (default 10) para poison messages
  - [ ] Script o IaC para provisionar la topologia
- **Edge cases:** Noisy neighbor: un tenant con muchos agents satura el topic compartido; mensajes en dead-letter sin monitorizar; poison messages que ciclan indefinidamente
- **Riesgo tecnico:** Azure Service Bus en tier Standard no garantiza throughput (compartido con otros tenants de Azure)
- **Tamano:** M
- **Depende de:** HIST-004

### HIST-052: Generacion de registration tokens para agents
- **Como** admin **quiero** generar tokens de registro **para** que los agents se vinculen a mi tenant de forma segura
- **Acceptance Criteria:**
  - [ ] API: POST /registration-tokens -> genera token con TTL configurable (default 24h)
  - [ ] Token puede ser one-use o multi-use (para despliegues masivos)
  - [ ] API: GET /registration-tokens -> lista tokens activos
  - [ ] API: DELETE /registration-tokens/:id -> revocar token
  - [ ] Token incluido en la configuracion del agent al instalarlo
- **Edge cases:** Token generado pero nunca usado (expira); revocar token mientras un agent esta registrandose; muchos agents registrandose con mismo multi-use token simultaneamente
- **Tamano:** S
- **Depende de:** HIST-012

---

## Fase 3: Ejecucion de comandos y tareas

### HIST-016: Cola de comandos por agent
- **Como** cloud **quiero** encolar comandos para cada agent **para** que los ejecute cuando este disponible
- **Acceptance Criteria:**
  - [ ] Tabla commands con: id, agent_id, tenant_id, payload, status, idempotency_key, ttl, created_at
  - [ ] Comandos en cola FIFO por agent
  - [ ] Idempotency key previene ejecucion duplicada
  - [ ] Comandos con TTL expirado se marcan como expired automaticamente
  - [ ] API para ver comandos pendientes de un agent
- **Edge cases:** Comando encolado para agent que ya no existe; TTL muy corto que expira antes de que el agent lo reciba; comandos duplicados por retry de Service Bus
- **Riesgo tecnico:** Sin idempotency key, retries de Service Bus causan ejecucion duplicada (problema documentado en distributed systems)
- **Tamano:** M
- **Depende de:** HIST-011, HIST-015

### HIST-017: Agent: recepcion y ejecucion de comandos
- **Como** agent **quiero** recibir y ejecutar comandos de la cola **para** realizar tareas solicitadas por el operador
- **Acceptance Criteria:**
  - [ ] Agent recibe comando via Service Bus
  - [ ] Agent transiciona a estado `busy`
  - [ ] Ejecucion con timeout configurable (kill si excede)
  - [ ] Captura de stdout y stderr
  - [ ] Reporte de resultado: exit code, output (truncado si > limite), duracion
  - [ ] Agent vuelve a estado `online` tras ejecucion
  - [ ] Verifica idempotency key antes de ejecutar
  - [ ] Ejecucion con usuario de sistema con privilegios minimos (no root/admin)
  - [ ] Output capturado limitado a max configurable (default 1MB, trunca si excede)
- **Edge cases:** Comando que mata el propio proceso del agent; output gigante (GB de logs); comando interactivo que espera input; timeout race condition; comando que intenta escalar privilegios
- **Riesgo tecnico:** Command injection si el payload no se sanitiza; agent queda en estado `busy` permanente si el reporte falla; ejecucion con privilegios minimos (no root); limitar output capturado a max configurable (default 1MB); no ejecutar como el usuario del agent sino con un usuario de sistema con permisos restringidos
- **Tamano:** L
- **Depende de:** HIST-016, HIST-009

### HIST-018: Cloud: recepcion de resultados de comandos
- **Como** cloud **quiero** recibir los resultados de ejecucion de comandos **para** mostrarlos en el dashboard
- **Acceptance Criteria:**
  - [ ] Cloud recibe resultado via Service Bus
  - [ ] Actualiza estado del comando en BD: success/failure/timeout
  - [ ] Almacena output (truncado en BD, completo en blob si > limite)
  - [ ] Emite evento para notificacion en tiempo real al dashboard
- **Edge cases:** Resultado de un comando que ya expiro; resultado duplicado; output con caracteres no-UTF8
- **Tamano:** M
- **Depende de:** HIST-016

### HIST-019: API para enviar comandos a agents
- **Como** operador **quiero** enviar comandos a uno o varios agents desde la API **para** ejecutar tareas remotamente
- **Acceptance Criteria:**
  - [ ] POST /agents/:id/commands - enviar comando a un agent
  - [ ] POST /commands/bulk - enviar comando a multiples agents
  - [ ] Parametros: command, timeout, ttl, idempotency_key
  - [ ] Validacion de permisos (operador o admin)
  - [ ] Respuesta con command_id para tracking
- **Edge cases:** Enviar comando a agent offline; bulk command a 1000+ agents; comando vacio
- **Tamano:** M
- **Depende de:** HIST-012, HIST-016

### HIST-020: Sistema de tareas programadas (cron) en el agent
- **Como** agent **quiero** ejecutar tareas programadas localmente **para** realizar monitorizacion y mantenimiento automatico
- **Acceptance Criteria:**
  - [ ] Soporte para tres tipos de schedule: `at`, `every`, `cron`
  - [ ] Copia local del schedule para resiliencia offline
  - [ ] Ejecucion con timeout y retry policy configurable
  - [ ] Reporte de resultado al cloud tras cada ejecucion
  - [ ] Sincronizacion del schedule local con el cloud al reconectar
- **Edge cases:** Tarea programada mientras agent esta offline; dos ejecuciones solapadas de la misma tarea; clock drift del sistema; cron expression invalida
- **Tamano:** L
- **Depende de:** HIST-017

### HIST-021: API CRUD para tareas programadas
- **Como** operador **quiero** crear, leer, actualizar y borrar tareas programadas **para** gestionar la automatizacion de los agents
- **Acceptance Criteria:**
  - [ ] CRUD completo: POST/GET/PUT/DELETE /agents/:id/tasks
  - [ ] Validacion de cron expressions
  - [ ] Cambios propagados a agents via Service Bus
  - [ ] Historial de ejecucion por tarea: GET /tasks/:id/executions
  - [ ] Pause/resume de tareas
- **Edge cases:** Modificar tarea mientras se esta ejecutando; borrar tarea con ejecuciones pendientes
- **Tamano:** M
- **Depende de:** HIST-012, HIST-020

### HIST-022: Plantillas de comandos (command templates)
- **Como** operador **quiero** plantillas de comandos reutilizables **para** ejecutar operaciones comunes de forma consistente
- **Acceptance Criteria:**
  - [ ] CRUD de templates: nombre, descripcion, comando con placeholders, timeout
  - [ ] Templates por tenant
  - [ ] API: GET/POST/PUT/DELETE /templates
  - [ ] Ejecutar template con parametros: POST /templates/:id/execute
- **Edge cases:** Template con parametro no proporcionado; template referenciado por tareas cron existentes al borrarlo
- **Tamano:** M
- **Depende de:** HIST-019

---

## Fase 4: Monitoreo y metricas

### HIST-023: Agent: recoleccion de metricas del sistema
- **Como** agent **quiero** recolectar metricas del sistema periodicamente **para** enviarlas al cloud
- **Acceptance Criteria:**
  - [ ] Collectors para: CPU, memoria, disco, red, procesos, servicios
  - [ ] Metricas batched y enviadas al intervalo configurado
  - [ ] Buffer local cuando no hay conexion (max 1 hora configurable)
  - [ ] Envio de buffer al reconectar, en orden cronologico
  - [ ] Collectors habilitables/deshabilitables via configuracion
- **Edge cases:** Disco lleno impide buffering local; metrica de disco en mount point que desaparece; servicio monitoreado que cambia de nombre
- **Tamano:** L
- **Depende de:** HIST-009

### HIST-024: Cloud: ingesta y almacenamiento de metricas
- **Como** cloud **quiero** recibir y almacenar metricas de los agents **para** consultarlas desde el dashboard
- **Acceptance Criteria:**
  - [ ] Recepcion de metricas batched via Service Bus
  - [ ] Almacenamiento en PostgreSQL (hot storage, 7 dias)
  - [ ] Indices optimizados para queries por agent_id y rango temporal
  - [ ] API: GET /agents/:id/metrics?from=&to=&type=
  - [ ] Truncado automatico de metricas mayores a 7 dias (job periodico)
- **Edge cases:** Rafaga de metricas tras reconexion de muchos agents; metricas con timestamps desordenados; metricas de agent eliminado
- **Riesgo tecnico:** Volumen de datos alto si hay muchos agents (considerar particionado de tabla)
- **Tamano:** L
- **Depende de:** HIST-015, HIST-011

### HIST-025: Sistema de alertas basico
- **Como** operador **quiero** configurar alertas sobre metricas **para** ser notificado cuando algo va mal
- **Acceptance Criteria:**
  - [ ] CRUD de alert rules: threshold, absence, change
  - [ ] Evaluacion periodica de reglas contra metricas recientes
  - [ ] Al dispararse: crear alerta en BD con estado `active`
  - [ ] API: GET /alerts, GET /alert-rules, POST /alert-rules
  - [ ] Alerta se resuelve automaticamente cuando la condicion deja de cumplirse
- **Edge cases:** Alerta que flappea (se dispara y resuelve repetidamente); metrica ausente para evaluar regla; alerta en agent que se desconecto
- **Tamano:** L
- **Depende de:** HIST-024

---

## Fase 5: Dashboard MVP

### HIST-027: Setup del proyecto React con autenticacion Entra ID
- **Como** desarrollador **quiero** el proyecto React con auth configurada **para** empezar a construir el dashboard
- **Acceptance Criteria:**
  - [ ] Proyecto React con TypeScript (Vite)
  - [ ] MSAL.js integrado para login con Azure Entra ID
  - [ ] Protected routes que requieren autenticacion
  - [ ] Token JWT enviado en headers a la API
  - [ ] Pagina de login/logout funcional
- **Edge cases:** Token refresh silencioso falla (iframe bloqueado por X-Frame-Options); popup bloqueado por browser; sesion expirada durante uso; React Router interfiere con redirect de MSAL; token de refresh con lifetime de 24h expirado requiere redirect completo; fallback de acquireTokenSilent a acquireTokenRedirect
- **Tamano:** M
- **Depende de:** HIST-012

### HIST-028: Pagina de lista de agents
- **Como** operador **quiero** ver todos mis agents con su estado **para** saber el estado de mi infraestructura
- **Acceptance Criteria:**
  - [ ] Tabla con: nombre, hostname, OS, estado, ultimo heartbeat, version
  - [ ] Indicador visual de estado (color por estado)
  - [ ] Busqueda y filtrado por nombre, estado, OS
  - [ ] Paginacion
  - [ ] Click en agent navega a detalle
- **Edge cases:** 0 agents registrados; 500+ agents en la lista; agent cambia de estado mientras se ve la lista
- **Tamano:** M
- **Depende de:** HIST-027

### HIST-029: Conexion WebSocket para updates en tiempo real
- **Como** dashboard **quiero** recibir actualizaciones en tiempo real **para** ver cambios de estado sin refrescar
- **Acceptance Criteria:**
  - [ ] Cloud expone endpoint WebSocket autenticado
  - [ ] Eventos: agent_status_changed, new_alert, approval_requested, command_completed
  - [ ] Dashboard se suscribe al conectar y actualiza UI reactivamente
  - [ ] Fallback a polling si WebSocket no disponible
  - [ ] Reconexion automatica del WebSocket
- **Edge cases:** Muchos eventos simultaneos saturan el cliente; WebSocket detras de proxy/load balancer que corta conexiones idle; sticky sessions necesarias con multiples instancias de cloud; timeout de 60s en nginx/ALB por defecto requiere ping/pong keepalive
- **Tamano:** M
- **Depende de:** HIST-012

### HIST-030: Pagina de detalle de agent con metricas
- **Como** operador **quiero** ver el detalle de un agent con sus metricas **para** diagnosticar problemas
- **Acceptance Criteria:**
  - [ ] Informacion general: nombre, hostname, OS, IP, version, estado, uptime
  - [ ] Graficas de metricas: CPU, memoria, disco, red (ultimas 24h por defecto)
  - [ ] Selector de rango temporal
  - [ ] Lista de comandos recientes con estado
  - [ ] Lista de tareas cron activas
- **Edge cases:** Agent sin metricas aun; rango temporal sin datos; metricas con gaps por desconexiones
- **Tamano:** L
- **Depende de:** HIST-028, HIST-024

### HIST-031: Pagina de envio de comandos
- **Como** operador **quiero** enviar comandos a agents desde el dashboard **para** ejecutar tareas remotamente
- **Acceptance Criteria:**
  - [ ] Selector de agent(s) destino
  - [ ] Input de comando libre o seleccion de template
  - [ ] Configuracion de timeout
  - [ ] Vista de output del comando en tiempo real (streaming)
  - [ ] Historial de comandos enviados
- **Edge cases:** Comando a agent offline; output muy largo; multiples comandos simultaneos al mismo agent
- **Tamano:** M
- **Depende de:** HIST-029, HIST-019

### HIST-032: Pagina Home / Overview
- **Como** operador **quiero** un dashboard resumen **para** ver el estado general de mi infraestructura de un vistazo
- **Acceptance Criteria:**
  - [ ] Cards resumen: total agents, online/offline, alertas activas, aprobaciones pendientes
  - [ ] Feed de actividad reciente
  - [ ] Health general agregado
- **Edge cases:** Tenant nuevo sin datos; muchas alertas activas desbordando el UI
- **Tamano:** M
- **Depende de:** HIST-028, HIST-025

### HIST-033: Gestion de tareas programadas en dashboard
- **Como** operador **quiero** gestionar tareas cron desde el dashboard **para** programar automatizaciones sin usar la API directamente
- **Acceptance Criteria:**
  - [ ] Lista de todas las tareas programadas con estado y ultimo resultado
  - [ ] Crear/editar/eliminar tareas con formulario
  - [ ] Validacion visual de cron expressions (preview de proximas ejecuciones)
  - [ ] Historial de ejecucion por tarea
  - [ ] Pause/resume desde UI
- **Edge cases:** Cron expression ambigua; tarea asociada a agent eliminado
- **Tamano:** M
- **Depende de:** HIST-021, HIST-027

---

## Fase 6: Human-in-the-loop

### HIST-034: Modelo de datos para approval requests
- **Como** cloud **quiero** persistir solicitudes de aprobacion **para** gestionar el flujo de human-in-the-loop
- **Acceptance Criteria:**
  - [ ] Tabla approval_requests: id, agent_id, tenant_id, action, context, risk_level, status, timeout_at, decided_by, decided_at, decision_comment
  - [ ] Estados: pending, approved, rejected, expired
  - [ ] Job que marca como expired las solicitudes con timeout vencido
  - [ ] Indice en (tenant_id, status) para queries rapidas de pendientes
- **Edge cases:** Aprobacion que llega justo cuando expira el timeout; misma solicitud aprobada por dos operadores simultaneamente
- **Tamano:** M
- **Depende de:** HIST-011

### HIST-035: Configuracion de approval policies por tenant
- **Como** admin **quiero** configurar la politica de aprobacion de mi tenant **para** definir que acciones requieren aprobacion humana
- **Acceptance Criteria:**
  - [ ] 4 politicas soportadas: always-ask, allowlist, critical-only, autonomous
  - [ ] API para consultar y actualizar la politica: GET/PUT /tenant/settings/approval-policy
  - [ ] Para allowlist: CRUD de acciones permitidas sin aprobacion
  - [ ] Cambios de politica se propagan a agents via Service Bus
- **Edge cases:** Cambiar politica mientras hay solicitudes pendientes; allowlist con wildcards
- **Tamano:** M
- **Depende de:** HIST-034, HIST-012

### HIST-036: Flujo de aprobacion: agent solicita, cloud gestiona
- **Como** agent **quiero** solicitar aprobacion antes de ejecutar acciones criticas **para** que un operador valide la accion
- **Acceptance Criteria:**
  - [ ] Agent evalua la politica del tenant antes de ejecutar
  - [ ] Si necesita aprobacion: envia request con what, why, where, risk_level, timeout
  - [ ] Cloud crea approval_request en BD y emite evento WebSocket
  - [ ] Al recibir decision (approve/reject), cloud notifica al agent
  - [ ] Agent ejecuta o cancela segun decision
  - [ ] Si timeout, agent cancela la accion
- **Edge cases:** Agent pierde conexion mientras espera aprobacion; aprobacion llega pero agent ya cancelo por timeout local
- **Tamano:** L
- **Depende de:** HIST-034, HIST-017

### HIST-037: Pagina de aprobaciones en dashboard
- **Como** operador **quiero** ver y gestionar solicitudes de aprobacion **para** autorizar o rechazar acciones de los agents
- **Acceptance Criteria:**
  - [ ] Lista de solicitudes pendientes ordenadas por prioridad/risk_level
  - [ ] Detalle: agent, accion, contexto, risk level, tiempo restante
  - [ ] Botones approve/reject con comentario opcional
  - [ ] Bulk approve/reject para solicitudes similares
  - [ ] Historial de decisiones pasadas con filtros
- **Edge cases:** Aprobar solicitud que acaba de expirar; muchas solicitudes pendientes (> 50)
- **Tamano:** M
- **Depende de:** HIST-029, HIST-036

### HIST-038: Audit trail de aprobaciones
- **Como** admin **quiero** un registro inmutable de todas las decisiones de aprobacion **para** cumplir con requisitos de auditoria
- **Acceptance Criteria:**
  - [ ] Cada decision registra: quien (user Entra ID), cuando, solicitud original, resultado
  - [ ] API: GET /audit/approvals con filtros por fecha, usuario, agent, decision
  - [ ] Registros no modificables ni eliminables
- **Edge cases:** Usuario eliminado que aparece en audit trail; volumen alto de registros
- **Tamano:** S
- **Depende de:** HIST-036

---

## Fase 7: Diagnostico IA

### HIST-039: Integracion con Azure OpenAI para diagnostico
- **Como** cloud **quiero** enviar contexto diagnostico a Azure OpenAI **para** obtener analisis y recomendaciones
- **Acceptance Criteria:**
  - [ ] Conexion a Azure OpenAI configurada con API key/endpoint
  - [ ] Prompt estructurado con: alerta, metricas recientes, estado del agent, historial
  - [ ] Structured Outputs (strict: true) para parsear respuesta: root cause, acciones recomendadas con riesgo, confianza
  - [ ] Timeout (30s) y fallback si OpenAI no responde (devolver "diagnostico no disponible")
  - [ ] Quota tracking por tenant (llamadas/mes)
  - [ ] Manejo de refusals como errores de primer nivel
- **Edge cases:** Respuesta de OpenAI con formato inesperado pese a structured outputs; latencia alta (>10s); rate limiting de Azure OpenAI (429); API version incompatible con structured outputs; modelo retorna valores incorrectos dentro de JSON valido
- **Tamano:** M
- **Depende de:** HIST-024, HIST-025

### HIST-040: Recoleccion de contexto para diagnostico
- **Como** cloud **quiero** recolectar contexto diagnostico de un agent **para** enviarlo al modelo de IA
- **Acceptance Criteria:**
  - [ ] Recolecta: metricas ultimos 30 min, estado de servicios, procesos top, estado disco, conexiones red
  - [ ] Cloud solicita datos adicionales al agent via Service Bus
  - [ ] Agent responde con snapshot de contexto
  - [ ] Timeout si agent no responde en 30s
- **Edge cases:** Agent offline cuando se solicita diagnostico; datos parciales si alguna recoleccion falla
- **Tamano:** M
- **Depende de:** HIST-017, HIST-023

### HIST-041: Flujo completo de diagnostico en dashboard
- **Como** operador **quiero** solicitar y ver diagnosticos IA desde el dashboard **para** entender y resolver problemas
- **Acceptance Criteria:**
  - [ ] Boton "Diagnosticar" en detalle de agent y en alertas
  - [ ] Vista de analisis: root cause, acciones recomendadas, nivel de confianza
  - [ ] Operador puede: aceptar recomendacion (ejecutar accion), modificar, descartar
  - [ ] Si acepta: flujo de comando normal (con aprobacion si aplica)
  - [ ] Historial de diagnosticos por agent
- **Edge cases:** Diagnostico de IA incorrecto; recomendacion que requiere aprobacion pero ya expiro; multiples diagnosticos simultaneos para el mismo agent
- **Tamano:** L
- **Depende de:** HIST-039, HIST-040, HIST-030

### HIST-042: Historial de diagnosticos con feedback
- **Como** operador **quiero** dar feedback sobre la utilidad de los diagnosticos **para** que el sistema aprenda de incidentes pasados
- **Acceptance Criteria:**
  - [ ] Tras resolver un diagnostico, prompt de feedback: "Resolvio el problema? Si/No"
  - [ ] Feedback almacenado junto al diagnostico
  - [ ] Diagnosticos previos similares incluidos como contexto en nuevos analisis
  - [ ] API: GET /diagnostics con filtros
- **Edge cases:** Feedback incorrecto del operador; demasiado historial como contexto para el prompt
- **Tamano:** S
- **Depende de:** HIST-041

---

## Fase 8: Polish y produccion

### HIST-043: Gestion de usuarios y roles
- **Como** admin **quiero** gestionar usuarios y sus roles **para** controlar el acceso al sistema
- **Acceptance Criteria:**
  - [ ] Invitar usuarios por email (Entra ID)
  - [ ] Asignar roles: admin, operator, viewer
  - [ ] RBAC enforced en API: cada endpoint valida rol
  - [ ] API: GET/POST/PUT/DELETE /users
  - [ ] Pagina de settings en dashboard para gestion de usuarios
- **Edge cases:** Ultimo admin intenta cambiar su rol; usuario invitado que no tiene Entra ID; rol cambiado mientras el usuario tiene sesion activa
- **Nota:** Para fases 1-7 se asume un unico rol admin. RBAC granular se implementa aqui.
- **Tamano:** M
- **Depende de:** HIST-027, HIST-012

### HIST-045: Actualizacion remota de agents: notificacion y descarga
- **Como** admin **quiero** notificar a agents de nuevas versiones y que las descarguen **para** preparar actualizaciones remotas
- **Acceptance Criteria:**
  - [ ] Cloud envia notificacion de update via Service Bus con URL de descarga y checksum
  - [ ] Agent descarga nueva version y valida checksum
  - [ ] Si descarga falla o checksum no coincide, reporta error y no actualiza
  - [ ] Estado de descarga reportado al cloud
  - [ ] API: POST /agents/:id/update y POST /agents/update (bulk)
- **Edge cases:** Descarga interrumpida; checksum no coincide; agent sin espacio en disco; URL de descarga expirada
- **Tamano:** M
- **Depende de:** HIST-017

### HIST-046: Actualizacion remota de agents: restart y rollback
- **Como** agent **quiero** aplicar una actualizacion descargada con graceful restart y rollback **para** actualizar sin perder servicio
- **Acceptance Criteria:**
  - [ ] Agent realiza graceful restart con la nueva version
  - [ ] Si la nueva version no arranca en 30s, rollback automatico a version anterior
  - [ ] Estado de update reportado al cloud (success/rollback/failed)
  - [ ] Vista de version actual por agent en dashboard
- **Edge cases:** Rollback tambien falla (agent queda inaccesible); actualizacion durante ejecucion de comando; multiples updates encolados
- **Riesgo tecnico:** FleetDM reporta problemas con updates que fallan silenciosamente; cascading rollback si hay dependencias entre versiones
- **Tamano:** M
- **Depende de:** HIST-045

### HIST-047: Tenant onboarding y limites
- **Como** admin de plataforma **quiero** crear tenants con limites configurables **para** gestionar el SaaS
- **Acceptance Criteria:**
  - [ ] Crear tenant con: nombre, limites (max agents, retencion, timeout, quota IA, storage)
  - [ ] Provisioning automatico: registro en BD, config Service Bus
  - [ ] Enforcement de limites: rechazar registro de agent si max alcanzado
  - [ ] API: CRUD /tenants (solo admin de plataforma)
- **Edge cases:** Tenant intenta exceder limites; reducir limites cuando ya se exceden; tenant sin usuarios
- **Tamano:** M
- **Depende de:** HIST-011, HIST-015

### HIST-048: Pagina de Settings del tenant en dashboard
- **Como** admin **quiero** configurar los ajustes de mi tenant desde el dashboard **para** no depender de la API
- **Acceptance Criteria:**
  - [ ] Pagina de settings con secciones: general, approval policy, retencion, alertas
  - [ ] Formularios con validacion
  - [ ] Cambios aplicados inmediatamente
- **Edge cases:** Dos admins editando settings simultaneamente; validacion de valores fuera de rango
- **Tamano:** M
- **Depende de:** HIST-035, HIST-027

### HIST-050: Health checks y observabilidad del cloud
- **Como** admin de plataforma **quiero** health checks y metricas del propio cloud **para** monitorizar la plataforma
- **Acceptance Criteria:**
  - [ ] Endpoint /health con checks de: BD, Service Bus, OpenAI
  - [ ] Metricas internas: requests/s, latencia, errores, colas Service Bus
  - [ ] Logs estructurados (JSON) con correlation IDs
  - [ ] Readiness y liveness probes para Kubernetes
- **Edge cases:** BD accesible pero lenta; Service Bus parcialmente degradado
- **Tamano:** M
- **Depende de:** HIST-012

---

## Fase Futura (no MVP)

Historias movidas aqui por la anti-overengineering checklist:

- **Integraciones externas** (Slack, Teams, email, webhooks): nice-to-have para MVP
- **Plugin system para agents**: no hay demanda concreta aun
- **Export de audit logs**: compliance puede esperar post-MVP
- **Dashboards customizables de metricas**: la vista basica es suficiente
- **Metricas custom con scripts**: los collectors estandar cubren el MVP
- **Alertas compuestas (compound alerts)**: las alertas simples threshold/absence/change son suficientes para MVP
- **Logs centralizada**: requiere ingesta de logs compleja; los outputs de comandos cubren la necesidad basica de debug
- **Retencion warm/cold storage** (HIST-026): 7 dias de hot storage suficiente para MVP; la agregacion y archivado puede esperar
- **Grupos de agents** (HIST-044): con pocos agents en MVP, no es necesario; el bulk command por seleccion es suficiente
- **Monitoreo DLQ automatizado** (HIST-051): Azure Portal permite monitorizar DLQ manualmente en MVP

---

## Changelog de refinamiento

| Iter | Cambios principales | Historias anadidas | Eliminadas | Fuentes consultadas |
|------|---------------------|--------------------|------------|---------------------|
| 1 | Backlog inicial con 50 historias en 8 fases + fase futura | 50 | 0 | [AWX issues](https://www.siriusopensource.com/en-us/blog/what-are-core-problems-and-operational-risks-ansible-awx), [Azure Service Bus multi-tenant](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/service/service-bus), [FleetDM docs](https://fleetdm.com/docs/using-fleet/faq), [Idempotency in distributed systems](https://blog.algomaster.io/p/idempotency-in-distributed-systems), [SaltStack multi-tenancy](https://github.com/saltstack/salt/issues/3158) |
| 2 | Refuerzo RLS (FORCE, security_invoker, tests con rol app); jitter en reconexion para thundering herd; HIST-051 monitoreo DLQ; MaxDeliveryCount en Service Bus | 1 (HIST-051) | 0 | [RLS footguns](https://www.bytebase.com/blog/postgres-row-level-security-footguns/), [DLQ best practices](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-dead-letter-queues), [Thundering herd](https://encore.dev/blog/thundering-herd-problem) |
| 3 | Anti-overengineering: HIST-049 (alertas compuestas) y logs centralizada a Fase Futura; HIST-046 partida en dos (descarga + restart/rollback); WebSocket edge cases mejorados (sticky sessions, keepalive) | 0 | 2 (HIST-049, HIST-045 logs) | [WebSocket scaling](https://ably.com/topic/the-challenge-of-scaling-websockets), [Agent rollback challenges](https://www.gofast.ai/blog/agent-versioning-rollbacks) |
| 4 | Edge cases MSAL.js (iframe, X-Frame-Options, React Router); pnpm v10 inject-workspace-packages; build order en CI para shared types; total 49 historias | 0 | 0 | [MSAL.js common errors](https://learn.microsoft.com/en-us/entra/msal/javascript/browser/errors), [pnpm v10 deploy issues](https://github.com/pnpm/pnpm/issues/8975) |
| 5 | HIST-052 registration tokens (gap critico: como agent se vincula a tenant); HIST-013 refinado con token validation y limites; HIST-039 con structured outputs strict mode; HIST-007 incluye registration_token | 1 (HIST-052) | 0 | [Azure OpenAI structured outputs](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/structured-outputs) |
| 6 | Anti-overengineering: HIST-026 (warm/cold), HIST-044 (grupos), HIST-051 (DLQ monitoring) a Fase Futura; PgBouncer nota en HIST-011; total 47 historias | 0 | 3 | [PgBouncer Azure](https://learn.microsoft.com/en-us/azure/postgresql/connectivity/concepts-pgbouncer) |
| 7 | Verificacion completion criteria (todos cumplidos); nota RBAC en HIST-043 (admin unico hasta Fase 8); revision final de tamanos L; 13+ fuentes externas totales | 0 | 0 | - |
| 8 | Seguridad en HIST-017: ejecucion con privilegios minimos, output limitado, usuario de sistema restringido; edge cases de privilege escalation | 0 | 0 | [NVIDIA sandboxing guidance](https://developer.nvidia.com/blog/practical-security-guidance-for-sandboxing-agentic-workflows-and-managing-execution-risk/), [Agent privilege escalation](https://thehackernews.com/2026/01/ai-agents-are-becoming-privilege.html) |
| 9 | Revision final: 47 historias, numeracion con gaps trazables, tamanos por fase verificados, balance correcto | 0 | 0 | - |
| 10 | Verificacion exhaustiva: 9/9 completion criteria cumplidos. Backlog refinado y listo. | 0 | 0 | - |
