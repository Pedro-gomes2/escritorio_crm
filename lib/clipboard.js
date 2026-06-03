// lib/clipboard.js
// Helper de copy text com fallback para contextos não-secure (http via IP).

import { toast } from './ui.js';

/**
 * Copia texto pra clipboard com fallback robusto.
 * @param {string} texto
 * @param {string} [msgSucesso='Link copiado']
 * @returns {Promise<boolean>}
 */
export async function copiarTexto(texto, msgSucesso = 'Link copiado') {
  // Path feliz: secure context (HTTPS ou localhost)
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(texto);
      toast(msgSucesso, 'sucesso');
      return true;
    } catch (_) { /* segue pro fallback */ }
  }
  // Fallback: textarea temporário + execCommand (funciona em http/IP)
  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) {
      toast(msgSucesso, 'sucesso');
      return true;
    }
  } catch (_) { /* segue */ }
  toast('Não foi possível copiar. Selecione o texto manualmente.', 'erro');
  return false;
}
