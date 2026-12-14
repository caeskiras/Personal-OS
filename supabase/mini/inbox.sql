-- Apply after collaboration.sql and cron.sql. Invites never require a live recipient session.
begin;
set local lock_timeout='5s';
set local search_path=personal_os_mini,pg_catalog;

alter table reminders add column lease_until timestamptz;
-- Wake the existing worker on commit. Scheduled ticks remain the fallback.
create or replace function notice(who bigint, category text, item uuid) returns void
language plpgsql set search_path=pg_catalog,personal_os_mini as $$
begin
 insert into reminders(telegram_id,meeting_id,starts,due)
 values(who,'event:'||category||':'||item,now()+interval '1 day',now())
 on conflict do nothing;
 if found then
   begin
     perform personal_os_mini.tick();
   exception when others then
     raise warning 'Scheduled worker will retry the notice';
   end;
 end if;
end $$;

-- Only the webhook role may register the sender of a verified private command.
create function register_chat(tag text) returns void
language plpgsql security definer set search_path=pg_catalog,personal_os_mini as $$
declare me bigint:=nullif(current_setting('pos.account',true),'')::bigint;
begin
 if me is null or me<=0 or (tag is not null and tag !~ '^[a-z0-9_]{4,32}$') then return; end if;
 insert into members(account,handle) values(me,tag)
 on conflict(account) do update set handle=excluded.handle,seen=now();
end $$;
revoke all on function register_chat(text) from public,anon,authenticated,pos_mini_runtime;
grant execute on function register_chat(text) to pos_bot_runtime;

create function connect_invites() returns trigger
language plpgsql security definer set search_path=pg_catalog,personal_os_mini as $$
declare item uuid;
begin
 if new.handle is null then return new; end if;
 for item in
   update shared_items set peer_id=new.account
   where kind='task' and state='pending' and peer_id is null and peer_tag=new.handle
     and owner_id<>new.account and created>now()-interval '7 days'
   returning id
 loop
   perform notice(new.account,'invite',item);
 end loop;
 return new;
end $$;
revoke all on function connect_invites() from public,anon,authenticated,pos_mini_runtime,pos_bot_runtime;
create trigger pos_connect_invites after insert or update on members
 for each row execute function connect_invites();

create function confirm_participant() returns trigger
language plpgsql security definer set search_path=pg_catalog,personal_os_mini as $$
begin
 if old.state='pending' and new.state='active' then
   if new.kind='slot' then
     perform notice(new.peer_id,'confirmed',new.id);
   else
     delete from reminders where meeting_id='event:invite:'||new.id and telegram_id=new.peer_id;
   end if;
 elsif new.kind='slot' and new.state='closed' then
   delete from reminders where meeting_id='event:confirmed:'||new.id and telegram_id=new.peer_id;
 end if;
 return new;
end $$;
revoke all on function confirm_participant() from public,anon,authenticated,pos_mini_runtime,pos_bot_runtime;
create trigger pos_confirm_participant after update of state on shared_items
 for each row execute function confirm_participant();

-- Recover outstanding invitations for a unique verified handle. Leave accepted,
-- expired, declined and already bound rows alone. No replay of historical messages.
update shared_items s set peer_id=m.account from members m
 where s.kind='task' and s.state='pending' and s.peer_id is null and s.peer_tag=m.handle
   and s.owner_id<>m.account and s.created>now()-interval '7 days'
   and m.seen>now()-interval '30 days'
   and not exists(select from members x where x.handle=m.handle and x.account<>m.account);
commit;
