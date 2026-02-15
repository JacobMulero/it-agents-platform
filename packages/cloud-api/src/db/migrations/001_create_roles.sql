-- Create application role without superuser or RLS bypass
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE LOGIN PASSWORD 'app_user_dev';
  END IF;

  -- Grant connect on current database
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app_user', current_database());
END
$$;

-- Grant usage on public schema
GRANT USAGE ON SCHEMA public TO app_user;
