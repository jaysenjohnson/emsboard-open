-- FTO skill ratings as real rows (one per skill) instead of a JSON column on fto_records.
-- Step 1 of 2: create the table and copy every existing rating. Safe to run more than once.
CREATE TABLE IF NOT EXISTS public.fto_ratings (
    record_id text NOT NULL REFERENCES public.fto_records(id) ON DELETE CASCADE,
    phase     integer NOT NULL,
    grp       integer NOT NULL,
    item      integer NOT NULL,
    status    text NOT NULL DEFAULT 'Not Started',
    note      text NOT NULL DEFAULT '',
    rated_at  text NOT NULL DEFAULT '',
    PRIMARY KEY (record_id, phase, grp, item)
);
INSERT INTO public.fto_ratings (record_id, phase, grp, item, status, note, rated_at)
SELECT r.id,
       split_part(k.key, '-', 1)::int, split_part(k.key, '-', 2)::int, split_part(k.key, '-', 3)::int,
       COALESCE(NULLIF(k.value->>'status', ''), 'Not Started'),
       COALESCE(k.value->>'note', ''),
       COALESCE(k.value->>'date', '')
FROM public.fto_records r, jsonb_each(r.data) AS k
WHERE k.key ~ '^[0-9]+-[0-9]+-[0-9]+$' AND jsonb_typeof(k.value) = 'object'
  AND (COALESCE(k.value->>'status', 'Not Started') <> 'Not Started' OR COALESCE(k.value->>'note', '') <> '')
ON CONFLICT DO NOTHING;
