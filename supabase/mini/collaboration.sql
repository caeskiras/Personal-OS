-- Apply once after bot.sql. Only the two Edge Functions can call these procedures.
begin;
set local lock_timeout='5s';
set local search_path=personal_os_mini,pg_catalog;
alter table sessions add column handle text;
alter table reminders add column repeat_rule jsonb;
create table members (
  account bigint primary key, handle text, seen timestamptz not null default now()
);
create index members_handle on members(handle);
create table shared_items (
  id uuid primary key default gen_random_uuid(),
  owner_id bigint not null, peer_id bigint, owner_tag text, peer_tag text,
  kind text not null check(kind in ('task','slot')),
  title text, starts timestamptz, ends timestamptz,
  state text not null default 'pending' check(state in ('pending','active','done','closed')),
  created timestamptz not null default now(),
  check(owner_id<>peer_id)
);
create index shared_owner on shared_items(owner_id,created);
create index shared_peer on shared_items(peer_id,created);
alter table members enable row level security;
alter table shared_items enable row level security;
revoke all on members,shared_items from public,anon,authenticated,pos_bot_runtime,pos_mini_runtime;

-- All calendar writes and bookings use the same per-account transaction lock.
create function busy(who bigint, a timestamptz, b timestamptz, except_id uuid default null)
returns boolean language sql set search_path=pg_catalog,personal_os_mini as $$
 select exists(select from shared_items where kind='slot' and state in ('pending','active')
   and (owner_id=who or peer_id=who) and starts<b and ends>a and id is distinct from except_id)
 or exists(select from workspaces w cross join lateral jsonb_array_elements(
   case when jsonb_typeof(workspace->'meetings')='array' then workspace->'meetings' else '[]' end) m
   where w.telegram_id=who and m->>'status'='confirmed'
    and (m->>'start_at')::timestamptz<b and (m->>'end_at')::timestamptz>a)
$$;

create function new_slot(a timestamptz, minutes integer) returns uuid
language plpgsql security definer set search_path=pg_catalog,personal_os_mini as $$
declare me bigint:=nullif(current_setting('pos.account',true),'')::bigint;
 b timestamptz:=a+make_interval(mins=>minutes); result uuid;
begin
 if me is null or a is null or minutes is null or minutes not in (15,30,45,60,90,120)
    or a<=now() or a>now()+interval '1 year' then return null; end if;
 perform pg_advisory_xact_lock(me);
 if (select count(*) from shared_items where owner_id=me and created>now()-interval '1 day')>=40
   or busy(me,a,b) then return null; end if;
 insert into shared_items(owner_id,kind,starts,ends,owner_tag)
 values(me,'slot',a,b,(select handle from members where account=me)) returning id into result;
 return result;
end $$;

create function notice(who bigint, category text, item uuid) returns void language sql
set search_path=pg_catalog,personal_os_mini as $$
 insert into reminders(telegram_id,meeting_id,starts,due)
 values(who,'event:'||category||':'||item,now()+interval '1 day',now())
 on conflict do nothing
$$;

create function collaboration(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,personal_os_mini as $$
declare me bigint:=nullif(current_setting('pos.account',true),'')::bigint;
 tag text; target text; peer bigint; item shared_items%rowtype;
 key_id uuid:=(payload->>'key')::uuid; label text; result jsonb;
begin
 select handle into tag from sessions where telegram_id=me and token_hash=current_setting('pos.token',true)
  and not revoked and created_at>now()-interval '1 hour';
 if not found then return null; end if;
 if op='register' then
   insert into members(account,handle) values(me,tag)
   on conflict(account) do update set handle=excluded.handle,seen=now();
   return '{}'::jsonb;
 end if;
 if op='list' then
   select coalesce(jsonb_agg(jsonb_build_object('key',s.id,'kind',s.kind,'title',s.title,
     'state',s.state,'mine',s.owner_id=me,'other',case when s.owner_id=me then s.peer_tag else s.owner_tag end,
     'starts',s.starts,'ends',s.ends) order by s.created desc),'[]') into result
   from shared_items s where s.state<>'closed'
     and (s.kind='task' or s.ends>now()-interval '30 days')
     and (s.kind<>'task' or s.state<>'pending' or s.created>now()-interval '7 days')
     and (s.owner_id=me or (s.peer_id=me and (s.state<>'pending' or s.peer_tag=tag))
       or (s.id=key_id and s.state='pending' and s.peer_id is null
          and ((s.kind='slot' and s.starts>now()) or s.peer_tag=tag)));
   return result;
 end if;
 if op='invite' then
   perform pg_advisory_xact_lock(me);
   target:=lower(payload->>'handle');
   label:=trim(payload->>'title');
   if tag is null or target is null or target !~ '^[a-z0-9_]{4,32}$' or target=tag or label is null
      or length(label) not between 1 and 150 or
      (select count(*) from shared_items where owner_id=me and created>now()-interval '1 day')>=20
      then return null; end if;
   select account into peer from members where handle=target and account<>me and seen>now()-interval '30 days'
     order by seen desc limit 1;
   insert into shared_items(owner_id,peer_id,owner_tag,peer_tag,kind,title)
     values(me,peer,tag,target,'task',label) returning id into key_id;
   if peer is not null then perform notice(peer,'invite',key_id); end if;
   return jsonb_build_object('key',key_id);
 end if;
 select * into item from shared_items where id=key_id and state<>'closed' for update;
 if not found then return null; end if;
 if op='accept' and item.state='pending' and item.owner_id<>me then
   if item.kind='slot' then
     perform pg_advisory_xact_lock(least(me,item.owner_id));
     perform pg_advisory_xact_lock(greatest(me,item.owner_id));
     if item.starts<=now() or busy(me,item.starts,item.ends) or busy(item.owner_id,item.starts,item.ends,key_id)
       then return null; end if;
     insert into reminders(telegram_id,meeting_id,starts,due)
       select u,'slot:'||key_id,item.starts,item.starts-interval '15 minutes'
       from unnest(array[me,item.owner_id]) u where item.starts>now()+interval '15 minutes';
   elsif tag is null or item.peer_tag<>tag or (item.peer_id is not null and item.peer_id<>me)
      or item.created<=now()-interval '7 days' then return null;
   end if;
   update shared_items set peer_id=me,peer_tag=tag,state='active' where id=key_id;
   perform notice(item.owner_id,case when item.kind='slot' then 'booked' else 'accepted' end,key_id);
 elsif op='close' and (item.owner_id=me or item.peer_id=me or
      (item.kind='task' and item.peer_id is null and item.peer_tag=tag)) then
   update shared_items set state='closed',title=null where id=key_id;
   delete from reminders where meeting_id in ('slot:'||key_id,'event:invite:'||key_id,
     'event:booked:'||key_id,'event:accepted:'||key_id);
   if item.state='active' or item.owner_id<>me then
     perform notice(case when item.owner_id=me then item.peer_id else item.owner_id end,
       case when item.kind='slot' then 'cancelled' else 'closed' end,key_id);
   end if;
 elsif op in ('done','reopen') and item.kind='task' and (item.owner_id=me or item.peer_id=me)
      and item.state=(case when op='done' then 'active' else 'done' end) then
   update shared_items set state=case when op='done' then 'done' else 'active' end where id=key_id;
 else return null;
 end if;
 return jsonb_build_object('key',key_id);
end $$;

-- Existing workspace clients cannot overwrite or double-book shared slots.
create function slot_conflict(data jsonb) returns boolean language sql security definer
set search_path=pg_catalog,personal_os_mini as $$
 select exists(select from shared_items s cross join lateral jsonb_array_elements(
   case when jsonb_typeof(data->'meetings')='array' then data->'meetings' else '[]' end) m
   where s.kind='slot' and s.state in ('pending','active') and s.ends>now()
   and nullif(current_setting('pos.account',true),'')::bigint in (s.owner_id,s.peer_id)
   and m->>'status'='confirmed' and (m->>'start_at')::timestamptz<s.ends and (m->>'end_at')::timestamptz>s.starts)
$$;

-- Schedule in local wall time so recurring alerts follow daylight saving changes.
create function next_habit(rule jsonb, after_time timestamptz)
returns timestamptz language sql stable set search_path=pg_catalog as $$
 select min(alarm) from (
   select day, (day+(rule->>'time')::time) at time zone (rule->>'zone') as alarm
   from (select (after_time at time zone (rule->>'zone'))::date + i as day from generate_series(0,35) i) dates
 ) alarms where alarm>after_time and rule->'days' @> to_jsonb(extract(isodow from day)::int)
   and not (rule->'skip' ? to_char(day,'YYYY-MM-DD'))
$$;
revoke all on function busy(bigint,timestamptz,timestamptz,uuid),new_slot(timestamptz,integer),
  notice(bigint,text,uuid),collaboration(text,jsonb),slot_conflict(jsonb),next_habit(jsonb,timestamptz)
  from public,anon,authenticated;
grant execute on function collaboration(text,jsonb),slot_conflict(jsonb) to pos_mini_runtime;
grant execute on function new_slot(timestamptz,integer),next_habit(jsonb,timestamptz)
  to pos_mini_runtime,pos_bot_runtime;
commit;
