--
-- PostgreSQL database dump
--

\restrict tUgc04bQcWg7exe6gUCJ19EqhJZkfwwJrpVZWu22DKCgGV0uMFzImlHPIqo4xDV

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
    created_at timestamp with time zone DEFAULT now() NOT NULL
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
-- Name: employee_certs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_certs (
    employee_id integer NOT NULL,
    "position" integer NOT NULL,
    cert_type text DEFAULT ''::text,
    expiry text DEFAULT ''::text
);


--
-- Name: employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees (
    id integer NOT NULL,
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    name text NOT NULL,
    phone text DEFAULT ''::text,
    email text DEFAULT ''::text,
    role text DEFAULT 'EMT'::text,
    station text DEFAULT ''::text,
    hire_date text DEFAULT ''::text,
    status text DEFAULT 'Active'::text,
    notes text DEFAULT ''::text
);


--
-- Name: emsboard_app_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.emsboard_app_data (
    id integer NOT NULL,
    data jsonb
);


--
-- Name: emsboard_app_data_bak_premsgpurge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.emsboard_app_data_bak_premsgpurge (
    id integer,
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
    station text DEFAULT ''::text,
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
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text DEFAULT ''::text,
    updated_by text DEFAULT ''::text,
    updated_at timestamp with time zone
);


--
-- Name: fto_supervisor_deleted; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fto_supervisor_deleted (
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    name text NOT NULL
);


--
-- Name: fto_supervisor_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fto_supervisor_notes (
    agency_id text NOT NULL,
    notes text DEFAULT ''::text NOT NULL
);


--
-- Name: fto_supervisor_trainees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fto_supervisor_trainees (
    id integer NOT NULL,
    agency_id text DEFAULT '__AGENCY_ID__'::text NOT NULL,
    name text NOT NULL,
    start_date text DEFAULT ''::text,
    phase integer DEFAULT 1,
    progress double precision DEFAULT 0,
    notes text DEFAULT ''::text,
    fto text DEFAULT ''::text,
    updated_at timestamp with time zone
);


--
-- Name: fto_supervisor_trainees_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.fto_supervisor_trainees_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fto_supervisor_trainees_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.fto_supervisor_trainees_id_seq OWNED BY public.fto_supervisor_trainees.id;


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
    created_at timestamp with time zone DEFAULT now()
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
    permissions jsonb,
    privacy jsonb,
    extra jsonb DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT now(),
    employment_status text DEFAULT 'active'::text,
    employment_status_date text,
    employment_note text,
    avatar_color text,
    is_trainee boolean DEFAULT false NOT NULL,
    avatar_url text,
    cover_url text
);


--
-- Name: events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events ALTER COLUMN id SET DEFAULT nextval('public.events_id_seq'::regclass);


--
-- Name: fto_supervisor_trainees id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_supervisor_trainees ALTER COLUMN id SET DEFAULT nextval('public.fto_supervisor_trainees_id_seq'::regclass);


--
-- Name: passes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.passes ALTER COLUMN id SET DEFAULT nextval('public.passes_id_seq'::regclass);


--
-- Name: shifts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shifts ALTER COLUMN id SET DEFAULT nextval('public.shifts_id_seq'::regclass);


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
-- Name: employee_certs employee_certs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_certs
    ADD CONSTRAINT employee_certs_pkey PRIMARY KEY (employee_id, "position");


--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: fleet_units fleet_units_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_units
    ADD CONSTRAINT fleet_units_pkey PRIMARY KEY (id);


--
-- Name: fto_records fto_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_records
    ADD CONSTRAINT fto_records_pkey PRIMARY KEY (id);


--
-- Name: fto_supervisor_deleted fto_supervisor_deleted_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_supervisor_deleted
    ADD CONSTRAINT fto_supervisor_deleted_pkey PRIMARY KEY (agency_id, name);


--
-- Name: fto_supervisor_notes fto_supervisor_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_supervisor_notes
    ADD CONSTRAINT fto_supervisor_notes_pkey PRIMARY KEY (agency_id);


--
-- Name: fto_supervisor_trainees fto_supervisor_trainees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fto_supervisor_trainees
    ADD CONSTRAINT fto_supervisor_trainees_pkey PRIMARY KEY (id);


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
-- Name: unit_statuses unit_statuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unit_statuses
    ADD CONSTRAINT unit_statuses_pkey PRIMARY KEY (agency_id, unit_name);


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
-- Name: idx_fto_records_agency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fto_records_agency ON public.fto_records USING btree (agency_id, lower(trainee));


--
-- Name: idx_fto_sup_agency_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_fto_sup_agency_name ON public.fto_supervisor_trainees USING btree (agency_id, lower(name));


--
-- Name: idx_messages_pair; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_pair ON public.messages USING btree (from_user, to_user);


--
-- Name: idx_messages_to_unread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_to_unread ON public.messages USING btree (to_user, is_read);


--
-- Name: idx_notif_agency_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notif_agency_created ON public.notifications USING btree (agency_id, created_at DESC);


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
-- Name: idx_users_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_users_username ON public.users USING btree (lower(username));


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
-- PostgreSQL database dump complete
--

\unrestrict tUgc04bQcWg7exe6gUCJ19EqhJZkfwwJrpVZWu22DKCgGV0uMFzImlHPIqo4xDV

--
-- v2: themes and TV displays
--
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS theme text CHECK (theme IN ('light','dark','device'));
ALTER TABLE public.agencies ADD COLUMN IF NOT EXISTS default_theme text NOT NULL DEFAULT 'device' CHECK (default_theme IN ('light','dark','device'));
CREATE TABLE IF NOT EXISTS public.tv_displays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL,
  name text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS tv_displays_agency ON public.tv_displays(agency_id);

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
