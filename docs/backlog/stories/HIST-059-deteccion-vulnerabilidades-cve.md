# HIST-059: Deteccion de vulnerabilidades (CVE matching)

> **Estado**: Propuesta
> **Fase**: 10 - Inventario, Compliance y CMDB
> **Depende de**: [HIST-058](./HIST-058-inventario-software-servicios.md)
> **Tamano**: L
> **Story Points**: 8

## Historia de Usuario

**Como** responsable de seguridad **quiero** que la plataforma compare el inventario de software contra bases de datos de CVEs conocidas **para** priorizar parches criticos y cumplir con requisitos de gestion de vulnerabilidades

---

## Descripcion Tecnica

### Contexto de Mercado
NIS2 (en vigor desde 2024) exige gestion activa de vulnerabilidades para entidades digitales. La Cyber Resilience Act (CRA) impone gestion de vulnerabilidades obligatoria. El 60% de las organizaciones tendran dificultades de compliance en 2026 (MIT Sloan).

### Objetivo
Matching automatico del inventario de software contra CVEs:
1. Consultar NVD (National Vulnerability Database) o fuente equivalente
2. Scoring por severidad CVSS
3. Vistas por agent y cross-fleet
4. Vinculacion con runbooks para parcheo automatizado

---

## Fuera de Alcance

- Escaneo de vulnerabilidades de red (port scanning, fuzzing)
- Penetration testing automatizado
- Gestion de parches (instalacion automatica de updates)
- CVEs en codigo propio (analisis SAST/DAST)
- Integracion con scanners de terceros (Qualys, Nessus, Tenable)

---

## Acceptance Criteria

- [ ] Job periodico (default diario) que compara el inventario de cada agent contra la base de datos de CVEs
- [ ] Fuente de CVEs: API NVD (api.nvd.nist.gov) con cache local para reducir llamadas
- [ ] Matching por CPE (Common Platform Enumeration): paquete + version -> CPEs -> CVEs aplicables
- [ ] Cada CVE encontrada se almacena con: CVE ID, descripcion, CVSS score, severidad (critical/high/medium/low), paquete afectado, version afectada, fix disponible (boolean)
- [ ] API: GET /agents/:id/vulnerabilities -> CVEs del agent, ordenadas por CVSS score
- [ ] API: GET /vulnerabilities/summary -> resumen cross-fleet: total CVEs por severidad, agents mas vulnerables, CVEs mas comunes
- [ ] API: GET /vulnerabilities/search?cve=CVE-2025-XXXX -> "cuantos agents tienen este CVE?"
- [ ] Vista en dashboard: pagina "Vulnerabilidades" con tabla filtrable por severidad, agent, paquete
- [ ] Vinculacion opcional con runbooks: "Para CVE-XXXX, ejecutar runbook de parcheo Y"
- [ ] Alerta automatica cuando se detecta un CVE con CVSS >= 9.0 (critico)
- [ ] RLS: cada tenant solo ve CVEs de sus agents

---

## Notas Tecnicas

- **NVD API**: Rate limited a 5 requests/30s sin API key, 50/30s con API key. Implementar cache local de CVEs consultadas (TTL 24h). Usar bulk download de NVD para carga inicial.
- **CPE matching**: No todos los paquetes tienen CPE directo. Usar heuristicas: nombre de paquete -> posibles CPEs. Para paquetes comunes (nginx, openssl, apache) el mapping es directo. Para otros, usar fuzzy matching.
- **Tablas**: `agent_vulnerabilities` (id, agent_id, tenant_id, cve_id, package_name, package_version, cvss_score, severity, description, fix_available, detected_at, resolved_at), `cve_cache` (cve_id, data JSONB, fetched_at).

---

## Tareas

### Tarea 1: Implementar cliente NVD API y cache de CVEs
### Tarea 2: Implementar motor de matching CVE por inventario
### Tarea 3: Implementar API REST y vista en dashboard
