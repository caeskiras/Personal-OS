-- Schedule and deliver only opt-in reminders. No meeting titles, phone numbers or guest names.
begin;
set local lock_timeout = '4s';
create role pos_bot_runtime nologin noinherit;
grant pos_bot_runtime to postgres;
grant usage on schema personal_os_mini to pos_bot_runtime;
create table personal_os_mini.reminders (
  telegram_id bigint not null,
  meeting_id text not null,
  starts timestamptz not null,
  due timestamptz not null,
  sent boolean not null default false,
  attempts int not null default 0,
  primary key (telegram_id,meeting_id)
);
create index pos_due on personal_os_mini.reminders(due) where not sent;
create table personal_os_mini.ticks (
  nonce uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table personal_os_mini.bot_state (
  id boolean primary key default true check(id),
  version text not null default '',
  status text not null default 'waiting',
  last_tick timestamptz
);
insert into personal_os_mini.bot_state default values;
create table personal_os_mini.bot_updates (
  update_id bigint primary key,
  seen_at timestamptz not null default now()
);
create table personal_os_mini.muted (telegram_id bigint primary key);
revoke all on all tables in schema personal_os_mini from public, anon, authenticated;
grant select,insert,update,delete on personal_os_mini.reminders to pos_mini_runtime;
grant select,update,delete on personal_os_mini.reminders to pos_bot_runtime;
grant select,delete on personal_os_mini.ticks to pos_bot_runtime;
grant select,update on personal_os_mini.bot_state to pos_bot_runtime;
grant select,insert,delete on personal_os_mini.bot_updates, personal_os_mini.muted to pos_bot_runtime;
grant select on personal_os_mini.bot_state to pos_mini_runtime;
alter table personal_os_mini.reminders enable row level security;
create policy pos_own_reminders on personal_os_mini.reminders to pos_mini_runtime
  using (telegram_id = nullif(current_setting('pos.account',true),'')::bigint)
  with check (telegram_id = nullif(current_setting('pos.account',true),'')::bigint);
create policy pos_deliver on personal_os_mini.reminders to pos_bot_runtime using (true);
alter table personal_os_mini.ticks enable row level security;
create policy pos_worker on personal_os_mini.ticks to pos_bot_runtime using (true);
alter table personal_os_mini.bot_state enable row level security;
create policy pos_worker on personal_os_mini.bot_state to pos_bot_runtime using (true);
alter table personal_os_mini.bot_updates enable row level security;
create policy pos_worker on personal_os_mini.bot_updates to pos_bot_runtime using (true);
alter table personal_os_mini.muted enable row level security;
create policy pos_worker on personal_os_mini.muted to pos_bot_runtime using (true);
create policy pos_status on personal_os_mini.bot_state for select to pos_mini_runtime using (true);
commit;
