-- ============================================================
-- Migration v0.15: tags + atribuição de leads
-- ============================================================

-- Tabela de tags reutilizáveis (compartilhadas entre leads e clientes)
create table if not exists tags (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  cor text not null default '#c9a961',
  posicao int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tags_posicao on tags(posicao) where ativo = true;
drop trigger if exists trg_tags_updated on tags;
create trigger trg_tags_updated before update on tags
  for each row execute function set_updated_at();

-- Join: tags em leads
create table if not exists lead_tags (
  lead_id uuid not null references leads_crm(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (lead_id, tag_id)
);
create index if not exists idx_lead_tags_lead on lead_tags(lead_id);
create index if not exists idx_lead_tags_tag on lead_tags(tag_id);

-- Join: tags em clientes
create table if not exists cliente_tags (
  cliente_id uuid not null references clientes(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (cliente_id, tag_id)
);
create index if not exists idx_cliente_tags_cli on cliente_tags(cliente_id);
create index if not exists idx_cliente_tags_tag on cliente_tags(tag_id);

-- Atribuição de leads pra membros da equipe
alter table leads_crm
  add column if not exists responsavel_id uuid references membros(id) on delete set null;
create index if not exists idx_leads_responsavel on leads_crm(responsavel_id);

-- RLS
alter table tags enable row level security;
alter table lead_tags enable row level security;
alter table cliente_tags enable row level security;
drop policy if exists "auth_all" on tags;
create policy "auth_all" on tags for all to authenticated using (true) with check (true);
drop policy if exists "auth_all" on lead_tags;
create policy "auth_all" on lead_tags for all to authenticated using (true) with check (true);
drop policy if exists "auth_all" on cliente_tags;
create policy "auth_all" on cliente_tags for all to authenticated using (true) with check (true);

-- Seeds com tags úteis pra advocacia
insert into tags (nome, cor, posicao) values
  ('🔥 Urgente', '#ff3030', 0),
  ('⭐ VIP', '#c9a961', 1),
  ('💼 Trabalhista', '#3b82f6', 2),
  ('⚖️ Cível', '#00d97e', 3),
  ('🏠 Família', '#ff8a00', 4),
  ('🛒 Consumidor', '#7c2d12', 5),
  ('🚨 Criminal', '#1e3a8a', 6),
  ('💰 Tributário', '#854d0e', 7),
  ('🤝 Indicação', '#a855f7', 8),
  ('📞 Aguardando retorno', '#9ca3af', 9)
on conflict (nome) do nothing;
