-- =====================================================================
-- Gastos compartidos · Pagos automáticos desde Apple Pay (Atajos)
-- Pegar completo en Supabase → SQL Editor → New query → Run.
-- Requiere haber corrido antes 2026-12-usuarios-y-gastos-personales.sql
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- 1 · Una clave secreta por persona (la usa el atajo del iPhone)
--     Tabla cerrada: nadie la puede leer desde la app salvo su propia clave.
create table if not exists public.member_tokens (
  user_id uuid primary key references public.household_members(user_id) on delete cascade,
  token   text not null unique default replace(gen_random_uuid()::text, '-', '')
);
alter table public.member_tokens enable row level security;
revoke all on public.member_tokens from anon, authenticated;

insert into public.member_tokens (user_id)
select user_id from public.household_members
on conflict (user_id) do nothing;

create or replace function public.my_api_token()
returns text
language sql stable security definer set search_path = public
as $$ select token from public.member_tokens where user_id = auth.uid(); $$;
revoke all on function public.my_api_token() from public;
grant execute on function public.my_api_token() to authenticated;

-- 2 · Bandeja de pagos para revisar
create table if not exists public.card_inbox (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  amount     numeric not null check (amount > 0),
  merchant   text,
  card       text,
  paid_at    timestamptz not null default now()
);
create index if not exists card_inbox_user on public.card_inbox (user_id, paid_at desc);

alter table public.card_inbox enable row level security;
drop policy if exists "cada uno ve su bandeja" on public.card_inbox;
create policy "cada uno ve su bandeja" on public.card_inbox
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "cada uno borra de su bandeja" on public.card_inbox;
create policy "cada uno borra de su bandeja" on public.card_inbox
  for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.card_inbox to authenticated;

-- 3 · Función que llama el atajo del iPhone en cada pago
--     Acepta el monto como texto ("$ 15.000,50", "15000", etc.)
create or replace function public.log_wallet_payment(
  p_token text, p_amount text, p_merchant text default null, p_card text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  s text;
  v_amount numeric;
begin
  select user_id into v_user from public.member_tokens where token = p_token;
  if v_user is null then
    raise exception 'Clave inválida';
  end if;

  s := regexp_replace(coalesce(p_amount, ''), '[^0-9,.]', '', 'g');
  if position(',' in s) > 0 then
    s := replace(replace(s, '.', ''), ',', '.');            -- 15.000,50 → 15000.50
  elsif s ~ '\.\d{3}$' or length(s) - length(replace(s, '.', '')) > 1 then
    s := replace(s, '.', '');                               -- 15.000 → 15000
  end if;
  if s = '' then raise exception 'Monto inválido'; end if;
  v_amount := round(s::numeric);
  if v_amount <= 0 then raise exception 'Monto inválido'; end if;

  insert into public.card_inbox (user_id, amount, merchant, card)
  values (v_user, v_amount, nullif(trim(p_merchant), ''), nullif(trim(p_card), ''));

  return 'Registrado: $' || replace(to_char(v_amount, 'FM999,999,999'), ',', '.') || ' en ' || coalesce(nullif(trim(p_merchant), ''), 'comercio');
end $$;

revoke all on function public.log_wallet_payment(text, text, text, text) from public;
grant execute on function public.log_wallet_payment(text, text, text, text) to anon, authenticated;

-- Verificación: debería mostrar Toto y Rocío con su clave
select m.name, u.email, (t.token is not null) as tiene_clave
from public.household_members m
join auth.users u on u.id = m.user_id
left join public.member_tokens t on t.user_id = m.user_id;
