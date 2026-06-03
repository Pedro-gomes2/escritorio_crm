-- ============================================================
-- Migration v0.11: trigger pra incrementar mensagens_nao_lidas
-- automaticamente quando entra mensagem WhatsApp no chat.
-- ============================================================

create or replace function inc_lead_mensagens_nao_lidas()
returns trigger language plpgsql as $$
begin
  if new.direcao = 'recebida' and new.lead_id is not null then
    update leads_crm
      set mensagens_nao_lidas = coalesce(mensagens_nao_lidas, 0) + 1,
          ultima_mensagem_at = coalesce(new.created_at, now()),
          updated_at = now()
    where id = new.lead_id;
  elsif new.direcao = 'enviada' and new.lead_id is not null then
    update leads_crm
      set ultima_mensagem_at = coalesce(new.created_at, now()),
          updated_at = now()
    where id = new.lead_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_inc_lead_msg_nao_lidas on crm_mensagens;
create trigger trg_inc_lead_msg_nao_lidas
  after insert on crm_mensagens
  for each row execute function inc_lead_mensagens_nao_lidas();
