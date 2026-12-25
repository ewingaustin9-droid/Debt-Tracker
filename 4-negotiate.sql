-- Negotiate: answer a request with another amount, a reason and a picture. Run after 1-schema.sql.
-- A counter-offer is a new waiting entry that replaces the old one, so the first person has to accept it in turn.
alter table public.entries drop constraint entries_status_check;
alter table public.entries add constraint entries_status_check
  check (status in ('pending', 'confirmed', 'declined', 'cancelled', 'countered'));
alter table public.entries
  add column replaces  uuid references public.entries(id),
  add column reason    text check (length(reason) <= 500),
  add column has_photo boolean not null default false;

create table public.entry_photos (
  entry uuid primary key references public.entries(id),
  image text not null check (length(image) < 1200000 and image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);
alter table public.entry_photos enable row level security;
create policy "members read photos" on public.entry_photos for select to authenticated using (public.is_member());
revoke all on public.entry_photos from anon, authenticated;
grant select on public.entry_photos to authenticated;

create function public.negotiate_entry(p_id uuid, p_new_id uuid, p_amount_cents bigint, p_reason text default null, p_photo text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.entries;
begin
  if not public.is_member() then raise exception 'This account is not on the ledger.'; end if;
  perform pg_advisory_xact_lock(74114);  -- same lock as respond_entry
  if exists (select 1 from public.entries where id = p_new_id and created_by = auth.uid() and replaces = p_id) then return; end if;  -- a retry
  select * into e from public.entries where id = p_id for update;
  if not found or e.status <> 'pending' then raise exception 'This was already handled.'; end if;
  if e.created_by = auth.uid() then raise exception 'The other person has to answer this.'; end if;
  if p_amount_cents = e.amount_cents then raise exception 'That is the same amount. Accept it instead.'; end if;
  if e.kind = 'payment' and p_amount_cents > public.current_balance() then raise exception 'That is more than the remaining debt.'; end if;
  update public.entries set status = 'countered', resolved_by = auth.uid(), resolved_at = now() where id = p_id;
  insert into public.entries (id, kind, amount_cents, note, created_by, replaces, reason, has_photo)
  values (p_new_id, e.kind, p_amount_cents, e.note, auth.uid(), p_id, nullif(trim(p_reason), ''), p_photo is not null);
  if p_photo is not null then insert into public.entry_photos values (p_new_id, p_photo); end if;
end $$;

-- Taking back a counter-offer puts the request it answered back in the queue.
create or replace function public.cancel_entry(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare was uuid;
begin
  perform pg_advisory_xact_lock(74114);
  update public.entries set status = 'cancelled', resolved_by = auth.uid(), resolved_at = now()
  where id = p_id and status = 'pending' and created_by = auth.uid() returning replaces into was;
  if not found then raise exception 'This was already handled.'; end if;
  update public.entries set status = 'pending', resolved_by = null, resolved_at = null where id = was and status = 'countered';
end $$;

revoke execute on function public.negotiate_entry(uuid, uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.negotiate_entry(uuid, uuid, bigint, text, text) to authenticated;
