-- Migration 029: CVE cache and agent vulnerabilities

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'vulnerability_severity') THEN
    CREATE TYPE vulnerability_severity AS ENUM ('critical', 'high', 'medium', 'low');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS cve_cache (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  cve_id TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, cve_id)
);

ALTER TABLE cve_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE cve_cache FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'cve_cache' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON cve_cache
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_cve_cache_tenant_fetched
  ON cve_cache (tenant_id, fetched_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON cve_cache TO app_user;

CREATE TABLE IF NOT EXISTS vulnerability_runbooks (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  cve_id TEXT NOT NULL,
  runbook_id UUID NOT NULL REFERENCES runbooks(id) ON DELETE CASCADE,
  PRIMARY KEY (tenant_id, cve_id)
);

ALTER TABLE vulnerability_runbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE vulnerability_runbooks FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'vulnerability_runbooks' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON vulnerability_runbooks
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_vulnerability_runbooks_tenant_cve
  ON vulnerability_runbooks (tenant_id, cve_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON vulnerability_runbooks TO app_user;

CREATE TABLE IF NOT EXISTS agent_vulnerabilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  cve_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  package_version TEXT NOT NULL,
  cvss_score DOUBLE PRECISION NOT NULL,
  severity vulnerability_severity NOT NULL,
  description TEXT,
  fix_available BOOLEAN NOT NULL DEFAULT false,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

ALTER TABLE agent_vulnerabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_vulnerabilities FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_vulnerabilities' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON agent_vulnerabilities
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_vuln_unique
  ON agent_vulnerabilities (tenant_id, agent_id, cve_id, package_name, package_version);

CREATE INDEX IF NOT EXISTS idx_agent_vuln_tenant_agent_cvss
  ON agent_vulnerabilities (tenant_id, agent_id, cvss_score DESC);

CREATE INDEX IF NOT EXISTS idx_agent_vuln_tenant_severity
  ON agent_vulnerabilities (tenant_id, severity);

CREATE INDEX IF NOT EXISTS idx_agent_vuln_tenant_cve
  ON agent_vulnerabilities (tenant_id, cve_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON agent_vulnerabilities TO app_user;
