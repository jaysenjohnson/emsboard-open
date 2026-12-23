-- Shift trades, time-off requests and pick-ups of open shifts
CREATE TABLE IF NOT EXISTS public.shift_requests (
    id serial PRIMARY KEY,
    agency_id text NOT NULL,
    type text NOT NULL,                       -- TRADE, TIME_OFF, PICKUP
    status text NOT NULL DEFAULT 'PENDING',   -- PENDING_PEER, PENDING, APPROVED, DENIED, CANCELLED
    requester_id integer NOT NULL,
    requester_name text DEFAULT '',
    peer_id integer,
    peer_name text DEFAULT '',
    shift_id integer,
    peer_shift_id integer,
    start_date text DEFAULT '',
    end_date text DEFAULT '',
    reason text DEFAULT '',
    peer_response text DEFAULT '',
    decided_by text DEFAULT '',
    decided_at timestamp with time zone,
    decision_note text DEFAULT '',
    created_at timestamp with time zone DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shift_requests_agency_status ON public.shift_requests (agency_id, status);
CREATE INDEX IF NOT EXISTS shift_requests_shift ON public.shift_requests (shift_id);
