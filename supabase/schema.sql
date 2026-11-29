-- VoiceKhata cloud sync schema (run once in the Supabase SQL editor).
-- Only the server (service-role key) touches these tables; RLS is on with no
-- policies, so the public anon key can read nothing.

create table if not exists vk_workspaces (
  id          text primary key,
  secret_hash text not null,
  name        text,
  created_at  timestamptz not null default now()
);

create table if not exists vk_records (
  workspace_id text   not null references vk_workspaces(id) on delete cascade,
  kind         text   not null,          -- product | retailer | order | payment | visit | user | alias | distributor
  id           text   not null,
  data         jsonb  not null,
  updated_at   bigint not null,          -- client edit time (ms), for last-write-wins
  synced_at    bigint not null,          -- server receive time (ms), for incremental pulls
  primary key (workspace_id, kind, id)
);

create index if not exists vk_records_pull on vk_records (workspace_id, synced_at);

alter table vk_workspaces enable row level security;
alter table vk_records    enable row level security;
