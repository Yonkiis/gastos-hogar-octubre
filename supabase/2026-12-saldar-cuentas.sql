-- =====================================================================
-- Gastos compartidos · Registrar cuando se saldan las cuentas
-- Pegar completo en Supabase → SQL Editor → New query → Run.
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

create table if not exists public.household_settlements (
  id          uuid primary key default gen_random_uuid(),
  settle_date date not null,
  from_name   text not null check (from_name in ('Toto', 'Rocío')),
  to_name     text not null check (to_name in ('Toto', 'Rocío') and to_name <> from_name),
  amount      numeric not null check (amount > 0),
  created_by  uuid default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now()
);
create index if not exists household_settlements_date on public.household_settlements (settle_date);

alter table public.household_settlements enable row level security;
drop policy if exists "miembros del hogar" on public.household_settlements;
create policy "miembros del hogar" on public.household_settlements
  for all to authenticated
  using (public.is_household_member()) with check (public.is_household_member());
grant select, insert, delete on public.household_settlements to authenticated;

select 'Listo: tabla de pagos entre ustedes creada' as resultado;
