--
-- PostgreSQL database dump
--

\restrict 9JCkRi5FzBp622pWsislagdJ6YF8q2MwqnzrgonBN2Z2pbXusutMR6fEj6IrAVF

-- Dumped from database version 17.12 (Debian 17.12-0+deb13u1)
-- Dumped by pg_dump version 17.12 (Debian 17.12-0+deb13u1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'SQL_ASCII';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: access_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_requests (
    id text NOT NULL,
    data jsonb,
    updated_at timestamp with time zone DEFAULT now(),
    agency_name text DEFAULT ''::text,
    contact_name text DEFAULT ''::text,
    email text DEFAULT ''::text,
    phone text DEFAULT ''::text,
    city text DEFAULT ''::text,
    crew_size integer,
    plan text DEFAULT 'starter'::text,
    status text DEFAULT 'pending'::text,
    notes text DEFAULT ''::text,
    created_at timestamp with time zone,
    agency_id text
);


--
-- Name: agencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agencies (
    id text NOT NULL,
    data jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now(),
    slug text,
    name text DEFAULT ''::text NOT NULL,
    short_name text DEFAULT ''::text NOT NULL,
    full_name text DEFAULT ''::text NOT NULL,
    tagline text DEFAULT ''::text NOT NULL,
    city text DEFAULT ''::text NOT NULL,
    state text DEFAULT ''::text NOT NULL,
    logo text DEFAULT ''::text NOT NULL,
    primary_color text DEFAULT '#C1272D'::text NOT NULL,
    accent_color text DEFAULT '#FFD100'::text NOT NULL,
    plan text DEFAULT 'starter'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    user_limit integer DEFAULT 50 NOT NULL,
    billing_email text DEFAULT ''::text NOT NULL,
    trial_ends_at timestamp with time zone,
    stripe_customer_id text,
    stripe_subscription_id text,
    weather_label text DEFAULT ''::text NOT NULL,
    weather_lat double precision,
    weather_lon double precision,
    timezone text DEFAULT 'America/Los_Angeles'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    default_theme text DEFAULT 'device'::text NOT NULL,
    parent_id text,
    CONSTRAINT agencies_default_theme_check CHECK ((default_theme = ANY (ARRAY['light'::text, 'dark'::text, 'device'::text])))
);


--
-- Name: agency_coverage_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agency_coverage_config (
    agency_id text NOT NULL,
    min_ambulances integer,
    min_wheelchairs integer,
    min_per_ambulance integer,
    min_per_wheelchair integer
);


--
-- Name: agency_holiday_themes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agency_holiday_themes (
    agency_id text NOT NULL,
    enabled boolean DEFAULT true,
    christmas boolean DEFAULT true,
    thanksgiving boolean DEFAULT true,
    halloween boolean DEFAULT true,
    valentines boolean DEFAULT true,
    easter boolean DEFAULT true,
    memorial boolean DEFAULT true,
    independence boolean DEFAULT true
);


--
-- Name: agency_message_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agency_message_config (
    agency_id text NOT NULL,
    retention_days integer DEFAULT 0
);


--
-- Name: agency_safety_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agency_safety_messages (
    agency_id text NOT NULL,
    text text DEFAULT ''::text,
    level text DEFAULT 'INFO'::text,
    updated_by text DEFAULT ''::text,
    updated_at timestamp with time zone
);


--
-- Name: agency_weather; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agency_weather (
    agency_id text NOT NULL,
    temp integer,
    condition text DEFAULT ''::text NOT NULL,
    details text DEFAULT ''::text NOT NULL,
    wind_mph integer,
    aqi integer,
    aqi_label text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: agency_weather_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agency_weather_alerts (
    agency_id text NOT NULL,
    id text NOT NULL,
    event text DEFAULT ''::text NOT NULL,
    severity text DEFAULT ''::text NOT NULL,
    certainty text DEFAULT ''::text NOT NULL,
    headline text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    instruction text DEFAULT ''::text NOT NULL,
    sender_name text DEFAULT 'NWS'::text NOT NULL,
    message_type text DEFAULT ''::text NOT NULL,
    area_desc text DEFAULT ''::text NOT NULL,
    alert_references text[] DEFAULT '{}'::text[] NOT NULL,
    effective timestamp with time zone,
    expires timestamp with time zone,
    ends timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_counters (
    name text NOT NULL,
    value bigint NOT NULL
);


--
-- Name: app_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: emsboard_app_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.emsboard_app_data (
    id integer NOT NULL,
    data jsonb
);


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id integer NOT NULL,
    agency text DEFAULT ''::text,
    title text DEFAULT ''::text,
    date text DEFAULT ''::text,
    "time" text DEFAULT '09:00'::text,
    type text DEFAULT 'GENERAL'::text,
    notes text DEFAULT ''::text,
    source text DEFAULT 'local'::text,
    created_by text DEFAULT ''::text,
    updated_by text DEFAULT ''::text,
    updated_at text DEFAULT ''::text,
    agency_id text DEFAULT ''::text
);


--
-- Name: events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.events_id_seq OWNED BY public.events.id;


--
-- Name: fleet_check_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_check_items (
    id integer NOT NULL,
    agency text NOT NULL,
    section text NOT NULL,
    name text NOT NULL,
    sort integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    unit_type text DEFAULT ''::text NOT NULL,
    CONSTRAINT fleet_check_items_section_check CHECK ((section = ANY (ARRAY['VEHICLE'::text, 'EQUIPMENT'::text, 'SUPPLY'::text])))
);


--
-- Name: fleet_check_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fleet_check_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fleet_check_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fleet_check_items_id_seq OWNED BY public.fleet_check_items.id;


--
-- Name: fleet_check_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_check_results (
    id integer NOT NULL,
    check_id integer NOT NULL,
    section text NOT NULL,
    item text NOT NULL,
    status text NOT NULL
);


--
-- Name: fleet_check_results_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fleet_check_results_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fleet_check_results_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fleet_check_results_id_seq OWNED BY public.fleet_check_results.id;


--
-- Name: fleet_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_checks (
    id integer NOT NULL,
    agency text NOT NULL,
    unit text NOT NULL,
    check_date date NOT NULL,
    checked_by_id integer,
    checked_by text DEFAULT ''::text NOT NULL,
    odometer integer,
    fuel integer,
    notes text DEFAULT ''::text NOT NULL,
    problems integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fleet_checks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fleet_checks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fleet_checks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fleet_checks_id_seq OWNED BY public.fleet_checks.id;


--
-- Name: fleet_units; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_units (
    id integer NOT NULL,
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    unit_number text NOT NULL,
    type text DEFAULT 'AMBULANCE'::text,
    year text DEFAULT ''::text,
    make text DEFAULT ''::text,
    model text DEFAULT ''::text,
    vin text DEFAULT ''::text,
    plate text DEFAULT ''::text,
    station text DEFAULT 'Spokane'::text,
    odometer double precision DEFAULT 0,
    fuel double precision DEFAULT 100,
    last_service text DEFAULT ''::text,
    next_service_date text DEFAULT ''::text,
    next_service_miles double precision DEFAULT 0,
    maintenance_notes text DEFAULT ''::text,
    equipment jsonb DEFAULT '{}'::jsonb NOT NULL,
    supplies jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text DEFAULT ''::text,
    created_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: fto_phase_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fto_phase_status (
    agency_id text NOT NULL,
    trainee_id integer NOT NULL,
    book text NOT NULL,
    phase integer NOT NULL,
    due_date date,
    fto_signed_by text,
    fto_signed_at timestamp with time zone,
    sup_signed_by text,
    sup_signed_at timestamp with time zone
);


--
-- Name: fto_ratings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fto_ratings (
    record_id text NOT NULL,
    phase integer NOT NULL,
    grp integer NOT NULL,
    item integer NOT NULL,
    status text DEFAULT 'Not Started'::text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    rated_at text DEFAULT ''::text NOT NULL
);


--
-- Name: fto_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fto_records (
    id text NOT NULL,
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    type text DEFAULT 'emt'::text,
    trainee text NOT NULL,
    trainee_id integer,
    fto text DEFAULT ''::text,
    date text DEFAULT ''::text,
    notes text DEFAULT ''::text,
    updated_by text DEFAULT ''::text,
    updated_at timestamp with time zone
);


--
-- Name: incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incidents (
    id integer NOT NULL,
    agency text NOT NULL,
    title text NOT NULL,
    date text,
    "time" text,
    location text DEFAULT ''::text,
    type text DEFAULT 'Other'::text,
    severity text DEFAULT 'Low'::text,
    people_involved text DEFAULT ''::text,
    description text DEFAULT ''::text,
    actions_taken text DEFAULT ''::text,
    reporter text,
    reporter_id text,
    reporter_name text,
    status text DEFAULT 'New'::text,
    admin_notes text DEFAULT ''::text,
    assigned_to text DEFAULT ''::text,
    assigned_name text DEFAULT ''::text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone,
    resolved_at timestamp with time zone
);


--
-- Name: incidents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.incidents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: incidents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.incidents_id_seq OWNED BY public.incidents.id;


--
-- Name: message_reactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message_reactions (
    message_id integer NOT NULL,
    username text NOT NULL,
    emoji text NOT NULL
);


--
-- Name: messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messages (
    id integer NOT NULL,
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    from_user text NOT NULL,
    to_user text NOT NULL,
    body text DEFAULT ''::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_read boolean DEFAULT false,
    deleted boolean DEFAULT false,
    deleted_at timestamp with time zone,
    reply_to_id integer,
    reply_to_from text,
    reply_to_text text,
    forwarded boolean DEFAULT false,
    deleted_for text[] DEFAULT '{}'::text[] NOT NULL
);


--
-- Name: mfa_email_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mfa_email_codes (
    id integer NOT NULL,
    user_id integer NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: mfa_email_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mfa_email_codes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mfa_email_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mfa_email_codes_id_seq OWNED BY public.mfa_email_codes.id;


--
-- Name: mfa_recovery_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mfa_recovery_codes (
    id integer NOT NULL,
    user_id integer NOT NULL,
    code_hash text NOT NULL,
    used_at timestamp with time zone
);


--
-- Name: mfa_recovery_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mfa_recovery_codes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mfa_recovery_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mfa_recovery_codes_id_seq OWNED BY public.mfa_recovery_codes.id;


--
-- Name: mfa_trusted_devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mfa_trusted_devices (
    id integer NOT NULL,
    user_id integer NOT NULL,
    token_hash text NOT NULL,
    label text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    last_used_at timestamp with time zone
);


--
-- Name: mfa_trusted_devices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.mfa_trusted_devices_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: mfa_trusted_devices_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.mfa_trusted_devices_id_seq OWNED BY public.mfa_trusted_devices.id;


--
-- Name: notification_deleted; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_deleted (
    user_id integer NOT NULL,
    notification_id integer NOT NULL
);


--
-- Name: notification_read; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_read (
    user_id integer NOT NULL,
    notification_id integer NOT NULL
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id integer NOT NULL,
    agency_id text,
    type text NOT NULL,
    title text DEFAULT ''::text,
    body text DEFAULT ''::text,
    target text DEFAULT 'all'::text,
    target_user_id integer,
    related_id jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: parent_admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.parent_admins (
    user_id integer NOT NULL,
    parent_id text NOT NULL
);


--
-- Name: parent_companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.parent_companies (
    id text NOT NULL,
    name text NOT NULL,
    logo text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: passes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.passes (
    id integer NOT NULL,
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text,
    status text DEFAULT ''::text,
    source text DEFAULT ''::text,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: passes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.passes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: passes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.passes_id_seq OWNED BY public.passes.id;


--
-- Name: password_resets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_resets (
    id integer NOT NULL,
    user_id integer,
    ip text DEFAULT ''::text NOT NULL,
    code_hash text DEFAULT ''::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    sent boolean DEFAULT false NOT NULL,
    used_at timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: password_resets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.password_resets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: password_resets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.password_resets_id_seq OWNED BY public.password_resets.id;


--
-- Name: profile_post_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profile_post_likes (
    post_id integer NOT NULL,
    user_id integer NOT NULL
);


--
-- Name: profile_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profile_posts (
    id integer NOT NULL,
    profile_user_id integer NOT NULL,
    author_id integer,
    author_name text DEFAULT ''::text,
    author_username text DEFAULT ''::text,
    author_avatar text DEFAULT ''::text,
    body text DEFAULT ''::text,
    created_at bigint NOT NULL
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: security_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.security_settings (
    id integer NOT NULL,
    trust_days integer DEFAULT 30 NOT NULL,
    max_attempts integer DEFAULT 5 NOT NULL,
    lockout_minutes integer DEFAULT 10 NOT NULL,
    email_code_minutes integer DEFAULT 10 NOT NULL,
    recovery_code_count integer DEFAULT 10 NOT NULL,
    issuer text DEFAULT 'EMSBoard'::text NOT NULL,
    required boolean DEFAULT true NOT NULL,
    reset_enabled boolean DEFAULT true NOT NULL,
    reset_minutes integer DEFAULT 15 NOT NULL,
    reset_per_account_hour integer DEFAULT 3 NOT NULL,
    reset_per_ip_hour integer DEFAULT 10 NOT NULL,
    CONSTRAINT security_settings_id_check CHECK ((id = 1))
);


--
-- Name: seen_coverage_gaps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seen_coverage_gaps (
    gap_key text NOT NULL,
    seen_at timestamp with time zone DEFAULT now()
);


--
-- Name: seen_weather_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seen_weather_alerts (
    agency_id text NOT NULL,
    alert_id text NOT NULL,
    event text DEFAULT ''::text NOT NULL,
    severity text DEFAULT ''::text NOT NULL,
    certainty text DEFAULT ''::text NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: shift_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shift_requests (
    id integer NOT NULL,
    agency_id text NOT NULL,
    type text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    requester_id integer NOT NULL,
    requester_name text DEFAULT ''::text,
    peer_id integer,
    peer_name text DEFAULT ''::text,
    shift_id integer,
    peer_shift_id integer,
    start_date text DEFAULT ''::text,
    end_date text DEFAULT ''::text,
    reason text DEFAULT ''::text,
    peer_response text DEFAULT ''::text,
    decided_by text DEFAULT ''::text,
    decided_at timestamp with time zone,
    decision_note text DEFAULT ''::text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: shift_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shift_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shift_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shift_requests_id_seq OWNED BY public.shift_requests.id;


--
-- Name: shifts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shifts (
    id integer NOT NULL,
    agency text,
    unit text NOT NULL,
    "time" text,
    type text,
    date text,
    crew text,
    user_id integer,
    user_name text,
    user_role text,
    home_base text,
    avatar_color text,
    crew_role text,
    is_guest boolean DEFAULT false,
    guest_name text,
    shift_group text,
    crew_team text,
    location text,
    room text,
    status text,
    instructor text,
    attendees text,
    priority text,
    assigned_to text,
    notes text,
    description text,
    created_at timestamp with time zone DEFAULT now(),
    draft boolean DEFAULT false NOT NULL
);


--
-- Name: shifts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shifts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shifts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shifts_id_seq OWNED BY public.shifts.id;


--
-- Name: sync_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_state (
    name text NOT NULL,
    last_run timestamp with time zone
);


--
-- Name: training_cert_kinds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.training_cert_kinds (
    id integer NOT NULL,
    agency_id text NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: training_cert_kinds_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.training_cert_kinds_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: training_cert_kinds_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.training_cert_kinds_id_seq OWNED BY public.training_cert_kinds.id;


--
-- Name: training_cert_kinds_seeded; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.training_cert_kinds_seeded (
    agency_id text NOT NULL
);


--
-- Name: training_certs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.training_certs (
    id integer NOT NULL,
    agency_id text NOT NULL,
    user_id integer NOT NULL,
    kind text NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    number text DEFAULT ''::text NOT NULL,
    issued date,
    expires date,
    notes text DEFAULT ''::text NOT NULL,
    created_by integer,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: training_certs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.training_certs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: training_certs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.training_certs_id_seq OWNED BY public.training_certs.id;


--
-- Name: training_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.training_files (
    id integer NOT NULL,
    agency_id text NOT NULL,
    owner_type text NOT NULL,
    owner_id text NOT NULL,
    original_name text NOT NULL,
    stored_name text NOT NULL,
    mime text DEFAULT ''::text NOT NULL,
    size integer DEFAULT 0 NOT NULL,
    uploaded_by integer,
    uploaded_at timestamp with time zone DEFAULT now()
);


--
-- Name: training_files_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.training_files_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: training_files_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.training_files_id_seq OWNED BY public.training_files.id;


--
-- Name: training_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.training_settings (
    agency_id text NOT NULL,
    cert_warn_days integer DEFAULT 60 NOT NULL
);


--
-- Name: tv_displays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tv_displays (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agency_id text NOT NULL,
    name text NOT NULL,
    key_hash text NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen timestamp with time zone,
    revoked_at timestamp with time zone
);


--
-- Name: unit_statuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.unit_statuses (
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    unit_name text NOT NULL,
    status text DEFAULT 'AVAILABLE'::text,
    note text DEFAULT ''::text,
    updated_by text DEFAULT ''::text,
    updated_at timestamp with time zone
);


--
-- Name: user_agencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_agencies (
    user_id integer NOT NULL,
    agency_id text NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_mfa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_mfa (
    user_id integer NOT NULL,
    method text,
    secret_enc text,
    confirmed boolean DEFAULT false NOT NULL,
    pending_method text,
    pending_secret_enc text,
    last_step bigint DEFAULT 0 NOT NULL,
    failed_count integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    confirmed_at timestamp with time zone
);


--
-- Name: user_notification_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_notification_settings (
    user_id integer NOT NULL,
    email_enabled boolean DEFAULT true
);


--
-- Name: user_notification_type_prefs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_notification_type_prefs (
    user_id integer NOT NULL,
    notif_type text NOT NULL,
    enabled boolean DEFAULT true,
    email_enabled boolean DEFAULT true
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    username text,
    agency_id text,
    role text,
    status text,
    email text,
    password text,
    first_name text,
    last_name text,
    phone text,
    "position" text,
    shift text,
    home_base text,
    bio text,
    must_change_password boolean,
    privacy jsonb,
    extra jsonb DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT now(),
    employment_status text DEFAULT 'active'::text,
    employment_status_date text,
    employment_note text,
    avatar_color text,
    is_trainee boolean DEFAULT false NOT NULL,
    avatar_url text,
    cover_url text,
    theme text,
    is_fto boolean DEFAULT false NOT NULL,
    CONSTRAINT users_theme_check CHECK ((theme = ANY (ARRAY['light'::text, 'dark'::text, 'device'::text])))
);


--
-- Name: events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events ALTER COLUMN id SET DEFAULT nextval('public.events_id_seq'::regclass);


--
-- Name: fleet_check_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_check_items ALTER COLUMN id SET DEFAULT nextval('public.fleet_check_items_id_seq'::regclass);


--
-- Name: fleet_check_results id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_check_results ALTER COLUMN id SET DEFAULT nextval('public.fleet_check_results_id_seq'::regclass);


--
-- Name: fleet_checks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_checks ALTER COLUMN id SET DEFAULT nextval('public.fleet_checks_id_seq'::regclass);


--
-- Name: incidents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents ALTER COLUMN id SET DEFAULT nextval('public.incidents_id_seq'::regclass);


--
-- Name: mfa_email_codes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_email_codes ALTER COLUMN id SET DEFAULT nextval('public.mfa_email_codes_id_seq'::regclass);


--
-- Name: mfa_recovery_codes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_recovery_codes ALTER COLUMN id SET DEFAULT nextval('public.mfa_recovery_codes_id_seq'::regclass);


--
-- Name: mfa_trusted_devices id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_trusted_devices ALTER COLUMN id SET DEFAULT nextval('public.mfa_trusted_devices_id_seq'::regclass);


--
-- Name: passes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passes ALTER COLUMN id SET DEFAULT nextval('public.passes_id_seq'::regclass);


--
-- Name: password_resets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets ALTER COLUMN id SET DEFAULT nextval('public.password_resets_id_seq'::regclass);


--
-- Name: shift_requests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_requests ALTER COLUMN id SET DEFAULT nextval('public.shift_requests_id_seq'::regclass);


--
-- Name: shifts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shifts ALTER COLUMN id SET DEFAULT nextval('public.shifts_id_seq'::regclass);


--
-- Name: training_cert_kinds id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_cert_kinds ALTER COLUMN id SET DEFAULT nextval('public.training_cert_kinds_id_seq'::regclass);


--
-- Name: training_certs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_certs ALTER COLUMN id SET DEFAULT nextval('public.training_certs_id_seq'::regclass);


--
-- Name: training_files id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_files ALTER COLUMN id SET DEFAULT nextval('public.training_files_id_seq'::regclass);


--
-- Name: access_requests access_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_pkey PRIMARY KEY (id);


--
-- Name: agencies agencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agencies
    ADD CONSTRAINT agencies_pkey PRIMARY KEY (id);


--
-- Name: agency_coverage_config agency_coverage_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_coverage_config
    ADD CONSTRAINT agency_coverage_config_pkey PRIMARY KEY (agency_id);


--
-- Name: agency_holiday_themes agency_holiday_themes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_holiday_themes
    ADD CONSTRAINT agency_holiday_themes_pkey PRIMARY KEY (agency_id);


--
-- Name: agency_message_config agency_message_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_message_config
    ADD CONSTRAINT agency_message_config_pkey PRIMARY KEY (agency_id);


--
-- Name: agency_safety_messages agency_safety_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_safety_messages
    ADD CONSTRAINT agency_safety_messages_pkey PRIMARY KEY (agency_id);


--
-- Name: agency_weather_alerts agency_weather_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_weather_alerts
    ADD CONSTRAINT agency_weather_alerts_pkey PRIMARY KEY (agency_id, id);


--
-- Name: agency_weather agency_weather_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_weather
    ADD CONSTRAINT agency_weather_pkey PRIMARY KEY (agency_id);


--
-- Name: app_counters app_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_counters
    ADD CONSTRAINT app_counters_pkey PRIMARY KEY (name);


--
-- Name: emsboard_app_data app_data_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.emsboard_app_data
    ADD CONSTRAINT app_data_pkey PRIMARY KEY (id);


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (key);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: fleet_check_items fleet_check_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_check_items
    ADD CONSTRAINT fleet_check_items_pkey PRIMARY KEY (id);


--
-- Name: fleet_check_results fleet_check_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_check_results
    ADD CONSTRAINT fleet_check_results_pkey PRIMARY KEY (id);


--
-- Name: fleet_checks fleet_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_checks
    ADD CONSTRAINT fleet_checks_pkey PRIMARY KEY (id);


--
-- Name: fleet_units fleet_units_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_units
    ADD CONSTRAINT fleet_units_pkey PRIMARY KEY (id);


--
-- Name: fto_phase_status fto_phase_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_phase_status
    ADD CONSTRAINT fto_phase_status_pkey PRIMARY KEY (agency_id, trainee_id, book, phase);


--
-- Name: fto_ratings fto_ratings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_ratings
    ADD CONSTRAINT fto_ratings_pkey PRIMARY KEY (record_id, phase, grp, item);


--
-- Name: fto_records fto_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_records
    ADD CONSTRAINT fto_records_pkey PRIMARY KEY (id);


--
-- Name: incidents incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_pkey PRIMARY KEY (id);


--
-- Name: message_reactions message_reactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_pkey PRIMARY KEY (message_id, username);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: mfa_email_codes mfa_email_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_email_codes
    ADD CONSTRAINT mfa_email_codes_pkey PRIMARY KEY (id);


--
-- Name: mfa_recovery_codes mfa_recovery_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_recovery_codes
    ADD CONSTRAINT mfa_recovery_codes_pkey PRIMARY KEY (id);


--
-- Name: mfa_trusted_devices mfa_trusted_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_trusted_devices
    ADD CONSTRAINT mfa_trusted_devices_pkey PRIMARY KEY (id);


--
-- Name: mfa_trusted_devices mfa_trusted_devices_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mfa_trusted_devices
    ADD CONSTRAINT mfa_trusted_devices_token_hash_key UNIQUE (token_hash);


--
-- Name: notification_deleted notification_deleted_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_deleted
    ADD CONSTRAINT notification_deleted_pkey PRIMARY KEY (user_id, notification_id);


--
-- Name: notification_read notification_read_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_read
    ADD CONSTRAINT notification_read_pkey PRIMARY KEY (user_id, notification_id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: parent_admins parent_admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parent_admins
    ADD CONSTRAINT parent_admins_pkey PRIMARY KEY (user_id);


--
-- Name: parent_companies parent_companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parent_companies
    ADD CONSTRAINT parent_companies_pkey PRIMARY KEY (id);


--
-- Name: passes passes_agency_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passes
    ADD CONSTRAINT passes_agency_id_name_key UNIQUE (agency_id, name);


--
-- Name: passes passes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passes
    ADD CONSTRAINT passes_pkey PRIMARY KEY (id);


--
-- Name: password_resets password_resets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_pkey PRIMARY KEY (id);


--
-- Name: profile_post_likes profile_post_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profile_post_likes
    ADD CONSTRAINT profile_post_likes_pkey PRIMARY KEY (post_id, user_id);


--
-- Name: profile_posts profile_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profile_posts
    ADD CONSTRAINT profile_posts_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: security_settings security_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.security_settings
    ADD CONSTRAINT security_settings_pkey PRIMARY KEY (id);


--
-- Name: seen_coverage_gaps seen_coverage_gaps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seen_coverage_gaps
    ADD CONSTRAINT seen_coverage_gaps_pkey PRIMARY KEY (gap_key);


--
-- Name: seen_weather_alerts seen_weather_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seen_weather_alerts
    ADD CONSTRAINT seen_weather_alerts_pkey PRIMARY KEY (agency_id, alert_id);


--
-- Name: shift_requests shift_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shift_requests
    ADD CONSTRAINT shift_requests_pkey PRIMARY KEY (id);


--
-- Name: shifts shifts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shifts
    ADD CONSTRAINT shifts_pkey PRIMARY KEY (id);


--
-- Name: sync_state sync_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_state
    ADD CONSTRAINT sync_state_pkey PRIMARY KEY (name);


--
-- Name: training_cert_kinds training_cert_kinds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_cert_kinds
    ADD CONSTRAINT training_cert_kinds_pkey PRIMARY KEY (id);


--
-- Name: training_cert_kinds_seeded training_cert_kinds_seeded_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_cert_kinds_seeded
    ADD CONSTRAINT training_cert_kinds_seeded_pkey PRIMARY KEY (agency_id);


--
-- Name: training_certs training_certs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_certs
    ADD CONSTRAINT training_certs_pkey PRIMARY KEY (id);


--
-- Name: training_files training_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_files
    ADD CONSTRAINT training_files_pkey PRIMARY KEY (id);


--
-- Name: training_settings training_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.training_settings
    ADD CONSTRAINT training_settings_pkey PRIMARY KEY (agency_id);


--
-- Name: tv_displays tv_displays_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tv_displays
    ADD CONSTRAINT tv_displays_key_hash_key UNIQUE (key_hash);


--
-- Name: tv_displays tv_displays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tv_displays
    ADD CONSTRAINT tv_displays_pkey PRIMARY KEY (id);


--
-- Name: unit_statuses unit_statuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unit_statuses
    ADD CONSTRAINT unit_statuses_pkey PRIMARY KEY (agency_id, unit_name);


--
-- Name: user_agencies user_agencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_agencies
    ADD CONSTRAINT user_agencies_pkey PRIMARY KEY (user_id, agency_id);


--
-- Name: user_mfa user_mfa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_mfa
    ADD CONSTRAINT user_mfa_pkey PRIMARY KEY (user_id);


--
-- Name: user_notification_settings user_notification_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_notification_settings
    ADD CONSTRAINT user_notification_settings_pkey PRIMARY KEY (user_id);


--
-- Name: user_notification_type_prefs user_notification_type_prefs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_notification_type_prefs
    ADD CONSTRAINT user_notification_type_prefs_pkey PRIMARY KEY (user_id, notif_type);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_fleet_agency_unit; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_fleet_agency_unit ON public.fleet_units USING btree (agency_id, lower(unit_number));


--
-- Name: idx_fleet_check_items_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fleet_check_items_scope ON public.fleet_check_items USING btree (agency, unit_type);


--
-- Name: idx_fleet_checks_unit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fleet_checks_unit ON public.fleet_checks USING btree (agency, unit, check_date);


--
-- Name: idx_fto_records_agency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fto_records_agency ON public.fto_records USING btree (agency_id, lower(trainee));


--
-- Name: idx_messages_pair; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_pair ON public.messages USING btree (from_user, to_user);


--
-- Name: idx_messages_to_unread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_to_unread ON public.messages USING btree (to_user, is_read);


--
-- Name: idx_mfa_recovery_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mfa_recovery_user ON public.mfa_recovery_codes USING btree (user_id);


--
-- Name: idx_notif_agency_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notif_agency_created ON public.notifications USING btree (agency_id, created_at DESC);


--
-- Name: idx_password_resets_ip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_password_resets_ip ON public.password_resets USING btree (ip, created_at);


--
-- Name: idx_password_resets_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_password_resets_user ON public.password_resets USING btree (user_id, created_at);


--
-- Name: idx_profile_posts_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_profile_posts_user ON public.profile_posts USING btree (profile_user_id);


--
-- Name: idx_shifts_agency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shifts_agency ON public.shifts USING btree (agency);


--
-- Name: idx_shifts_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shifts_date ON public.shifts USING btree (date);


--
-- Name: idx_user_agencies_agency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_agencies_agency ON public.user_agencies USING btree (agency_id);


--
-- Name: idx_users_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_users_username ON public.users USING btree (lower(username));


--
-- Name: incidents_agency_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX incidents_agency_idx ON public.incidents USING btree (agency, created_at DESC);


--
-- Name: shift_requests_agency_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX shift_requests_agency_status ON public.shift_requests USING btree (agency_id, status);


--
-- Name: shift_requests_shift; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX shift_requests_shift ON public.shift_requests USING btree (shift_id);


--
-- Name: training_cert_kinds_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX training_cert_kinds_uq ON public.training_cert_kinds USING btree (agency_id, lower(name));


--
-- Name: training_certs_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX training_certs_user_idx ON public.training_certs USING btree (agency_id, user_id);


--
-- Name: training_files_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX training_files_owner_idx ON public.training_files USING btree (agency_id, owner_type, owner_id);


--
-- Name: tv_displays_agency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tv_displays_agency ON public.tv_displays USING btree (agency_id);


--
-- Name: agency_weather agency_weather_agency_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_weather
    ADD CONSTRAINT agency_weather_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES public.agencies(id) ON DELETE CASCADE;


--
-- Name: agency_weather_alerts agency_weather_alerts_agency_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agency_weather_alerts
    ADD CONSTRAINT agency_weather_alerts_agency_id_fkey FOREIGN KEY (agency_id) REFERENCES public.agencies(id) ON DELETE CASCADE;


--
-- Name: fleet_check_results fleet_check_results_check_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_check_results
    ADD CONSTRAINT fleet_check_results_check_id_fkey FOREIGN KEY (check_id) REFERENCES public.fleet_checks(id) ON DELETE CASCADE;


--
-- Name: fto_ratings fto_ratings_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_ratings
    ADD CONSTRAINT fto_ratings_record_id_fkey FOREIGN KEY (record_id) REFERENCES public.fto_records(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 9JCkRi5FzBp622pWsislagdJ6YF8q2MwqnzrgonBN2Z2pbXusutMR6fEj6IrAVF

