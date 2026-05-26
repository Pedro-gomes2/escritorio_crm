-- ============================================================
-- Migration v0.5: Upload nativo via Supabase Storage
-- ============================================================

-- Colunas novas em documentos
alter table documentos
  add column if not exists storage_key text,
  add column if not exists tamanho_bytes bigint,
  add column if not exists mime_type text;

-- url passa a ser nullable (era not null) — agora pode ter storage_key OU url
alter table documentos alter column url drop not null;

-- Bucket de documentos (público de download — paths em UUID protegem)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documentos',
  'documentos',
  true,
  52428800, -- 50 MB
  null
)
on conflict (id) do update set public = true;

-- RLS no storage: authenticated faz CRUD livre
drop policy if exists "auth_select" on storage.objects;
drop policy if exists "auth_insert" on storage.objects;
drop policy if exists "auth_update" on storage.objects;
drop policy if exists "auth_delete" on storage.objects;

create policy "auth_select" on storage.objects for select to authenticated using (bucket_id = 'documentos');
create policy "auth_insert" on storage.objects for insert to authenticated with check (bucket_id = 'documentos');
create policy "auth_update" on storage.objects for update to authenticated using (bucket_id = 'documentos');
create policy "auth_delete" on storage.objects for delete to authenticated using (bucket_id = 'documentos');
