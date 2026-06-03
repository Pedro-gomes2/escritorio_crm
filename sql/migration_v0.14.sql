-- ============================================================
-- Migration v0.14: campos para mídia + transcrição em crm_mensagens
-- ============================================================

alter table crm_mensagens
  add column if not exists storage_key text,
  add column if not exists midia_filename text,
  add column if not exists midia_mimetype text,
  add column if not exists midia_size_bytes bigint,
  add column if not exists transcricao text;

-- Bucket público para mídia de chat (separado do bucket de documentos jurídicos)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat_midia', 'chat_midia', true, 25 * 1024 * 1024, null)
on conflict (id) do update set public = true;

-- Permissões: authenticated CRUD livre, anon pode SELECT (público pra render)
drop policy if exists "auth_chat_midia_all" on storage.objects;
create policy "auth_chat_midia_all" on storage.objects
  for all to authenticated
  using (bucket_id = 'chat_midia')
  with check (bucket_id = 'chat_midia');
