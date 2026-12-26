-- FTO ratings: step 2 of 2. Run ONLY after the new server.js is live and ratings look right.
-- Removes the old JSON column. Back up first (pg_dump -t fto_records).
ALTER TABLE public.fto_records DROP COLUMN IF EXISTS data;
