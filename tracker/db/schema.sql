-- Spark tracker (V3), Cloudflare D1 (SQLite).
--   npx wrangler d1 execute spark-tracker --remote --file tracker/db/schema.sql
-- Collection writes raw items and finance snapshots; processing writes noise flags, themes, scores and reports.
-- Dates are ISO 8601 text, JSON columns are text.

create table if not exists projects (
  slug text primary key,          -- 01Resolved slug
  name text not null,
  ticker text not null,
  mint text not null,
  x_account text not null,
  team_accounts text not null default '[]', -- JSON array
  telegram text,
  active integer not null default 1
);

-- Everything collected, as it came, one row per source item (post, Telegram message, transaction)
create table if not exists raw_items (
  id integer primary key autoincrement,
  project text not null references projects (slug),
  source text not null check (source in ('x', 'x_team', 'grok', 'telegram', 'helius')),
  external_id text not null,      -- post id, message id, signature
  url text,
  author text,
  posted_at text not null,
  text text,
  payload text not null,          -- JSON
  collected_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- Processing
  is_noise integer,               -- duplicate, spam, shill, empty
  theme text check (theme in ('governance', 'treasury', 'product', 'team', 'community')),
  importance integer check (importance between 0 and 100),
  unique (source, external_id)
);
create index if not exists raw_items_project_time on raw_items (project, posted_at desc);

-- 01Resolved figures, one row per project per run (hourly), so trends can be computed later
create table if not exists finance_snapshots (
  id integer primary key autoincrement,
  project text not null references projects (slug),
  taken_at text not null,
  price_usd real,
  nav_usd real,
  nav_per_share real,
  price_to_nav_pct real,
  holders integer,
  top5_pct real,
  runway_min_months real,
  runway_max_months real,
  data text not null              -- JSON: the full reading, including votes, revenue and unlocks
);
create index if not exists finance_snapshots_project_time on finance_snapshots (project, taken_at desc);

-- Generated summaries. Each sentence keeps the ids of the items it comes from.
create table if not exists reports (
  id integer primary key autoincrement,
  kind text not null check (kind in ('weekly', 'alert')),
  project text references projects (slug), -- null for the portfolio-wide part
  period_start text not null,
  period_end text not null,
  body text not null,             -- JSON: [{ text, theme, sources: [raw_item id | snapshot id] }]
  model text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_by text                -- set when Mathis has read it
);
