-- Migration 037: Global search full-text vectors

-- Agents search vector
ALTER TABLE agents ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE OR REPLACE FUNCTION update_agents_search_vector() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple', concat_ws(' ', NEW.name, NEW.hostname, NEW.ip_address::text));
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_agents_search_vector ON agents;
CREATE TRIGGER trg_agents_search_vector
BEFORE INSERT OR UPDATE ON agents
FOR EACH ROW EXECUTE FUNCTION update_agents_search_vector();

UPDATE agents
SET search_vector = to_tsvector('simple', concat_ws(' ', name, hostname, ip_address::text))
WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS idx_agents_search_vector ON agents USING GIN (search_vector);

-- Alerts search vector
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE OR REPLACE FUNCTION update_alerts_search_vector() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple', concat_ws(' ', NEW.message, NEW.metric_name));
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_alerts_search_vector ON alerts;
CREATE TRIGGER trg_alerts_search_vector
BEFORE INSERT OR UPDATE ON alerts
FOR EACH ROW EXECUTE FUNCTION update_alerts_search_vector();

UPDATE alerts
SET search_vector = to_tsvector('simple', concat_ws(' ', message, metric_name))
WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS idx_alerts_search_vector ON alerts USING GIN (search_vector);

-- Commands search vector
ALTER TABLE commands ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE OR REPLACE FUNCTION update_commands_search_vector() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple', concat_ws(' ', NEW.command, NEW.output));
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_commands_search_vector ON commands;
CREATE TRIGGER trg_commands_search_vector
BEFORE INSERT OR UPDATE ON commands
FOR EACH ROW EXECUTE FUNCTION update_commands_search_vector();

UPDATE commands
SET search_vector = to_tsvector('simple', concat_ws(' ', command, output))
WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS idx_commands_search_vector ON commands USING GIN (search_vector);

-- Runbooks search vector
ALTER TABLE runbooks ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE OR REPLACE FUNCTION update_runbooks_search_vector() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple', concat_ws(' ', NEW.name, NEW.description));
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_runbooks_search_vector ON runbooks;
CREATE TRIGGER trg_runbooks_search_vector
BEFORE INSERT OR UPDATE ON runbooks
FOR EACH ROW EXECUTE FUNCTION update_runbooks_search_vector();

UPDATE runbooks
SET search_vector = to_tsvector('simple', concat_ws(' ', name, description))
WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS idx_runbooks_search_vector ON runbooks USING GIN (search_vector);

-- Diagnostics search vector
ALTER TABLE diagnostics ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE OR REPLACE FUNCTION update_diagnostics_search_vector() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('simple', concat_ws(' ', COALESCE(NEW.ai_response->>'summary', ''), NEW.trigger));
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_diagnostics_search_vector ON diagnostics;
CREATE TRIGGER trg_diagnostics_search_vector
BEFORE INSERT OR UPDATE ON diagnostics
FOR EACH ROW EXECUTE FUNCTION update_diagnostics_search_vector();

UPDATE diagnostics
SET search_vector = to_tsvector('simple', concat_ws(' ', COALESCE(ai_response->>'summary', ''), trigger))
WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS idx_diagnostics_search_vector ON diagnostics USING GIN (search_vector);
