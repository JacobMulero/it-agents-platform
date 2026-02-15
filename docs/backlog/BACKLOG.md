# IT Agents Platform - Product Backlog

> Backlog derivado del [diseño funcional](../plans/2026-02-13-functional-design.md).
> Cada historia es implementable en 1-3 dias. Ordenadas por dependencia dentro de cada fase.
>
> **Todas las HUs han sido refinadas a ficheros individuales en [`stories/`](./stories/).**

---

## Fase Futura (no MVP)

Historias movidas aqui por la anti-overengineering checklist:

- **Integraciones externas** (Slack, Teams, email, webhooks): nice-to-have para MVP
- **Plugin system para agents**: no hay demanda concreta aun
- **Export de audit logs**: compliance puede esperar post-MVP
- **Dashboards customizables de metricas**: la vista basica es suficiente
- **Metricas custom con scripts**: reemplazado por custom prompts IA en HIST-023 v2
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
| 11 | Todas las 48 HUs refinadas a ficheros individuales en stories/. BACKLOG.md limpiado. | 0 | 0 | - |
| 12 | **IA-first rewrite**: Paradigma cambiado - el agente es un daemon IA basado en OpenCode que opera con prompts, no comandos clasicos. 5 HUs reescritas: HIST-020 (tareas cron con prompts), HIST-022 (prompt templates), HIST-023 (metricas hibridas: Node.js nativo + AI prompts), HIST-025 (alertas con auto-analisis IA), HIST-040 (diagnostico IA inteligente). INDEX.md actualizado con estado de progreso (19 HUs completadas, 33%). HIST-039 pasa a ser complementario (el agente ya tiene IA via OpenCode). | 0 | 0 | [OpenCode docs](https://opencode.ai/docs/agents/), [OpenCode CLI](https://opencode.ai/docs/cli/), [OpenCode GitHub](https://github.com/opencode-ai/opencode), [OpenCode InfoQ](https://www.infoq.com/news/2026/02/opencode-coding-agent/) |
