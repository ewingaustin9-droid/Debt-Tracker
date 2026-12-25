-- Notifications: tells the other person's phones when a request arrives. Optional; run after 1-schema.sql.
-- Deploy supabase/functions/notify first (with JWT checking off), and put your project's address below.
create extension if not exists pg_net;

create table public.push_devices (
  endpoint   text primary key check (length(endpoint) < 1000),
  member     uuid not null references public.members(id),
  p256dh     text not null check (length(p256dh) < 200),
  auth       text not null check (length(auth) < 100),
  created_at timestamptz not null default now()
);
create table public.push_sent (entry uuid primary key references public.entries(id));  -- one notification per request
create table public.push_keys (only_row boolean primary key default true check (only_row), public_key text not null, private_key text not null);

-- Only the notify function (service role) reads these. The app goes through the two functions below.
alter table public.push_devices enable row level security;
alter table public.push_sent enable row level security;
alter table public.push_keys enable row level security;
revoke all on public.push_devices, public.push_sent, public.push_keys from public, anon, authenticated;
grant select, insert, delete on public.push_devices, public.push_sent, public.push_keys to service_role;

create function public.save_device(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'This account is not on the ledger.'; end if;
  -- Only the real push services, so the server can't be pointed at anything else.
  if p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' then
    raise exception 'Notifications aren''t supported on this device.';
  end if;
  insert into public.push_devices (endpoint, member, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set member = excluded.member, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create function public.drop_device(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_devices where endpoint = p_endpoint and member = auth.uid();
$$;

create function public.announce_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://ujkdwnkjesezxybgdout.supabase.co/functions/v1/notify',
                        body := jsonb_build_object('id', new.id));
  return new;
exception when others then return new;  -- a notification must never stop an entry
end $$;
create trigger announce after insert on public.entries for each row when (new.status = 'pending') execute function public.announce_entry();

revoke execute on function public.save_device(text, text, text), public.drop_device(text), public.announce_entry() from public, anon, authenticated;
grant execute on function public.save_device(text, text, text), public.drop_device(text) to authenticated;
