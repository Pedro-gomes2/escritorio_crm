// lib/storage.js
// Helpers para upload/download de documentos no bucket 'documentos' do Supabase Storage.

import { supabase } from '../supabase-config.js';
import { toast } from './ui.js';
import { uuidv4 } from './uuid.js';

const BUCKET = 'documentos';

/**
 * Retorna a URL pública (download direto) de um documento armazenado.
 * Bucket é público; segurança vem dos paths com UUID v4 (122 bits de entropia).
 */
export function publicUrl(storageKey) {
  if (!storageKey) return null;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(storageKey);
  return data?.publicUrl ?? null;
}

/**
 * Retorna link clicável pra um doc — funciona tanto pra URL externa quanto pra Storage.
 */
export function linkDocumento(doc) {
  if (!doc) return null;
  if (doc.storage_key) return publicUrl(doc.storage_key);
  return doc.url ?? null;
}

/**
 * Faz upload de um File. Cria a linha em `documentos` automaticamente.
 * @param {File} file
 * @param {{clienteId: string, processoId?: string|null, tipo?: string, visivel?: boolean}} opts
 * @returns {Promise<{ok: boolean, doc?: any, error?: string}>}
 */
export async function uploadDocumento(file, { clienteId, processoId = null, tipo = null, visivel = false }) {
  if (!file || !clienteId) return { ok: false, error: 'arquivo e cliente obrigatórios' };

  // Limite 50MB no bucket; checamos no front antes de tentar
  if (file.size > 50 * 1024 * 1024) {
    return { ok: false, error: 'Arquivo maior que 50 MB' };
  }

  // Sanitiza nome — mantém legibilidade, remove caracteres problemáticos
  const safeName = file.name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 100);
  const storageKey = `${clienteId}/${processoId ?? 'gerais'}/${uuidv4()}-${safeName}`;

  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(storageKey, file, { contentType: file.type, upsert: false });

  if (upErr) {
    return { ok: false, error: upErr.message };
  }

  const { data: doc, error: insErr } = await supabase.from('documentos').insert({
    cliente_id: clienteId,
    processo_id: processoId,
    nome: file.name,
    storage_key: storageKey,
    tamanho_bytes: file.size,
    mime_type: file.type || null,
    tipo,
    visivel_cliente: visivel,
    url: null,
  }).select().single();

  if (insErr) {
    // Rollback: apaga arquivo do storage
    await supabase.storage.from(BUCKET).remove([storageKey]);
    return { ok: false, error: insErr.message };
  }

  return { ok: true, doc };
}

/**
 * Apaga um documento (linha + arquivo do storage se houver).
 */
export async function deleteDocumento(doc) {
  if (!doc?.id) return { ok: false, error: 'doc inválido' };
  if (doc.storage_key) {
    await supabase.storage.from(BUCKET).remove([doc.storage_key]).catch(e => console.warn(e));
  }
  const { error } = await supabase.from('documentos').delete().eq('id', doc.id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Formata tamanho legível (1.2 MB, 340 KB, etc.)
 */
export function formatTamanho(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/**
 * Wires up a drop zone for file upload.
 * @param {HTMLElement} dropzone
 * @param {(files: FileList) => void} onFiles
 */
export function makeDropzone(dropzone, onFiles) {
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('drag-over');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    if (e.dataTransfer.files?.length) onFiles(e.dataTransfer.files);
  });
}

/**
 * Faz upload em paralelo de uma FileList. Mostra toast resumo.
 */
export async function uploadFiles(files, opts) {
  let ok = 0, err = 0;
  for (const f of files) {
    const r = await uploadDocumento(f, opts);
    if (r.ok) ok++; else { err++; toast(`${f.name}: ${r.error}`, 'erro'); }
  }
  if (ok > 0) toast(`${ok} arquivo(s) enviado(s)`, 'sucesso');
  return { ok, err };
}
