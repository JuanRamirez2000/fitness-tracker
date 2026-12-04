-- Daily nutrition from MacroFactor, by way of Apple Health and a daily iOS Shortcut that POSTs
-- each day's totals to /api/nutrition/ingest (docs/nutrition-shortcut.md). One row per local day
-- in profiles.timezone; a re-sent day overwrites its row. received_at is when the day first
-- arrived, updated_at when it was last overwritten.
-- New fields (fiber, sugar, sodium, water) get their own nullable column in a later migration,
-- like 019: typed, checked, and readable by the charts without jsonb casts.
create table if not exists daily_nutrition (
  user_id uuid not null references profiles(id) on delete cascade,
  local_date date not null,
  calories numeric(7,1) not null check (calories >= 0),
  protein_g numeric(6,1) check (protein_g >= 0),
  carbs_g numeric(6,1) check (carbs_g >= 0),
  fat_g numeric(6,1) check (fat_g >= 0),
  source text not null default 'apple_health',
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, local_date)
);

-- Daily targets, set in Settings. Each change adds a row effective from that day, so a past day
-- is judged against the target it had (lib/nutrition/status.ts).
create table if not exists nutrition_targets (
  user_id uuid not null references profiles(id) on delete cascade,
  effective_from date not null,
  calories numeric(7,1) not null check (calories > 0),
  protein_g numeric(6,1) check (protein_g >= 0),
  carbs_g numeric(6,1) check (carbs_g >= 0),
  fat_g numeric(6,1) check (fat_g >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, effective_from)
);
