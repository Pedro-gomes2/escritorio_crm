// lib/calendar.js
// Helper para sincronizar prazos e tarefas com o Google Calendar
// via Edge Function `calendar-sync`. Fire-and-forget (não bloqueia UI).

import { supabase } from '../supabase-config.js';

let _enabled = null;

/**
 * Verifica (uma vez por sessão) se a integração está configurada.
 * Sem credenciais Google, as chamadas seriam puro overhead.
 * Estratégia simples: tenta uma chamada-stub e cache do resultado.
 */
async function isEnabled() {
  if (_enabled !== null) return _enabled;
  // Heurística: tenta ler do localStorage uma flag que o user ativou em config.
  // Default: tenta — se a func não estiver deployada, falha silenciosa.
  _enabled = localStorage.getItem('google_calendar_sync') !== 'false';
  return _enabled;
}

export function setEnabled(on) {
  localStorage.setItem('google_calendar_sync', on ? 'true' : 'false');
  _enabled = on;
}

/**
 * Dispara sync no Google Calendar. Não bloqueia a UI.
 * @param {'prazo'|'tarefa'} tipo
 * @param {string} id - uuid do registro
 * @param {'create'|'update'|'delete'} acao
 */
export async function syncCalendar(tipo, id, acao) {
  if (!await isEnabled()) return;
  // Fire-and-forget: não esperamos o resultado
  supabase.functions.invoke('calendar-sync', {
    body: { tipo, id, acao },
  }).catch((e) => {
    console.warn('[calendar-sync] falhou silenciosamente', e);
  });
}
