-- =====================================================================
-- Gastos compartidos · Usuarios individuales + gastos personales
-- Pegar completo en Supabase → SQL Editor → New query → Run.
-- ANTES: crear los dos usuarios en Authentication → Users → Add user.
-- Reemplazar los dos correos del PASO 2 por los reales.
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- PASO 1 · Quién es quién --------------------------------------------
create table if not exists public.household_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name    text not null unique check (name in ('Toto', 'Rocío'))
);
alter table public.household_members enable row level security;

-- Devuelve true si el usuario que inició sesión es Toto o Rocío
create or replace function public.is_household_member()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.household_members where user_id = auth.uid());
$$;

drop policy if exists "miembros ven miembros" on public.household_members;
create policy "miembros ven miembros" on public.household_members
  for select to authenticated using (public.is_household_member());

grant select on public.household_members to authenticated;

-- PASO 2 · Asignar cada correo a su nombre (CAMBIAR LOS CORREOS) ------
insert into public.household_members (user_id, name)
select id, 'Toto' from auth.users where email = 'CORREO_DE_TOTO@gmail.com'
on conflict (user_id) do update set name = excluded.name;

insert into public.household_members (user_id, name)
select id, 'Rocío' from auth.users where email = 'CORREO_DE_ROCIO@gmail.com'
on conflict (user_id) do update set name = excluded.name;

-- PASO 3 · Los dos pueden ver y cargar los gastos compartidos ---------
-- (se suma a los permisos que ya existan; no borra ninguno)
do $$
declare t text;
begin
  foreach t in array array['household_expenses', 'household_incomes', 'household_income_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "miembros del hogar" on public.%I', t);
    execute format(
      'create policy "miembros del hogar" on public.%I for all to authenticated
         using (public.is_household_member()) with check (public.is_household_member())', t);
  end loop;
end $$;

-- Guarda automáticamente quién cargó cada gasto compartido
alter table public.household_expenses
  add column if not exists created_by uuid default auth.uid() references auth.users(id);

-- PASO 4 · Gastos personales (cada uno ve solo los suyos) -------------
create table if not exists public.personal_expenses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  expense_date date not null,
  category     text not null,
  description  text,
  amount       numeric not null check (amount > 0),
  created_at   timestamptz not null default now()
);
create index if not exists personal_expenses_user_date
  on public.personal_expenses (user_id, expense_date);

alter table public.personal_expenses enable row level security;
drop policy if exists "cada uno lo suyo" on public.personal_expenses;
create policy "cada uno lo suyo" on public.personal_expenses
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.personal_expenses to authenticated;

-- Verificación: tiene que mostrar dos filas, Toto y Rocío
select m.name, u.email from public.household_members m join auth.users u on u.id = m.user_id;
