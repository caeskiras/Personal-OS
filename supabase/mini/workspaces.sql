begin;
create schema personal_os_mini;
revoke all on schema personal_os_mini from public, anon, authenticated;
create table personal_os_mini.workspaces (
  telegram_id bigint primary key check (telegram_id > 0),
  revision integer not null default 1 check (revision > 0),
  workspace jsonb not null check (jsonb_typeof(workspace) = 'object'),
  updated_at timestamptz not null default now()
);
alter table personal_os_mini.workspaces enable row level security;
revoke all on personal_os_mini.workspaces from public, anon, authenticated;
commit;
