create table if not exists public.stip_arena_rooms (id uuid primary key, rev integer not null default 0 check(rev>=0), state jsonb not null check(jsonb_typeof(state)='object' and octet_length(state::text)<30000), expires_at timestamptz not null);
create index if not exists stip_arena_rooms_expires_idx on public.stip_arena_rooms(expires_at);
alter table public.stip_arena_rooms enable row level security;
revoke all on public.stip_arena_rooms from public, anon, authenticated;
grant select,insert,update,delete on public.stip_arena_rooms to service_role;
