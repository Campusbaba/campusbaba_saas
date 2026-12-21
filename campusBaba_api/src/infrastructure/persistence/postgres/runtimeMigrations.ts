/**
 * Runtime migrations applied by PostgresPersistenceAdapter.init().
 * Kept as TypeScript strings so they ship inside `dist/` without a copy step.
 *
 * `0001_initial_rls_schema.sql` remains the relational target model (applied by
 * docker initdb). The document store below is what the API reads/writes today;
 * every tenant row is protected by FORCE ROW LEVEL SECURITY.
 */
export interface RuntimeMigration {
  version: string;
  sql: (rlsRole: string) => string;
}

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) {
    throw new Error(`Unsafe SQL identifier: ${name}`);
  }
  return name;
};

export const RUNTIME_MIGRATIONS: RuntimeMigration[] = [
  {
    version: "0002_document_store",
    sql: (role) => {
      const r = ident(role);
      return `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN
    BEGIN
      CREATE ROLE ${r} NOLOGIN NOBYPASSRLS;
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'Cannot create role ${r}; it must be provisioned by a DBA';
    END;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS tenant_records (
  tenant_id   text        NOT NULL,
  table_name  text        NOT NULL,
  id          text        NOT NULL,
  data        jsonb       NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, table_name, id)
);
CREATE INDEX IF NOT EXISTS tenant_records_table_idx ON tenant_records (tenant_id, table_name);

ALTER TABLE tenant_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_records_isolation ON tenant_records;
CREATE POLICY tenant_records_isolation ON tenant_records
  USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), ''))
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), ''));

CREATE TABLE IF NOT EXISTS platform_records (
  collection  text        NOT NULL,
  id          text        NOT NULL,
  data        jsonb       NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection, id)
);

CREATE TABLE IF NOT EXISTS audit_events (
  id          text        PRIMARY KEY,
  tenant_id   text,
  data        jsonb       NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_tenant_idx ON audit_events (tenant_id, created_at DESC);
CREATE OR REPLACE FUNCTION audit_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only (% blocked)', TG_OP;
END $$;
DROP TRIGGER IF EXISTS audit_events_no_mutation ON audit_events;
CREATE TRIGGER audit_events_no_mutation BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_immutable();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_records TO ${r};
    GRANT SELECT, INSERT, UPDATE, DELETE ON platform_records TO ${r};
    GRANT SELECT, INSERT ON audit_events TO ${r};
  END IF;
END $$;
`;
    },
  },
  {
    version: "0003_grant_rls_role_membership",
    sql: (role) => {
      const r = ident(role);
      return `
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN
    BEGIN
      EXECUTE format('GRANT %I TO %I', '${r}', current_user);
    EXCEPTION WHEN insufficient_privilege OR invalid_grant_operation THEN
      RAISE NOTICE 'Skipping GRANT ${r} TO %', current_user;
    END;
    GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_records TO ${r};
    GRANT SELECT, INSERT, UPDATE, DELETE ON platform_records TO ${r};
    GRANT SELECT, INSERT ON audit_events TO ${r};
  END IF;
END $$;
`;
    },
  },
];
