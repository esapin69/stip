-- GHE Arena guest-only storage. No existing GHE tables or accounts changed.
create table public.stip_arena_guest_rooms (
  id uuid primary key,
  rev integer not null default 0 check(rev>=0),
  state jsonb not null check(jsonb_typeof(state)='object' and octet_length(state::text)<30000),
  expires_at timestamptz not null
);
create index stip_arena_guest_rooms_expiry_idx on public.stip_arena_guest_rooms(expires_at);
alter table public.stip_arena_guest_rooms enable row level security;
revoke all on public.stip_arena_guest_rooms from public, anon, authenticated;
grant select,insert,update,delete on public.stip_arena_guest_rooms to service_role;

create table public.stip_arena_guest_quota (
  day date primary key,
  created integer not null default 0 check(created>=0 and created<=12)
);
alter table public.stip_arena_guest_quota enable row level security;
revoke all on public.stip_arena_guest_quota from public, anon, authenticated;
grant select,insert,update,delete on public.stip_arena_guest_quota to service_role;

create function public.stip_arena_guest_create(p_id uuid, p_state jsonb)
returns setof public.stip_arena_guest_rooms
language plpgsql security invoker set search_path=public,pg_temp as $$
declare today date := (now() at time zone 'UTC')::date;
used integer;
begin
  perform pg_advisory_xact_lock(240851793);
  delete from public.stip_arena_guest_rooms where expires_at <= now();
  if (select count(*) from public.stip_arena_guest_rooms)>=6 then
    raise exception 'arena_capacity';
  end if;
  insert into public.stip_arena_guest_quota(day,created) values(today,0) on conflict(day) do nothing;
  select created into used from public.stip_arena_guest_quota where day=today for update;
  if used>=12 then raise exception 'arena_daily_quota'; end if;
  update public.stip_arena_guest_quota set created=created+1 where day=today;
  return query insert into public.stip_arena_guest_rooms(id,rev,state,expires_at)
    values(p_id,0,p_state,now()+interval '30 minutes') returning *;
end;
$$;
revoke execute on function public.stip_arena_guest_create(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.stip_arena_guest_create(uuid,jsonb) to service_role;

-- Automatic purge within 15 minutes after expiration. Only the guest game's tables are affected.
select cron.schedule('stip-arena-guest-expiry','*/15 * * * *',
$$delete from public.stip_arena_guest_rooms where expires_at <= now();
delete from public.stip_arena_guest_quota where day < (now() at time zone 'UTC')::date - 2;$$);
