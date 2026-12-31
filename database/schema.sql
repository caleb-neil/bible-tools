CREATE TABLE public.lineage_entries (
    id integer NOT NULL,
    source_id integer,
    parent_id integer,
    child_id integer,
    sort_order integer
);

CREATE TABLE public.people (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    data jsonb DEFAULT '{}'::jsonb
);

CREATE TABLE public.sources (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    description text
);

-- Auto-incrementing ids

CREATE SEQUENCE public.lineage_entries_id_seq AS integer OWNED BY public.lineage_entries.id;
CREATE SEQUENCE public.people_id_seq AS integer OWNED BY public.people.id;
CREATE SEQUENCE public.sources_id_seq AS integer OWNED BY public.sources.id;

ALTER TABLE public.lineage_entries ALTER COLUMN id SET DEFAULT nextval('public.lineage_entries_id_seq'::regclass);
ALTER TABLE public.people ALTER COLUMN id SET DEFAULT nextval('public.people_id_seq'::regclass);
ALTER TABLE public.sources ALTER COLUMN id SET DEFAULT nextval('public.sources_id_seq'::regclass);

-- Keys

ALTER TABLE public.people ADD CONSTRAINT people_pkey PRIMARY KEY (id);
ALTER TABLE public.sources ADD CONSTRAINT sources_pkey PRIMARY KEY (id);
ALTER TABLE public.lineage_entries
    ADD CONSTRAINT lineage_entries_pkey PRIMARY KEY (id),
    -- input.py's ON CONFLICT depends on this one
    ADD CONSTRAINT lineage_entries_source_id_parent_id_child_id_key UNIQUE (source_id, parent_id, child_id),
    ADD CONSTRAINT lineage_entries_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.sources(id) ON DELETE CASCADE,
    ADD CONSTRAINT lineage_entries_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.people(id),
    ADD CONSTRAINT lineage_entries_child_id_fkey FOREIGN KEY (child_id) REFERENCES public.people(id);

-- Indexes

CREATE INDEX idx_lineage_parent ON public.lineage_entries USING btree (parent_id);
CREATE INDEX idx_lineage_source ON public.lineage_entries USING btree (source_id);
CREATE INDEX idx_people_name ON public.people USING btree (name);
