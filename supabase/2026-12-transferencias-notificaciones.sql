-- =====================================================================
-- Gastos compartidos · Arreglo: transferencias desde notificaciones
-- Reemplaza la función log_notification_payment (la que usa el atajo
-- de notificaciones de Mercado Pago o del banco).
-- Pegar completo en Supabase → SQL Editor → New query → Run.
-- Requiere haber corrido antes 2026-12-pagos-automaticos-apple-pay.sql
-- Se puede ejecutar más de una vez sin romper nada.
--
-- Qué arregla:
--  · Montos con espacio "duro" entre el $ y el número ("$ 15.000"), que es
--    como lo escriben muchas notificaciones y antes no se reconocía.
--  · Montos escritos como "ARS 15.000" o "15.000 pesos".
--  · Textos con "Ingresá para ver el comprobante": antes se tomaban como
--    plata que entra y se ignoraban.
--  · Notificaciones de compra del BBVA ("Por ARS15.979,50 a COMERCIO, con
--    tu tarjeta de crédito Visa *1234"): toma el monto, el comercio y la tarjeta.
--  · Cuando algo se ignora, la respuesta muestra el texto recibido, para
--    poder ver qué llegó con "Mostrar notificación".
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
  v_cut    text;
  v_card   text;
begin
  select user_id into v_user from public.member_tokens where token = p_token;
  if v_user is null then
    raise exception 'Clave inválida';
  end if;

  -- Une título y cuerpo, y pasa a espacio común los espacios "raros"
  -- (duro, angosto, tabulaciones, saltos de línea)
  v_text := coalesce(p_title, '') || ' ' || coalesce(p_body, '');
  v_text := translate(v_text, chr(160) || chr(8239) || chr(8199) || chr(8201) || chr(9) || chr(10) || chr(13), '       ');
  v_text := trim(regexp_replace(v_text, ' {2,}', ' ', 'g'));
  v_low  := lower(v_text);
  v_cut  := ' · Texto: ' || left(v_text, 120);

  -- Plata que entra o avisos que no son gastos: se ignoran
  if v_low ~ '(recibiste|te (envi[oó]|enviaron|transfiri[oó]|transfirieron|pag[oó]|pagaron|deposit)|ingres(ó|o|aron) (dinero|plata|\$|un|una)|acredit(amos|ó|o|aron) (tu|el|la|un|una|\$)|devoluci|reintegr|cobraste|rendimiento|ganaste|ganá |promo|descuento|cup[oó]n|beneficio|invert)' then
    return 'Ignorado: no es un pago' || v_cut;
  end if;
  -- Tiene que parecer un pago
  if v_low !~ '(pag|compr|transfer|envi|d[eé]bit|cobr(o|aron)|consum|suscrip|extracci|retir)' then
    return 'Ignorado: no parece un pago' || v_cut;
  end if;

  -- Monto: primero "$ 15.000,50", "$15.000", "AR$ 15.000", "ARS 15.000"
  v_num := substring(v_text from '(?:\$|ARS|ars)\s*([0-9][0-9.,]*[0-9]|[0-9])');
  -- Si no, "15.000 pesos" o "15.000 ARS"
  if v_num is null then
    v_num := substring(v_text from '([0-9][0-9.,]*[0-9]|[0-9])\s*(?:pesos|ARS|ars)');
  end if;
  if v_num is null then
    return 'Ignorado: sin monto' || v_cut;
  end if;

  -- Pasa a número: 15.000,50 → 15000.50 · 15.000 → 15000 · 15,000.50 → 15000.50
  if v_num ~ ',[0-9]{1,2}$' then
    v_num := replace(replace(v_num, '.', ''), ',', '.');
  elsif v_num ~ '\.[0-9]{1,2}$' and position(',' in v_num) > 0 then
    v_num := replace(v_num, ',', '');
  else
    v_num := replace(replace(v_num, '.', ''), ',', '');
  end if;
  v_amount := round(v_num::numeric);
  if v_amount <= 0 then
    return 'Ignorado: sin monto' || v_cut;
  end if;

  -- Destinatario o comercio: lo que sigue a " a " / " en " después del monto
  v_merch := substring(v_text from '(?:\$|ARS|ars)\s*[0-9][0-9.,]*\s+(?:a|en|para)\s+([^.\n!]+)');
  if v_merch is null then
    v_merch := substring(v_text from '(?:\ma|\men|\mpara)\s+([^.\n!$]+?)\s+(?:(?:por|de)\s+)?(?:\$|ARS|ars)');
  end if;
  v_merch := regexp_replace(coalesce(v_merch, ''), '[,;].*$', '');
  v_merch := nullif(trim(regexp_replace(v_merch, '\s+(con|desde|por|el|fue|ya|y)\s.*$', '', 'i')), '');
  if v_merch is null then
    v_merch := left(v_text, 60);
  end if;

  -- Tarjeta, si la notificación la dice (ej. "tarjeta de crédito Visa *0529")
  v_card := coalesce(nullif(trim(p_source), ''), 'Mercado Pago');
  if v_text ~* '(visa|master ?card|american express|amex|cabal|naranja)\s*\*?\s*[0-9]{4}' then
    v_card := substring(v_text from '(?i)((?:visa|master ?card|american express|amex|cabal|naranja)\s*\*?\s*[0-9]{4})');
  end if;

  insert into public.card_inbox (user_id, amount, merchant, card)
  values (v_user, v_amount, left(v_merch, 80), left(v_card, 60));

  return 'Registrado: $' || replace(to_char(v_amount, 'FM999,999,999'), ',', '.') || ' en ' || left(v_merch, 40);
end $$;

revoke all on function public.log_notification_payment(text, text, text, text) from public;
grant execute on function public.log_notification_payment(text, text, text, text) to anon, authenticated;

select 'Listo: función de notificaciones actualizada' as resultado;
