-- ============================================================
-- Migration v0.9: Origem do lead + Realtime na tabela leads_crm
-- ============================================================

-- Coluna que identifica de onde veio o lead
alter table leads_crm
  add column if not exists origem text default 'manual'
  check (origem in ('manual','whatsapp','form','import','api'));

-- Backfill: leads que já têm wa_phone provavelmente vieram do WhatsApp
update leads_crm
  set origem = 'whatsapp'
  where wa_phone is not null and (origem is null or origem = 'manual');

-- Habilitar Realtime na tabela (idempotente)
do $$
begin
  begin
    execute 'alter publication supabase_realtime add table leads_crm';
  exception when duplicate_object then null;
  end;
end $$;
