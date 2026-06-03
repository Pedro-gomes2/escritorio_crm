// lib/automacao.js
// Camada genérica pra disparar webhooks (n8n, Zapier, Make, etc.) do CRM.

import { supabase } from '../supabase-config.js';
import { toast, modal, el } from './ui.js';

/**
 * Lista automações ativas pra um contexto (+ global).
 * @param {'cliente'|'processo'|'lead'|'tarefa'} contexto
 */
export async function listarPorContexto(contexto) {
  const { data, error } = await supabase
    .from('automacoes')
    .select('*')
    .eq('ativo', true)
    .in('contexto', [contexto, 'global'])
    .order('nome');
  if (error) { console.error(error); return []; }
  return data ?? [];
}

/**
 * Monta o payload que vai pro webhook baseado no contexto.
 */
function montarPayload(contextoTipo, dados) {
  const base = {
    fonte: 'kelly-crm',
    versao: 'v0.7',
    tipo: contextoTipo,
    timestamp: new Date().toISOString(),
  };
  return { ...base, ...dados };
}

/**
 * Dispara um webhook. Retorna {ok, status, body, erro, ms}.
 */
export async function dispararWebhook(automacao, contextoTipo, contextoId, dados) {
  const t0 = performance.now();
  const payload = montarPayload(contextoTipo, dados);

  try {
    const r = await fetch(automacao.webhook_url, {
      method: automacao.metodo || 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(automacao.headers_extra || {}),
      },
      body: automacao.metodo === 'GET' ? undefined : JSON.stringify(payload),
    });
    const body = await r.text();
    const ms = Math.round(performance.now() - t0);
    const result = {
      ok: r.ok,
      status: r.status,
      body: body.slice(0, 2000),
      erro: r.ok ? null : `HTTP ${r.status}`,
      ms,
    };
    // Log assíncrono (não bloqueia UI)
    supabase.from('automacoes_log').insert({
      automacao_id: automacao.id,
      contexto_tipo: contextoTipo,
      contexto_id: contextoId,
      payload,
      status: r.ok ? 'ok' : 'erro',
      resposta_status: r.status,
      resposta_body: body.slice(0, 2000),
      erro: r.ok ? null : `HTTP ${r.status}`,
      duracao_ms: ms,
    }).then(() => {}).catch(() => {});
    return result;
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    const erro = e.message || String(e);
    supabase.from('automacoes_log').insert({
      automacao_id: automacao.id,
      contexto_tipo: contextoTipo,
      contexto_id: contextoId,
      payload,
      status: 'erro',
      erro,
      duracao_ms: ms,
    }).then(() => {}).catch(() => {});
    return { ok: false, erro, ms };
  }
}

/**
 * Abre dropdown pro user escolher qual automação disparar no contexto atual.
 * @param {'cliente'|'processo'|'lead'|'tarefa'} contextoTipo
 * @param {string} contextoId
 * @param {object} dadosPayload - dados específicos do contexto (vão no body do webhook)
 */
export async function abrirMenuAutomacoes(contextoTipo, contextoId, dadosPayload) {
  const lista = await listarPorContexto(contextoTipo);
  if (lista.length === 0) {
    toast('Nenhuma automação cadastrada. Vá em Configurações → Automações.', 'info');
    return;
  }
  const wrap = el('div');
  wrap.innerHTML = lista.map(a => `
    <button class="btn-secondary aut-item" data-id="${a.id}" style="display:flex;width:100%;align-items:center;gap:10px;padding:12px;text-align:left;margin-bottom:6px;">
      <span style="font-size:20px;">${escapeHtml(a.icone ?? '⚡')}</span>
      <span style="flex:1;">
        <div style="font-weight:600;">${escapeHtml(a.nome)}</div>
        ${a.descricao ? `<div style="font-size:11px;color:var(--texto-suave);">${escapeHtml(a.descricao)}</div>` : ''}
      </span>
    </button>`).join('');

  // Wirea os click handlers ANTES de abrir o modal, senão o forEach roda
  // só depois do modal fechar (await bloquearia).
  wrap.querySelectorAll('.aut-item').forEach(b => b.addEventListener('click', async () => {
    const aut = lista.find(x => x.id === b.dataset.id);
    document.querySelector('.modal-overlay')?.remove();
    if (!aut) return;
    b.disabled = true;
    const r = await dispararWebhook(aut, contextoTipo, contextoId, dadosPayload);
    if (r.ok) toast(`✅ ${aut.nome} disparada (${r.ms}ms)`, 'sucesso');
    else toast(`❌ Falhou: ${r.erro}`, 'erro');
  }));

  await modal({
    titulo: 'Disparar automação',
    conteudo: wrap,
    textoConfirm: 'Fechar',
    textoCancel: '',
    onConfirm: () => true,
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
