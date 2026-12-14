-- =====================================================================
-- Gastos compartidos · Seguridad y mejoras (revisión de diciembre)
-- Pegar completo en Supabase → SQL Editor → New query → Run.
-- Requiere haber corrido antes los scripts de usuarios, Apple Pay y Mercado Pago.
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- 1 · Cerrar permisos viejos: en las tablas compartidas quedan SOLO las
--     políticas de Toto y Rocío ("miembros del hogar"). Cualquier otra se borra.
do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('household_expenses', 'household_incomes', 'household_income_history')
      and policyname <> 'miembros del hogar'
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 2 · Clasificar un pago de la bandeja en un solo paso (sin duplicados)
create or replace function public.classify_inbox(
  p_id uuid, p_kind text, p_category text, p_amount numeric)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.card_inbox%rowtype;
  v_name text;
  v_day date;
begin
  delete from public.card_inbox
   where id = p_id and user_id = auth.uid()
  returning * into v_row;
  if v_row.id is null then
    raise exception 'Ese pago ya no está en la bandeja';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Monto inválido';
  end if;
  v_day := (v_row.paid_at at time zone 'America/Argentina/Buenos_Aires')::date;

  if p_kind = 'shared' then
    select name into v_name from public.household_members where user_id = auth.uid();
    if v_name is null then raise exception 'No tenés permiso para cargar gastos compartidos'; end if;
    insert into public.household_expenses (expense_date, category, description, amount, paid_by)
    values (v_day, p_category, coalesce(v_row.merchant, ''), round(p_amount), v_name);
    return 'shared';
  elsif p_kind = 'personal' then
    insert into public.personal_expenses (user_id, expense_date, category, description, amount)
    values (auth.uid(), v_day, p_category, v_row.merchant, round(p_amount));
    return 'personal';
  else
    raise exception 'Tipo inválido';
  end if;
end $$;
revoke all on function public.classify_inbox(uuid, text, text, numeric) from public;
grant execute on function public.classify_inbox(uuid, text, text, numeric) to authenticated;

-- 3 · Generar una clave nueva para los atajos (si se filtró la anterior)
create or replace function public.rotate_my_token()
returns text
language plpgsql security definer set search_path = public
as $$
declare v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  update public.member_tokens set token = v_token where user_id = auth.uid();
  if not found then raise exception 'No tenés clave para cambiar'; end if;
  return v_token;
end $$;
revoke all on function public.rotate_my_token() from public;
grant execute on function public.rotate_my_token() to authenticated;

-- 4 · Lectura de montos más robusta (sirve para Apple Pay y Mercado Pago)
--     "$ 15.000,50" → 15001 · "US$1,234.56" → 1235 · "15.000" → 15000 · "1500" → 1500
create or replace function public.parse_amount(p_text text)
returns numeric
language plpgsql immutable
as $$
declare s text := regexp_replace(coalesce(p_text, ''), '[^0-9,.]', '', 'g');
begin
  if s = '' then return null; end if;
  if position(',' in s) > 0 and position('.' in s) > 0 then
    if strpos(reverse(s), ',') < strpos(reverse(s), '.') then
      s := replace(replace(s, '.', ''), ',', '.');   -- 15.000,50
    else
      s := replace(s, ',', '');                      -- 1,234.56
    end if;
  elsif position(',' in s) > 0 then
    if s ~ ',\d{3}$' and s !~ ',.*,' then s := replace(s, ',', ''); -- 1,234
    else s := replace(s, ',', '.'); end if;                         -- 1500,5
  elsif s ~ '\.\d{3}$' or length(s) - length(replace(s, '.', '')) > 1 then
    s := replace(s, '.', '');                        -- 15.000
  end if;
  return round(s::numeric);
exception when others then
  return null;
end $$;

create or replace function public.log_wallet_payment(
  p_token text, p_amount text, p_merchant text default null, p_card text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare v_user uuid; v_amount numeric; v_merch text;
begin
  select user_id into v_user from public.member_tokens where token = p_token;
  if v_user is null then raise exception 'Clave inválida'; end if;
  v_amount := public.parse_amount(p_amount);
  if v_amount is null or v_amount <= 0 then raise exception 'Monto inválido'; end if;
  v_merch := left(nullif(trim(p_merchant), ''), 80);
  insert into public.card_inbox (user_id, amount, merchant, card)
  values (v_user, v_amount, v_merch, left(nullif(trim(p_card), ''), 60));
  return 'Registrado: $' || replace(to_char(v_amount, 'FM999,999,999'), ',', '.') || ' en ' || coalesce(v_merch, 'comercio');
end $$;

-- 5 · Lector de notificaciones de Mercado Pago, más preciso
create or replace function public.log_notification_payment(
  p_token text, p_title text default null, p_body text default null, p_source text default 'Mercado Pago')
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid; v_text text; v_low text; v_amount numeric; v_merch text; v_paid boolean;
begin
  select user_id into v_user from public.member_tokens where token = p_token;
  if v_user is null then raise exception 'Clave inválida'; end if;

  v_text := left(trim(coalesce(p_title, '') || ' ' || coalesce(p_body, '')), 500);
  v_low  := lower(v_text);
  v_paid := v_low ~ '(pagaste|transferiste|le enviaste|enviaste|pago de|tu pago|compraste|se debit|debitamos|pago aprobado|fue aprobado)';

  -- Plata que entra: siempre se ignora
  if v_low ~ '(recibiste|te (envi|transfiri|pag)|cobraste|ingres(ó|aron|o dinero)|acreditamos tu dinero|devoluci|reintegr|rendimiento|ganaste)' then
    return 'Ignorado: no es un pago';
  end if;
  -- Promociones: se ignoran salvo que el texto diga claramente que pagaste
  if not v_paid and v_low ~ '(ganá|gana |promo|descuento|cup[oó]n|beneficio|invert|ingresá)' then
    return 'Ignorado: no es un pago';
  end if;
  if not v_paid and v_low !~ '(pag|compr|transfer|envi|d[eé]bit|consum|suscrip)' then
    return 'Ignorado: no parece un pago';
  end if;

  v_amount := public.parse_amount(substring(v_text from '\$\s?([0-9][0-9.,]*)'));
  if v_amount is null or v_amount <= 0 then return 'Ignorado: sin monto'; end if;

  -- Comercio: lo que sigue a " a " / " en " después del monto (salteando "N cuotas en")
  v_merch := substring(v_text from '\$\s?[0-9][0-9.,]*\s+(?:en\s+\d+\s+cuotas?\s+)?(?:a|en)\s+([^.\n!]+)');
  if v_merch is null then
    v_merch := substring(v_text from '(?:a|en)\s+([^.\n!$]+?)\s+(?:por|de)\s+\$');
  end if;
  v_merch := regexp_replace(coalesce(v_merch, ''), '\s+(con|desde|por|fue|ya|se)\s.*$', '', 'i');
  v_merch := nullif(trim(v_merch), '');
  if v_merch is null then v_merch := left(v_text, 60); end if;

  insert into public.card_inbox (user_id, amount, merchant, card)
  values (v_user, v_amount, left(v_merch, 80), left(coalesce(nullif(trim(p_source), ''), 'Mercado Pago'), 60));

  return 'Registrado: $' || replace(to_char(v_amount, 'FM999,999,999'), ',', '.') || ' en ' || left(v_merch, 40);
end $$;

-- Verificación: políticas que quedaron en las tablas compartidas (debería ser una por tabla)
select tablename, policyname from pg_policies
where schemaname = 'public'
  and tablename in ('household_expenses', 'household_incomes', 'household_income_history')
order by tablename;
