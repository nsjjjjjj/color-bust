-- Everything lives in its own schema, which Supabase does not expose over its
-- public REST API. Row level security without policies is the second lock: only
-- the game server's database user gets in.
create schema if not exists game;
revoke all on schema game from anon, authenticated;

create table if not exists game.players (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  progress json,
  created_at timestamptz not null default now()
);

-- json, not jsonb: a run is replayed and compared, so its key order must survive.
create table if not exists game.runs (
  player_id uuid not null references game.players (id) on delete cascade,
  mode text not null check (mode in ('standard', 'endless')),
  revision integer not null check (revision >= 1),
  operation_id text not null,
  snapshot json not null,
  score bigint not null check (score >= 0),
  ante integer not null check (ante >= 1),
  status text not null check (status in ('active', 'won', 'lost', 'abandoned')),
  ruleset_version integer not null,
  updated_at timestamptz not null default now(),
  primary key (player_id, mode)
);

create table if not exists game.rankings (
  player_id uuid not null references game.players (id) on delete cascade,
  mode text not null check (mode in ('standard', 'endless')),
  ruleset_version integer not null,
  score bigint not null check (score >= 0),
  ante integer not null check (ante >= 1),
  updated_at timestamptz not null default now(),
  primary key (player_id, mode)
);
create index if not exists rankings_order on game.rankings (mode, ruleset_version, score desc);

create table if not exists game.reviews (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references game.players (id) on delete cascade,
  operation_id text not null,
  message text not null check (char_length(message) between 2 and 300),
  rating integer not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  unique (player_id, operation_id)
);
create index if not exists reviews_newest on game.reviews (created_at desc);

-- Request counters. Keys are hashes, so no address or nickname is stored.
create table if not exists game.throttle (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 1
);

alter table game.players enable row level security;
alter table game.runs enable row level security;
alter table game.rankings enable row level security;
alter table game.reviews enable row level security;
alter table game.throttle enable row level security;
