-- ============================================================
-- Migration v0.18 — campos adicionais cliente
-- ============================================================

alter table clientes
  add column if not exists profissao text,
  add column if not exists estado_civil text check (estado_civil in (
    'solteiro','casado','divorciado','viuvo','uniao_estavel','separado'
  )),
  add column if not exists rg text,
  add column if not exists nacionalidade text default 'Brasileira',
  add column if not exists data_nascimento date;

-- Index pra busca por profissão
create index if not exists idx_clientes_profissao on clientes(profissao);
