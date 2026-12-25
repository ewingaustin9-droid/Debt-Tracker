-- Debt-B-Gone: one shared debt between exactly two people.
-- Run once in the Supabase SQL editor.
-- Clients can only read. Every change goes through the functions below.

create table public.members (
  id   uuid primary key references auth.users(id),
  name text not null check (length(trim(name)) between 1 and 40),
  role text not null unique check (role in ('debtor', 'creditor'))  -- unique = two people at most
);

create table public.entries (
  id            uuid primary key,
  kind          text not null check (kind in ('payment', 'charge')),
  amount_cents  bigint not null check (amount_cents between 1 and 9999999999),
  note          text not null check (length(trim(note)) between 1 and 120),
  status        text not null default 'pending'
                check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
  created_by    uuid not null references public.members(id),
  created_at    timestamptz not null default now(),
  resolved_by   uuid references public.members(id),
  resolved_at   timestamptz,
  receipt_no    bigint unique,
  balance_after bigint check (balance_after >= 0),
  receipt       jsonb check (length(receipt::text) < 30000)  -- {store, items: [{name, cents}], tax, other}
);

create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where id = auth.uid());
$$;

create function public.current_balance() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case kind when 'charge' then amount_cents else -amount_cents end), 0)::bigint
  from public.entries where status = 'confirmed';
$$;

create function public.submit_entry(p_id uuid, p_kind text, p_amount_cents bigint, p_note text,
                             p_receipt jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'This account is not on the ledger.'; end if;
  if p_kind = 'payment' and p_amount_cents > public.current_balance() then
    raise exception 'That is more than the remaining debt.';
  end if;
  if p_receipt is not null and p_amount_cents is distinct from (
       (p_receipt->>'tax')::bigint + (p_receipt->>'other')::bigint
       + (select coalesce(sum((i->>'cents')::bigint), 0) from jsonb_array_elements(p_receipt->'items') i)) then
    raise exception 'The receipt lines do not add up to the amount.';
  end if;
  -- Same id sent twice (a retry on bad signal) is recorded once.
  insert into public.entries (id, kind, amount_cents, note, created_by, receipt)
  values (p_id, p_kind, p_amount_cents, trim(p_note), auth.uid(), p_receipt)
  on conflict (id) do nothing;
end $$;

create function public.respond_entry(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.entries; bal bigint;
begin
  if not public.is_member() then raise exception 'This account is not on the ledger.'; end if;
  perform pg_advisory_xact_lock(74114);  -- one confirmation at a time
  select * into e from public.entries where id = p_id for update;
  if not found or e.status <> 'pending' then raise exception 'This was already handled.'; end if;
  if e.created_by = auth.uid() then raise exception 'The other person has to confirm this.'; end if;

  if not p_accept then
    update public.entries set status = 'declined', resolved_by = auth.uid(), resolved_at = now()
    where id = p_id;
    return;
  end if;

  bal := public.current_balance()
         + case e.kind when 'charge' then e.amount_cents else -e.amount_cents end;
  if bal < 0 then raise exception 'That is more than the remaining debt.'; end if;
  update public.entries
  set status = 'confirmed', resolved_by = auth.uid(), resolved_at = now(), balance_after = bal,
      receipt_no = (select coalesce(max(receipt_no), 0) + 1 from public.entries)
  where id = p_id;
end $$;

-- The person who is owed sets the starting debt. It counts at once, and only works before the first receipt.
create function public.set_starting_debt(p_id uuid, p_amount_cents bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.members where id = auth.uid() and role = 'creditor') then
    raise exception 'Only the person who is owed can set the starting debt.';
  end if;
  perform pg_advisory_xact_lock(74114);  -- same lock as respond_entry
  if exists (select 1 from public.entries where id = p_id and created_by = auth.uid()) then return; end if;  -- a retry
  if exists (select 1 from public.entries where status = 'confirmed') then
    raise exception 'The starting debt is already set.';
  end if;
  insert into public.entries (id, kind, amount_cents, note, status, created_by, resolved_by, resolved_at, receipt_no, balance_after)
  values (p_id, 'charge', p_amount_cents, 'Starting debt', 'confirmed', auth.uid(), auth.uid(), now(), 1, p_amount_cents);
end $$;

create function public.cancel_entry(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.entries set status = 'cancelled', resolved_by = auth.uid(), resolved_at = now()
  where id = p_id and status = 'pending' and created_by = auth.uid();
  if not found then raise exception 'This was already handled.'; end if;
end $$;

alter table public.members enable row level security;
alter table public.entries enable row level security;
create policy "members read members" on public.members for select to authenticated using (public.is_member());
create policy "members read entries" on public.entries for select to authenticated using (public.is_member());

revoke all on public.members, public.entries from anon, authenticated;
grant select on public.members, public.entries to authenticated;
revoke execute on function public.is_member(), public.current_balance(),
  public.submit_entry(uuid, text, bigint, text, jsonb), public.respond_entry(uuid, boolean),
  public.cancel_entry(uuid), public.set_starting_debt(uuid, bigint) from public, anon, authenticated;
grant execute on function public.is_member(),
  public.submit_entry(uuid, text, bigint, text, jsonb), public.respond_entry(uuid, boolean),
  public.cancel_entry(uuid), public.set_starting_debt(uuid, bigint) to authenticated;

alter publication supabase_realtime add table public.entries;  -- live updates
