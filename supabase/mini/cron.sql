-- A single-use random tick authorizes a scheduler call. No API credentials in the job.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create function personal_os_mini.tick() returns void
language plpgsql security invoker set search_path = '' as $$
declare ticket uuid;
begin
  delete from personal_os_mini.ticks where created_at < now() - interval '3 minutes';
  insert into personal_os_mini.ticks default values returning nonce into ticket;
  perform net.http_post(
    url := 'https://mufkxhjbcmudjfhgofpu.supabase.co/functions/v1/pos-bot',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('tick',ticket),
    timeout_milliseconds := 26000
  );
end;
$$;
revoke all on function personal_os_mini.tick() from public, anon, authenticated;
select cron.schedule('personal-os-reminders', '* * * * *', 'select personal_os_mini.tick()');
commit;
