-- Calls your site every 5 minutes, so reminders go out on time and failed
-- emails are tried again. Run it once in the Supabase SQL editor, after
-- replacing the two values below. Running it again updates them.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  site_address text := 'https://YOUR-SITE.example.com'; -- same as APP_URL
  cron_secret text := 'YOUR-CRON-SECRET';               -- same as CRON_SECRET
  v_name text;
  v_value text;
  v_id uuid;
begin
  -- Kept encrypted in Supabase Vault, not in the job itself.
  for v_name, v_value in values ('booking_site_address', rtrim(site_address, '/')), ('booking_cron_secret', cron_secret) loop
    select id into v_id from vault.secrets where name = v_name;
    if v_id is null then
      perform vault.create_secret(v_value, v_name);
    else
      perform vault.update_secret(v_id, v_value);
    end if;
  end loop;
end $$;

select cron.schedule(
  'dental-booking',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'booking_site_address') || '/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'booking_cron_secret')),
    timeout_milliseconds := 30000
  );
  $$
);

-- To check it after a few minutes:
--   select status_code, content, created from net._http_response order by created desc limit 5;
-- To stop it:
--   select cron.unschedule('dental-booking');
