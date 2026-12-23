CREATE TABLE IF NOT EXISTS tv_displays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL,
  name text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS tv_displays_agency ON tv_displays(agency_id);
DO $$ DECLARE o text; BEGIN
  SELECT tableowner INTO o FROM pg_tables WHERE schemaname='public' AND tablename='events';
  IF o IS NOT NULL THEN EXECUTE format('ALTER TABLE tv_displays OWNER TO %I', o); END IF;
END $$;
