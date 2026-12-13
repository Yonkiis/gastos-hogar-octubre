-- =====================================================================
-- Gastos compartidos · Pagos de Mercado Pago (desde sus notificaciones)
-- Pegar completo en Supabase → SQL Editor → New query → Run.
-- Requiere haber corrido antes 2026-12-pagos-automaticos-apple-pay.sql
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

create or replace function public.log_notification_payment(
  p_token text, p_title text default null, p_body text default null, p_source text default 'Mercado Pago')
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_user   uuid;
  v_text   text;
  v_low    text;
  v_num    text;
  v_amount numeric;
  v_merch  text;
begin
  select user_id into v_user from public.member_tokens where token = p_token;
  if v_user is null then
    raise exception 'Clave inválida';
  end if;

  v_text := trim(coalesce(p_title, '') || ' ' || coalesce(p_body, ''));
  v_low  := lower(v_text);

  -- Plata que entra o avisos que no son gastos: se ignoran
  if v_low ~ '(recibiste|te (envi|transfiri|pag)|ingres|acredit(amos|ó) (tu|el) (dinero|sueldo)|devoluci|reintegr|cobraste|rendimiento|ganaste|ganá|gana |promo|descuento|cup[oó]n|beneficio|invert)' then
    return 'Ignorado: no es un pago';
  end if;
  -- Tiene que parecer un pago
  if v_low !~ '(pag|compr|transfer|envi|d[eé]bit|cobr(o|aron)|consum|suscrip)' then
    return 'Ignorado: no parece un pago';
  end if;

  -- Monto: el primer importe con $ (ej. "$ 15.000,50", "$1.200")
  v_num := substring(v_text from '\$\s?([0-9][0-9.]*(,[0-9]{1,2})?)');
  if v_num is null then
    return 'Ignorado: sin monto';
  end if;
  v_num := replace(replace(v_num, '.', ''), ',', '.');
  v_amount := round(v_num::numeric);
  if v_amount <= 0 then
    return 'Ignorado: sin monto';
  end if;

  -- Comercio: lo que sigue a " a " / " en " después del monto
  v_merch := substring(v_text from '\$\s?[0-9][0-9.,]*\s+(?:a|en)\s+([^.\n!]+)');
  if v_merch is null then
    v_merch := substring(v_text from '(?:a|en)\s+([^.\n!$]+?)\s+(?:por|de)\s+\$');
  end if;
  v_merch := nullif(trim(regexp_replace(coalesce(v_merch, ''), '\s+(con|desde|por)\s.*$', '', 'i')), '');
  if v_merch is null then
    v_merch := left(v_text, 60);
  end if;

  insert into public.card_inbox (user_id, amount, merchant, card)
  values (v_user, v_amount, left(v_merch, 80), coalesce(nullif(trim(p_source), ''), 'Mercado Pago'));

  return 'Registrado: $' || replace(to_char(v_amount, 'FM999,999,999'), ',', '.') || ' en ' || left(v_merch, 40);
end $$;

revoke all on function public.log_notification_payment(text, text, text, text) from public;
grant execute on function public.log_notification_payment(text, text, text, text) to anon, authenticated;

select 'Listo: función de Mercado Pago creada' as resultado;
