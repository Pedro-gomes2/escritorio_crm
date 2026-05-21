-- ============================================================
-- Migration v0.2: tarefas (kanban Trello), escritorio, membros
-- Rode no SQL Editor do Supabase APÓS o schema.sql inicial.
-- ============================================================

-- ===== Membros da equipe =====
create table if not exists membros (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cargo text,
  oab text,
  email text,
  nivel_acesso text default 'membro' check (nivel_acesso in ('admin','advogado','membro','estagiario')),
  ativo boolean not null default true,
  cor text default '#c9a961',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_membros_updated on membros;
create trigger trg_membros_updated before update on membros
  for each row execute function set_updated_at();

-- ===== Colunas customizáveis do kanban =====
create table if not exists tarefas_colunas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  posicao int not null default 0,
  cor text default '#243447',
  created_at timestamptz not null default now()
);

-- Seed inicial de colunas
insert into tarefas_colunas (nome, posicao, cor) values
  ('A Fazer', 0, '#243447'),
  ('Em Andamento', 1, '#1e3a8a'),
  ('Análise Interna', 2, '#7c2d12'),
  ('Concluído', 3, '#14532d')
on conflict do nothing;

-- ===== Tarefas =====
create table if not exists tarefas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descricao text,
  processo_id uuid references processos(id) on delete set null,
  cliente_id uuid references clientes(id) on delete set null,
  prazo_final timestamptz,
  coluna_id uuid references tarefas_colunas(id) on delete set null,
  posicao int not null default 0,
  responsavel_id uuid references membros(id) on delete set null,
  prioridade text default 'normal' check (prioridade in ('baixa','normal','alta','urgente')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tarefas_coluna_pos on tarefas(coluna_id, posicao);
create index if not exists idx_tarefas_prazo on tarefas(prazo_final);
drop trigger if exists trg_tarefas_updated on tarefas;
create trigger trg_tarefas_updated before update on tarefas
  for each row execute function set_updated_at();

-- ===== Escritório (singleton) =====
create table if not exists escritorio (
  id int primary key default 1 check (id = 1),
  nome text,
  cnpj text,
  endereco text,
  logo_url text,
  whatsapp_oficial text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists trg_escritorio_updated on escritorio;
create trigger trg_escritorio_updated before update on escritorio
  for each row execute function set_updated_at();

-- Garante a row única
insert into escritorio (id, nome) values (1, 'Kelly Viana Advocacia')
on conflict (id) do nothing;

-- ===== RLS =====
alter table membros enable row level security;
alter table tarefas_colunas enable row level security;
alter table tarefas enable row level security;
alter table escritorio enable row level security;

do $$
declare t text;
begin
  for t in select unnest(array['membros','tarefas_colunas','tarefas','escritorio'])
  loop
    execute format('drop policy if exists "auth_all" on %I', t);
    execute format($p$create policy "auth_all" on %I for all to authenticated using (true) with check (true)$p$, t);
  end loop;
end $$;
