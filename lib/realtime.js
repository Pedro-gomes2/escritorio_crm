// lib/realtime.js
// Helper para subscrever canais Supabase Realtime com cleanup automático.

import { supabase } from '../supabase-config.js';

/**
 * Subscreve INSERTs (e opcionalmente UPDATEs) numa tabela com filtro,
 * chamando onChange(payload) a cada evento.
 * Retorna função de unsubscribe.
 *
 * @param {string} tabela - nome da tabela
 * @param {string} filter - filtro pgrst (ex: 'lead_id=eq.<uuid>')
 * @param {(payload: any) => void} onInsert
 * @param {{ onUpdate?: (payload:any)=>void }} opts
 */
export function subscribeChanges(tabela, filter, onInsert, opts = {}) {
  const channel = supabase
    .channel(`rt-${tabela}-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: tabela, filter }, (p) => onInsert(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: tabela, filter }, (p) => opts.onUpdate?.(p.new))
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}
