-- ============================================================
-- Migration v0.4: integração com Google Calendar
-- Adiciona google_event_id em prazos_audiencias e tarefas.
-- ============================================================

alter table prazos_audiencias
  add column if not exists google_event_id text,
  add column if not exists google_synced_at timestamptz;

alter table tarefas
  add column if not exists google_event_id text,
  add column if not exists google_synced_at timestamptz;

create index if not exists idx_prazos_google on prazos_audiencias(google_event_id) where google_event_id is not null;
create index if not exists idx_tarefas_google on tarefas(google_event_id) where google_event_id is not null;

-- Tabela de log de sync (debug)
create table if not exists calendar_sync_log (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('prazo','tarefa')),
  ref_id uuid not null,
  acao text not null check (acao in ('create','update','delete')),
  status text not null check (status in ('ok','erro')),
  google_event_id text,
  erro_detalhe text,
  created_at timestamptz not null default now()
);
create index if not exists idx_calendar_log_ref on calendar_sync_log(tipo, ref_id, created_at);

alter table calendar_sync_log enable row level security;
drop policy if exists "auth_all" on calendar_sync_log;
create policy "auth_all" on calendar_sync_log for all to authenticated using (true) with check (true);
