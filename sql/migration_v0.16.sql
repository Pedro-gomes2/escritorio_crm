-- ============================================================
-- Migration v0.16: horário comercial + resposta automática
-- ============================================================

-- Campos novos em escritorio pra horário comercial
alter table escritorio
  add column if not exists horario_inicio time default '09:00',
  add column if not exists horario_fim time default '18:00',
  add column if not exists dias_semana int[] default '{1,2,3,4,5}',
  add column if not exists auto_resposta_ativa boolean default false,
  add column if not exists auto_resposta_msg text default 'Olá! 👋 Estamos fora do horário de atendimento (9h-18h, segunda a sexta). Sua mensagem foi recebida e responderemos no próximo horário comercial.',
  add column if not exists timezone text default 'America/Sao_Paulo';

-- Função utilitária pra verificar se agora está em horário comercial
create or replace function dentro_horario_comercial()
returns boolean
language plpgsql
as $$
declare
  cfg record;
  agora_local timestamptz;
  dia_atual int;
  hora_atual time;
begin
  select horario_inicio, horario_fim, dias_semana, timezone
    into cfg
    from escritorio
    where id = 1;
  if not found then return true; end if;
  agora_local := now() at time zone coalesce(cfg.timezone, 'America/Sao_Paulo');
  dia_atual := extract(dow from agora_local)::int;
  hora_atual := agora_local::time;
  return (dia_atual = ANY (cfg.dias_semana))
     and hora_atual between cfg.horario_inicio and cfg.horario_fim;
end;
$$;

-- Coluna pra evitar enviar várias auto-respostas no mesmo dia
alter table leads_crm
  add column if not exists ultima_auto_resposta_at timestamptz;
