-- Apply once after workspaces.sql. All existing workspace rows are kept.
begin;
set local lock_timeout = '4s';
create role pos_mini_runtime nologin noinherit;
grant pos_mini_runtime to postgres;
grant usage on schema personal_os_mini to pos_mini_runtime;
grant select, insert, update on personal_os_mini.workspaces to pos_mini_runtime;
alter table personal_os_mini.workspaces enable row level security;
create policy pos_own_workspace on personal_os_mini.workspaces for all to pos_mini_runtime
  using (telegram_id = nullif(current_setting('pos.account', true), '')::bigint)
  with check (telegram_id = nullif(current_setting('pos.account', true), '')::bigint);

create table personal_os_mini.sessions (
  token_hash text primary key,
  launch_hash text unique not null,
  telegram_id bigint not null check (telegram_id > 0),
  created_at timestamptz not null default now(),
  revoked boolean not null default false,
  minute timestamptz not null default date_trunc('minute',now()),
  requests int not null default 1
);
create index pos_session_age on personal_os_mini.sessions(created_at);
create index pos_session_owner on personal_os_mini.sessions(telegram_id,created_at);
revoke all on personal_os_mini.sessions from public, anon, authenticated;
grant select, insert, update, delete on personal_os_mini.sessions to pos_mini_runtime;
alter table personal_os_mini.sessions enable row level security;
create policy pos_session_lookup on personal_os_mini.sessions for select to pos_mini_runtime
  using (token_hash = current_setting('pos.token',true)
    or telegram_id = nullif(current_setting('pos.account',true),'')::bigint
    or created_at < now() - interval '1 hour');
create policy pos_session_create on personal_os_mini.sessions for insert to pos_mini_runtime
  with check (telegram_id = nullif(current_setting('pos.account',true),'')::bigint
    and token_hash = current_setting('pos.token',true));
create policy pos_session_update on personal_os_mini.sessions for update to pos_mini_runtime
  using (token_hash = current_setting('pos.token',true)
    or telegram_id = nullif(current_setting('pos.account',true),'')::bigint);
create policy pos_session_gc on personal_os_mini.sessions for delete to pos_mini_runtime
  using (created_at < now() - interval '1 hour');
commit;
