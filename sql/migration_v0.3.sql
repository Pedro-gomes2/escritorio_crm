-- ============================================================
-- Migration v0.3: chat WhatsApp + kanban dinâmico CRM
-- Rode APÓS schema.sql e migration_v0.2.sql.
-- ============================================================

-- 1) Mensagens do WhatsApp
create table if not exists crm_mensagens (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references leads_crm(id) on delete cascade,
  direcao text not null check (direcao in ('enviada','recebida')),
  texto text,
  tipo text not null default 'texto' check (tipo in ('texto','imagem','audio','documento','video')),
  midia_url text,
  whatsapp_message_id text,
  status text not null default 'enviado' check (status in ('enviado','entregue','lido','erro')),
  erro_detalhe text,
  created_at timestamptz not null default now()
);
create index if not exists idx_mensagens_lead on crm_mensagens(lead_id, created_at);
create index if not exists idx_mensagens_wa on crm_mensagens(whatsapp_message_id);

-- 2) Campos novos no leads_crm para WhatsApp
alter table leads_crm
  add column if not exists wa_phone text,
  add column if not exists wa_profile_name text,
  add column if not exists ultima_mensagem_at timestamptz,
  add column if not exists mensagens_nao_lidas int default 0;

create unique index if not exists idx_leads_wa_phone on leads_crm(wa_phone) where wa_phone is not null;

-- 3) Kanban CRM dinâmico
create table if not exists crm_colunas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  posicao int not null default 0,
  cor text default '#243447',
  created_at timestamptz not null default now()
);

-- Seed das colunas (espelha o que era hardcoded)
insert into crm_colunas (nome, posicao, cor) values
  ('Novo Contato', 0, '#243447'),
  ('Reunião Agendada', 1, '#1e3a8a'),
  ('Proposta Enviada', 2, '#7c2d12'),
  ('Aguardando Documentação', 3, '#854d0e'),
  ('Contrato Fechado', 4, '#14532d')
on conflict do nothing;

-- coluna_id no leads_crm (mantém etapa legado para retrocompat)
alter table leads_crm add column if not exists coluna_id uuid references crm_colunas(id) on delete set null;

-- Backfill: mapear etapa atual para coluna_id quando vazio
update leads_crm l set coluna_id = c.id
from crm_colunas c
where l.coluna_id is null
  and c.nome = case l.etapa
    when 'novo_contato' then 'Novo Contato'
    when 'reuniao_agendada' then 'Reunião Agendada'
    when 'proposta_enviada' then 'Proposta Enviada'
    when 'aguardando_documentacao' then 'Aguardando Documentação'
    when 'contrato_fechado' then 'Contrato Fechado'
  end;

-- 4) RLS
alter table crm_mensagens enable row level security;
alter table crm_colunas enable row level security;

drop policy if exists "auth_all" on crm_mensagens;
create policy "auth_all" on crm_mensagens for all to authenticated using (true) with check (true);
drop policy if exists "auth_all" on crm_colunas;
create policy "auth_all" on crm_colunas for all to authenticated using (true) with check (true);

-- 5) Habilitar Realtime na tabela de mensagens
-- (idempotente: tenta adicionar; ignora se já existe)
do $$
begin
  begin
    execute 'alter publication supabase_realtime add table crm_mensagens';
  exception when duplicate_object then null;
  end;
end $$;
