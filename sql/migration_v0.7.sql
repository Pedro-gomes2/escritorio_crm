-- ============================================================
-- Migration v0.7: Automações (integração genérica com n8n / webhooks)
-- ============================================================

create table if not exists automacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  webhook_url text not null,
  contexto text not null check (contexto in ('cliente','processo','lead','tarefa','global')),
  metodo text not null default 'POST' check (metodo in ('POST','GET','PUT')),
  headers_extra jsonb default '{}'::jsonb,
  icone text default '⚡',
  cor text default '#c9a961',
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_automacoes_updated on automacoes;
create trigger trg_automacoes_updated before update on automacoes
  for each row execute function set_updated_at();

create index if not exists idx_automacoes_contexto on automacoes(contexto) where ativo = true;

-- Log de execuções (debug + auditoria)
create table if not exists automacoes_log (
  id uuid primary key default gen_random_uuid(),
  automacao_id uuid references automacoes(id) on delete set null,
  contexto_tipo text,
  contexto_id uuid,
  payload jsonb,
  status text check (status in ('ok','erro')),
  resposta_status int,
  resposta_body text,
  erro text,
  duracao_ms int,
  created_at timestamptz not null default now()
);
create index if not exists idx_autlog_recente on automacoes_log(created_at desc);

alter table automacoes enable row level security;
alter table automacoes_log enable row level security;
drop policy if exists "auth_all" on automacoes;
create policy "auth_all" on automacoes for all to authenticated using (true) with check (true);
drop policy if exists "auth_all" on automacoes_log;
create policy "auth_all" on automacoes_log for all to authenticated using (true) with check (true);
