-- Migration 040: Fix audit_log DELETE policy so trigger can fire
-- The previous DELETE RLS policy blocked DELETE silently (0 rows affected)
-- before the per-row trigger could fire. Replace with a policy that allows
-- tenant-scoped deletes, relying on the trigger to enforce append-only semantics.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_log' AND policyname = 'audit_log_cleanup_policy'
  ) THEN
    DROP POLICY audit_log_cleanup_policy ON audit_log;
  END IF;
END
$$;

-- Allow DELETE of tenant-owned rows; the trigger enforces the cleanup flag requirement
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_log' AND policyname = 'audit_log_delete_policy'
  ) THEN
    CREATE POLICY audit_log_delete_policy ON audit_log
      FOR DELETE
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;
