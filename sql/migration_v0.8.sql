-- ============================================================
-- Migration v0.8: Constraint de unicidade em andamentos
-- Previne duplicação ao rodar DataJud múltiplas vezes pro mesmo processo.
-- ============================================================

-- Adiciona constraint composta (processo_id + data + descricao)
-- Se já houver duplicatas, primeiro consolida.

-- Passo 1: remove duplicatas existentes (mantém a mais antiga)
delete from andamentos a using andamentos b
where a.id > b.id
  and a.processo_id = b.processo_id
  and a.data = b.data
  and a.descricao = b.descricao;

-- Passo 2: adiciona a constraint
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'andamentos_unico_evento'
  ) then
    alter table andamentos
      add constraint andamentos_unico_evento
      unique (processo_id, data, descricao);
  end if;
end $$;
