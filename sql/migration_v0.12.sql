-- ============================================================
-- Migration v0.12: portal_url em escritorio
-- Pra workflows do n8n gerarem links pro portal externo do cliente.
-- ============================================================

alter table escritorio
  add column if not exists portal_url text default 'http://localhost:5173';

-- Se já tem registro, garante valor default
update escritorio
  set portal_url = coalesce(portal_url, 'http://localhost:5173')
  where id = 1;
