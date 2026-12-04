-- Spark tracker (V3). Run once in the Supabase SQL editor.
-- Collection writes raw items and finance snapshots; processing writes scores and reports.

create table projects (
  slug text primary key,          -- 01Resolved slug
  name text not null,
  ticker text not null,
  mint text not null,
  x_account text not null,
  team_accounts text[] not null default '{}',
  telegram text,
  active boolean not null default true
);

-- Everything collected, as it came, one row per source item (tweet, Telegram message, transaction)
create table raw_items (
  id bigint generated always as identity primary key,
  project text not null references projects (slug),
  source text not null check (source in ('x', 'x_team', 'grok', 'telegram', 'helius')),
  external_id text not null,      -- tweet id, message id, signature
  url text,
  author text,
  posted_at timestamptz not null,
  text text,
  payload jsonb not null,
  collected_at timestamptz not null default now(),
  -- Processing
  is_noise boolean,               -- duplicate, spam, shill, empty
  theme text check (theme in ('governance', 'treasury', 'product', 'team', 'community')),
  importance smallint check (importance between 0 and 100),
  unique (source, external_id)
);
create index raw_items_project_time on raw_items (project, posted_at desc);

-- 01Resolved figures, one row per project per run (hourly), so trends can be computed later
create table finance_snapshots (
  id bigint generated always as identity primary key,
  project text not null references projects (slug),
  taken_at timestamptz not null default now(),
  price_usd numeric,
  nav_usd numeric,
  nav_per_share numeric,
  price_to_nav_pct numeric,
  holders integer,
  top5_pct numeric,
  runway_min_months numeric,
  runway_max_months numeric,
  data jsonb not null             -- the full reading, including votes, revenue and unlocks
);
create index finance_snapshots_project_time on finance_snapshots (project, taken_at desc);

-- Generated summaries. Each sentence keeps the ids of the items it comes from.
create table reports (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('weekly', 'alert')),
  project text references projects (slug), -- null for the portfolio-wide part
  period_start timestamptz not null,
  period_end timestamptz not null,
  body jsonb not null,            -- [{ text, theme, sources: [raw_item id | snapshot id] }]
  model text,
  created_at timestamptz not null default now(),
  reviewed_by text                -- set when Mathis has read it
);

-- Reads go through the API with the service key only
alter table projects enable row level security;
alter table raw_items enable row level security;
alter table finance_snapshots enable row level security;
alter table reports enable row level security;
