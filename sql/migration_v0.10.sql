-- ============================================================
-- Migration v0.10: wa_phone em clientes (pra item C - vincular leads)
-- ============================================================

-- Adiciona coluna wa_phone em clientes (formato internacional, ex: 5521999998888)
alter table clientes
  add column if not exists wa_phone text;

-- Índice único parcial pra suportar UPSERT futuro
create unique index if not exists idx_clientes_wa_phone
  on clientes(wa_phone) where wa_phone is not null;

-- Backfill: deriva wa_phone a partir do telefone existente
-- Se telefone tem ≥10 dígitos e não começa com 55, adiciona 55 na frente.
update clientes
  set wa_phone = case
    when telefone is null or trim(telefone) = '' then null
    when regexp_replace(telefone, '\D', '', 'g') ~ '^55' then regexp_replace(telefone, '\D', '', 'g')
    when length(regexp_replace(telefone, '\D', '', 'g')) >= 10 then '55' || regexp_replace(telefone, '\D', '', 'g')
    else null
  end
where wa_phone is null;

-- Trigger pra manter wa_phone sincronizado com telefone automaticamente.
-- Sempre que telefone mudar, recalcula wa_phone.
create or replace function sync_cliente_wa_phone()
returns trigger language plpgsql as $$
begin
  if new.telefone is not null and trim(new.telefone) <> '' then
    declare
      digits text := regexp_replace(new.telefone, '\D', '', 'g');
    begin
      if digits ~ '^55' then
        new.wa_phone := digits;
      elsif length(digits) >= 10 then
        new.wa_phone := '55' || digits;
      else
        new.wa_phone := null;
      end if;
    end;
  else
    new.wa_phone := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_clientes_sync_wa_phone on clientes;
create trigger trg_clientes_sync_wa_phone
  before insert or update of telefone on clientes
  for each row execute function sync_cliente_wa_phone();
