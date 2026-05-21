-- ============================================================
-- CRM Jurídico — Schema completo
-- ============================================================

-- Extensões
create extension if not exists "pgcrypto";

-- Trigger helper para updated_at
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ============================================================
-- TABELAS
-- ============================================================

create table if not exists clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cpf_cnpj text unique,
  email text,
  telefone text,
  endereco text,
  observacoes text,
  token_consulta uuid unique not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_clientes_token on clientes(token_consulta);
drop trigger if exists trg_clientes_updated on clientes;
create trigger trg_clientes_updated before update on clientes
  for each row execute function set_updated_at();

create table if not exists leads_crm (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text,
  assunto text,
  etapa text not null check (etapa in ('novo_contato','reuniao_agendada','proposta_enviada','aguardando_documentacao','contrato_fechado')),
  posicao int not null default 0,
  cliente_id uuid references clientes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_leads_etapa_pos on leads_crm(etapa, posicao);
drop trigger if exists trg_leads_updated on leads_crm;
create trigger trg_leads_updated before update on leads_crm
  for each row execute function set_updated_at();

create table if not exists processos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  numero_processo text,
  vara text,
  comarca text,
  area text,
  status text not null default 'ativo' check (status in ('ativo','arquivado','suspenso')),
  objeto text,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_processos_cliente on processos(cliente_id);
drop trigger if exists trg_processos_updated on processos;
create trigger trg_processos_updated before update on processos
  for each row execute function set_updated_at();

create table if not exists prazos_audiencias (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references processos(id) on delete cascade,
  tipo text not null check (tipo in ('prazo','audiencia')),
  descricao text,
  data_hora timestamptz not null,
  fatal boolean not null default false,
  concluido boolean not null default false,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_prazos_proc_data on prazos_audiencias(processo_id, data_hora);
drop trigger if exists trg_prazos_updated on prazos_audiencias;
create trigger trg_prazos_updated before update on prazos_audiencias
  for each row execute function set_updated_at();

create table if not exists documentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  processo_id uuid references processos(id) on delete set null,
  nome text not null,
  url text not null,
  tipo text,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_docs_processo on documentos(processo_id);
create index if not exists idx_docs_cliente on documentos(cliente_id);
drop trigger if exists trg_docs_updated on documentos;
create trigger trg_docs_updated before update on documentos
  for each row execute function set_updated_at();

create table if not exists andamentos (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references processos(id) on delete cascade,
  data date not null,
  descricao text not null,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_andamentos_proc on andamentos(processo_id, data desc);

create table if not exists financeiro (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  descricao text,
  valor numeric(12,2) not null,
  vencimento date,
  pago boolean not null default false,
  data_pagamento date,
  forma_pagamento text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_fin_cliente_venc on financeiro(cliente_id, vencimento);
drop trigger if exists trg_fin_updated on financeiro;
create trigger trg_fin_updated before update on financeiro
  for each row execute function set_updated_at();

-- ============================================================
-- RLS
-- ============================================================

alter table clientes           enable row level security;
alter table leads_crm          enable row level security;
alter table processos          enable row level security;
alter table prazos_audiencias  enable row level security;
alter table documentos         enable row level security;
alter table andamentos         enable row level security;
alter table financeiro         enable row level security;

do $$
declare t text;
begin
  for t in select unnest(array['clientes','leads_crm','processos','prazos_audiencias','documentos','andamentos','financeiro'])
  loop
    execute format('drop policy if exists "auth_all" on %I', t);
    execute format($p$create policy "auth_all" on %I for all to authenticated using (true) with check (true)$p$, t);
  end loop;
end $$;

-- ============================================================
-- RPCs públicas (cliente externo)
-- ============================================================

create or replace function get_cliente_publico(p_token uuid)
returns table (id uuid, nome text, cpf_cnpj text, email text, telefone text)
language sql security definer set search_path = public as $$
  select id, nome, cpf_cnpj, email, telefone
  from clientes
  where token_consulta = p_token
$$;

create or replace function get_processos_publicos(p_token uuid)
returns setof processos
language sql security definer set search_path = public as $$
  select p.* from processos p
  join clientes c on c.id = p.cliente_id
  where c.token_consulta = p_token and p.visivel_cliente = true
  order by p.created_at desc
$$;

create or replace function get_prazos_publicos(p_token uuid, p_processo_id uuid default null)
returns setof prazos_audiencias
language sql security definer set search_path = public as $$
  select pa.* from prazos_audiencias pa
  join processos p on p.id = pa.processo_id
  join clientes c on c.id = p.cliente_id
  where c.token_consulta = p_token
    and pa.visivel_cliente = true
    and (p_processo_id is null or pa.processo_id = p_processo_id)
  order by pa.data_hora asc
$$;

create or replace function get_documentos_publicos(p_token uuid, p_processo_id uuid default null)
returns setof documentos
language sql security definer set search_path = public as $$
  select d.* from documentos d
  join clientes c on c.id = d.cliente_id
  where c.token_consulta = p_token
    and d.visivel_cliente = true
    and (p_processo_id is null and d.processo_id is null
         or p_processo_id is not null and d.processo_id = p_processo_id)
  order by d.created_at desc
$$;

create or replace function get_andamentos_publicos(p_token uuid, p_processo_id uuid)
returns setof andamentos
language sql security definer set search_path = public as $$
  select a.* from andamentos a
  join processos p on p.id = a.processo_id
  join clientes c on c.id = p.cliente_id
  where c.token_consulta = p_token
    and a.processo_id = p_processo_id
    and a.visivel_cliente = true
  order by a.data desc
$$;

grant execute on function
  get_cliente_publico(uuid),
  get_processos_publicos(uuid),
  get_prazos_publicos(uuid, uuid),
  get_documentos_publicos(uuid, uuid),
  get_andamentos_publicos(uuid, uuid)
to anon;
