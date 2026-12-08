-- Autónomo+ accounts and sync.
--
-- The server stores encrypted records only: every payload is AES-256-GCM ciphertext made on the
-- device with the household's data key, and that key is only stored wrapped by each person's
-- sync password (Argon2id). Row Level Security limits every table to members of the household.
-- Create the project in the EU (Frankfurt, eu-central-1) so the data stays in the EU.

create extension if not exists pgcrypto;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index members_user on public.members (user_id);

-- One wrapped copy of the household's data key per person: {"v":1,"kdf":{...},"box":"..."}.
create table public.key_slots (
  household_id uuid not null,
  user_id uuid not null,
  wrapped jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references public.members (household_id, user_id) on delete cascade
);

-- Partner invites. The server only sees a SHA-256 of the code, and the data key wrapped by the code.
create table public.invites (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  household_id uuid not null references public.households (id) on delete cascade,
  wrapped jsonb not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);

create sequence public.records_rev;

create table public.records (
  household_id uuid not null references public.households (id) on delete cascade,
  collection text not null check (collection ~ '^[a-zA-Z][a-zA-Z0-9_]{0,40}$'),
  id text not null check (length(id) between 1 and 100),
  rev bigint not null default nextval('public.records_rev'),
  client_ts bigint not null,
  device text not null check (length(device) between 1 and 64),
  deleted boolean not null default false,
  payload text check (payload is null or length(payload) <= 200000),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (household_id, collection, id)
);
create index records_by_rev on public.records (household_id, rev);

-- Membership check used by every policy. security definer so it can read members under RLS.
create or replace function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.household_id = h and m.user_id = auth.uid());
$$;

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.key_slots enable row level security;
alter table public.invites enable row level security;
alter table public.records enable row level security;

create policy "members see their household" on public.households for select using (public.is_member(id));
create policy "members see each other" on public.members for select using (public.is_member(household_id));
create policy "own key slot" on public.key_slots for select using (user_id = auth.uid());
create policy "members read records" on public.records for select using (public.is_member(household_id));
-- Writes to records, key slots and invites go through the functions below only.

-- New household with the caller as owner and their wrapped key.
create or replace function public.create_household(wrapped jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.households (created_by) values (auth.uid()) returning id into h;
  insert into public.members (household_id, user_id, role) values (h, auth.uid(), 'owner');
  insert into public.key_slots (household_id, user_id, wrapped) values (h, auth.uid(), wrapped);
  return h;
end $$;

-- Replace the caller's wrapped key (new sync password).
create or replace function public.set_key_slot(h uuid, wrapped jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member(h) then raise exception 'not a member'; end if;
  insert into public.key_slots (household_id, user_id, wrapped) values (h, auth.uid(), wrapped)
  on conflict (household_id, user_id) do update set wrapped = excluded.wrapped, updated_at = now();
end $$;

create or replace function public.create_invite(h uuid, code_hash text, wrapped jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member(h) then raise exception 'not a member'; end if;
  -- Households are for a couple: at most 2 people, and one open invite at a time.
  if (select count(*) from public.members where household_id = h) >= 2 then raise exception 'household full'; end if;
  delete from public.invites where household_id = h and used_at is null;
  insert into public.invites (code_hash, household_id, wrapped, created_by) values (code_hash, h, wrapped, auth.uid());
end $$;

-- Join with an invite. Returns the household and the key wrapped by the code; the joiner then
-- calls set_key_slot with the key wrapped by their own sync password.
create or replace function public.accept_invite(code_hash text)
returns table (household_id uuid, wrapped jsonb)
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from public.invites i where i.code_hash = accept_invite.code_hash for update;
  if inv is null or inv.used_at is not null or inv.expires_at < now() then raise exception 'invite not valid'; end if;
  if (select count(*) from public.members m where m.household_id = inv.household_id) >= 2 then raise exception 'household full'; end if;
  insert into public.members (household_id, user_id, role) values (inv.household_id, auth.uid(), 'member')
  on conflict do nothing;
  update public.invites i set used_by = auth.uid(), used_at = now() where i.code_hash = inv.code_hash;
  return query select inv.household_id, inv.wrapped;
end $$;

-- Write records; for each record the later change wins (client_ts, then device id), the same rule
-- the app uses. rows: [{collection, id, client_ts, device, deleted, payload}]
create or replace function public.push_records(h uuid, rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_member(h) then raise exception 'not a member'; end if;
  if jsonb_array_length(rows) > 500 then raise exception 'too many rows'; end if;
  insert into public.records as r (household_id, collection, id, client_ts, device, deleted, payload, updated_by)
  select h, x.collection, x.id, x.client_ts, x.device, x.deleted, case when x.deleted then null else x.payload end, auth.uid()
  from jsonb_to_recordset(rows) as x (collection text, id text, client_ts bigint, device text, deleted boolean, payload text)
  on conflict (household_id, collection, id) do update
    set client_ts = excluded.client_ts, device = excluded.device, deleted = excluded.deleted,
        payload = excluded.payload, rev = nextval('public.records_rev'), updated_at = now(), updated_by = auth.uid()
    where (excluded.client_ts, excluded.device) > (r.client_ts, r.device)
      -- Veri*factu billing records (RD 1007/2023) are append-only: never changed or deleted.
      and r.collection <> 'billingLog';
  get diagnostics n = row_count;
  return n;
end $$;

-- Leave the household. The last person to leave deletes it and all its records.
create or replace function public.leave_household(h uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.members where household_id = h and user_id = auth.uid();
  if not exists (select 1 from public.members where household_id = h) then
    delete from public.households where id = h;
  end if;
end $$;

-- GDPR erasure: delete the caller's account, and every household they are the last member of.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  for h in select household_id from public.members where user_id = auth.uid() loop
    perform public.leave_household(h);
  end loop;
  delete from auth.users where id = auth.uid();
end $$;

-- Only signed-in users may call these; nobody may call them anonymously.
revoke all on function public.is_member(uuid), public.create_household(jsonb), public.set_key_slot(uuid, jsonb),
  public.create_invite(uuid, text, jsonb), public.accept_invite(text), public.push_records(uuid, jsonb),
  public.leave_household(uuid), public.delete_my_account() from public, anon;
grant execute on function public.is_member(uuid), public.create_household(jsonb), public.set_key_slot(uuid, jsonb),
  public.create_invite(uuid, text, jsonb), public.accept_invite(text), public.push_records(uuid, jsonb),
  public.leave_household(uuid), public.delete_my_account() to authenticated;
revoke all on all tables in schema public from anon;
