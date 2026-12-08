-- Run with supabase/tests/run.sh. Every check raises on failure.
\set ON_ERROR_STOP 1
-- Supabase grants table rights to these roles by default; RLS is what must stop them.
grant all on all tables in schema public to anon, authenticated;
grant usage on all sequences in schema public to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'a@x'), ('00000000-0000-0000-0000-00000000000b', 'b@x'), ('00000000-0000-0000-0000-00000000000c', 'c@x');

create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
set role authenticated;

-- A creates a household
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table t_h as select public.create_household('{"v":1}'::jsonb) as h;
select public.push_records((select h from t_h), '[{"collection":"item","id":"1","client_ts":10,"device":"A","deleted":false,"payload":"x1"}]');

-- C (stranger) sees nothing and can't write
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if (select count(*) from public.records) <> 0 then raise exception 'stranger can read records'; end if;
  if (select count(*) from public.key_slots) <> 0 then raise exception 'stranger can read key slots'; end if;
  begin
    perform public.push_records((select h from t_h), '[{"collection":"item","id":"1","client_ts":99,"device":"C","deleted":false,"payload":"evil"}]');
    raise exception 'stranger could write';
  exception when others then if sqlerrm <> 'not a member' then raise; end if; end;
end $$;
do $$ begin
  insert into public.records (household_id, collection, id, client_ts, device, payload) values ((select h from t_h), 'item', '9', 1, 'C', 'x');
  raise exception 'direct insert allowed';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.members (household_id, user_id, role) values ((select h from t_h), auth.uid(), 'owner');
  raise exception 'stranger joined without invite';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.records set payload = 'evil';
  if exists (select 1 from public.records where payload = 'evil') then raise exception 'stranger updated'; end if;
end $$;

-- A invites B; B joins
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.create_invite((select h from t_h), repeat('ab', 32), '{"v":1,"invite":true}');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if (select household_id from public.accept_invite(repeat('ab', 32))) <> (select h from t_h) then raise exception 'join failed'; end if;
  begin perform public.accept_invite(repeat('ab', 32)); raise exception 'invite reused';
  exception when others then if sqlerrm <> 'invite not valid' then raise; end if; end;
end $$;
select public.set_key_slot((select h from t_h), '{"v":1,"b":true}');

-- last write wins, older write ignored
select public.push_records((select h from t_h), '[{"collection":"item","id":"1","client_ts":20,"device":"B","deleted":false,"payload":"x2"}]');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.push_records((select h from t_h), '[{"collection":"item","id":"1","client_ts":15,"device":"A","deleted":false,"payload":"old"}]');
do $$ begin
  if (select payload from public.records where id = '1') <> 'x2' then raise exception 'older write won'; end if;
  if (select count(*) from public.key_slots) <> 1 then raise exception 'A sees B''s key slot'; end if;
  if (select count(*) from public.members) <> 2 then raise exception 'members not visible'; end if;
end $$;
-- billing records are append-only
select public.push_records((select h from t_h), '[{"collection":"billingLog","id":"b1","client_ts":1,"device":"A","deleted":false,"payload":"first"}]');
select public.push_records((select h from t_h), '[{"collection":"billingLog","id":"b1","client_ts":99,"device":"A","deleted":true,"payload":null}]');
do $$ begin
  if (select payload from public.records where collection = 'billingLog' and id = 'b1') is distinct from 'first' then raise exception 'billing record changed'; end if;
end $$;
-- full household: no more invites
do $$ begin
  perform public.create_invite((select h from t_h), repeat('cd', 32), '{}');
  raise exception 'third member possible';
exception when others then if sqlerrm <> 'household full' then raise; end if; end $$;

-- deletion: B deletes their account, A leaves -> everything gone
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.delete_my_account();
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.leave_household((select h from t_h));
reset role;
do $$ begin
  if exists (select 1 from auth.users where email = 'b@x') then raise exception 'account not deleted'; end if;
  if (select count(*) from public.records) + (select count(*) from public.households) <> 0 then raise exception 'data left behind'; end if;
end $$;
select 'ALL SYNC SQL TESTS PASSED' as result;
