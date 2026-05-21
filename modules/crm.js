// modules/crm.js — v0.3
// Kanban de Leads com colunas dinâmicas (crm_colunas) + chat WhatsApp ao vivo.

import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink, data as fmtData } from '../lib/format.js';
import { listarColunas, abrirGerenciador } from '../lib/kanban-columns.js';
import { subscribeChanges } from '../lib/realtime.js';

let activeChatUnsubscribe = null;

export async function render(container) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const [colunas, leads] = await Promise.all([
    listarColunas('crm_colunas'),
    call(supabase.from('leads_crm').select('*').order('coluna_id').order('posicao')),
  ]);
  if (!leads) return;

  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>CRM de Leads</h1>
      <div style="display:flex;gap:8px;">
        <button class="btn-secondary" id="btn-gerenciar-cols">Gerenciar colunas</button>
        <button class="btn-primary" id="btn-novo-lead">+ Novo lead</button>
      </div>
    </header>
    <div class="kanban-tarefas" id="kanban"></div>`;

  const kanban = container.querySelector('#kanban');
  if (colunas.length === 0) {
    kanban.innerHTML = '<p style="color:var(--texto-suave)">Nenhuma coluna. Clique em "Gerenciar colunas" para criar.</p>';
  } else {
    for (const col of colunas) {
      const leadsCol = leads.filter(l => l.coluna_id === col.id);
      const colEl = el('div', { class: 'tarefa-col', dataset: { colid: col.id } });
      colEl.innerHTML = `
        <div class="tarefa-col-head">
          <div class="tarefa-col-titulo">
            <span style="width:8px;height:8px;border-radius:50%;background:${col.cor};display:inline-block;"></span>
            ${escapeHtml(col.nome)}
          </div>
          <span class="tarefa-col-contador">${leadsCol.length}</span>
        </div>`;
      const body = el('div', { class: 'tarefa-col-body' });
      leadsCol.forEach(lead => body.appendChild(makeLeadCard(lead, container, colunas)));
      colEl.appendChild(body);
      attachDrop(colEl, body, col.id);
      kanban.appendChild(colEl);
    }
  }

  container.querySelector('#btn-novo-lead').onclick = () =>
    openLeadModal(null, container, colunas);
  container.querySelector('#btn-gerenciar-cols').onclick = () => abrirGerenciador({
    tabelaColunas: 'crm_colunas',
    tabelaItens: 'leads_crm',
    fkItem: 'coluna_id',
    onChange: () => render(container),
  });
}

function makeLeadCard(lead, container, colunas) {
  const card = el('div', { class: 'tarefa-card', draggable: 'true', dataset: { id: lead.id } });
  if (lead.mensagens_nao_lidas > 0) card.classList.add('prazo-urgente');
  const wa = lead.telefone
    ? `<a class="btn-wa" href="${whatsappLink(lead.telefone, `Olá ${lead.nome}, sobre ${lead.assunto ?? ''}`)}" target="_blank" onclick="event.stopPropagation()">WA externo</a>`
    : '';
  const naoLidas = lead.mensagens_nao_lidas > 0
    ? `<span class="badge" style="background:var(--urgent);color:#fff;">${lead.mensagens_nao_lidas} nova(s)</span>`
    : '';
  card.innerHTML = `
    <div class="tarefa-card-titulo">${escapeHtml(lead.nome)}</div>
    <div class="tarefa-card-meta">
      ${lead.assunto ? `<span>💬 ${escapeHtml(lead.assunto)}</span>` : ''}
      ${lead.telefone ? `<span>📱 ${fmtTel(lead.telefone)}</span>` : ''}
      ${lead.ultima_mensagem_at ? `<span>⏱ ${fmtData(lead.ultima_mensagem_at)}</span>` : ''}
    </div>
    <div class="tarefa-card-footer">
      ${naoLidas || '<span></span>'}
      ${wa}
    </div>`;
  card.addEventListener('dragstart', (e) => {
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', lead.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('click', (e) => {
    if (e.target.closest('a, .btn-wa')) return;
    abrirPainelLead(lead, container, colunas);
  });
  return card;
}

function attachDrop(colEl, body, colunaId) {
  body.addEventListener('dragover', (e) => { e.preventDefault(); body.classList.add('drag-over'); });
  body.addEventListener('dragleave', () => body.classList.remove('drag-over'));
  body.addEventListener('drop', async (e) => {
    e.preventDefault(); body.classList.remove('drag-over');
    const id = e.dataTransfer.getData('text/plain');
    const card = document.querySelector(`.tarefa-card[data-id="${id}"]`);
    if (!card) return;
    body.appendChild(card);
    const posicao = Array.from(body.children).indexOf(card);
    const { error } = await supabase.from('leads_crm').update({ coluna_id: colunaId, posicao }).eq('id', id);
    if (error) { toast(error.message, 'erro'); render(document.getElementById('view-container')); }
    else {
      document.querySelectorAll('.tarefa-col').forEach(c => {
        const n = c.querySelectorAll('.tarefa-card').length;
        c.querySelector('.tarefa-col-contador').textContent = n;
      });
    }
  });
}

// ============================================================
// Painel lateral com chat
// ============================================================
async function abrirPainelLead(leadInicial, container, colunas) {
  if (activeChatUnsubscribe) { activeChatUnsubscribe(); activeChatUnsubscribe = null; }

  const overlay = document.createElement('div');
  overlay.className = 'panel-overlay';
  overlay.innerHTML = `
    <div class="panel">
      <header class="panel-header">
        <h2 id="panel-titulo">${escapeHtml(leadInicial.nome)}</h2>
        <button class="modal-close" id="panel-close" aria-label="Fechar">&times;</button>
      </header>
      <div class="panel-body">
        <aside class="panel-side" id="panel-side"></aside>
        <section class="chat-pane">
          <div class="chat-header" id="chat-header">
            ${leadInicial.wa_phone || leadInicial.telefone ? `📱 ${fmtTel(leadInicial.wa_phone || leadInicial.telefone)}` : '<span style="color:var(--texto-suave)">Sem número de WhatsApp</span>'}
          </div>
          <div class="chat-body" id="chat-body"><div class="spinner-wrap"><div class="spinner"></div></div></div>
          <div class="chat-input">
            <input id="chat-input" placeholder="${leadInicial.wa_phone || leadInicial.telefone ? 'Digite uma mensagem...' : 'Adicione um número de WhatsApp ao lead primeiro'}" ${!(leadInicial.wa_phone || leadInicial.telefone) ? 'disabled' : ''} />
            <button class="btn-primary" id="chat-send" ${!(leadInicial.wa_phone || leadInicial.telefone) ? 'disabled' : ''}>Enviar</button>
          </div>
        </section>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const fechar = () => {
    if (activeChatUnsubscribe) { activeChatUnsubscribe(); activeChatUnsubscribe = null; }
    overlay.remove();
    render(container);
  };
  overlay.querySelector('#panel-close').onclick = fechar;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) fechar(); });

  // Side: dados do lead
  renderSideLead(overlay.querySelector('#panel-side'), leadInicial, container, colunas, fechar);

  // Chat: histórico + realtime
  await carregarMensagens(leadInicial.id, overlay);

  // Marca como lidas
  await supabase.from('leads_crm').update({ mensagens_nao_lidas: 0 }).eq('id', leadInicial.id);

  // Realtime
  activeChatUnsubscribe = subscribeChanges(
    'crm_mensagens',
    `lead_id=eq.${leadInicial.id}`,
    (msg) => appendMensagem(overlay.querySelector('#chat-body'), msg),
    { onUpdate: (msg) => atualizarStatusMensagem(overlay.querySelector('#chat-body'), msg) },
  );

  // Enviar
  const inputEl = overlay.querySelector('#chat-input');
  const sendEl = overlay.querySelector('#chat-send');
  const enviar = async () => {
    const texto = inputEl.value.trim();
    if (!texto) return;
    inputEl.disabled = true; sendEl.disabled = true;
    const { error } = await enviarMensagemWhatsapp(leadInicial.id, texto);
    inputEl.disabled = false; sendEl.disabled = false;
    if (!error) inputEl.value = '';
    inputEl.focus();
  };
  sendEl?.addEventListener('click', enviar);
  inputEl?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });
}

function renderSideLead(side, lead, container, colunas, fechar) {
  side.innerHTML = `
    <h3 style="margin-bottom:12px;color:var(--gold-500);">Dados do lead</h3>
    <div class="form-row"><label>Nome</label><input id="s-nome" value="${escapeAttr(lead.nome)}"></div>
    <div class="form-row"><label>Telefone / WhatsApp</label><input id="s-tel" value="${escapeAttr(lead.telefone ?? lead.wa_phone ?? '')}"></div>
    <div class="form-row"><label>Assunto</label><textarea id="s-assunto" rows="3">${escapeHtml(lead.assunto ?? '')}</textarea></div>
    <div class="form-row"><label>Coluna</label><select id="s-col">${colunas.map(c => `<option value="${c.id}" ${c.id === lead.coluna_id ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`).join('')}</select></div>
    <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;">
      <button class="btn-primary" id="s-salvar">Salvar</button>
      <button class="btn-secondary" id="s-converter">→ Cliente</button>
      <button class="btn-danger" id="s-excluir">🗑 Excluir lead</button>
    </div>`;
  side.querySelector('#s-salvar').onclick = async () => {
    const payload = {
      nome: side.querySelector('#s-nome').value.trim(),
      telefone: side.querySelector('#s-tel').value.trim() || null,
      wa_phone: (side.querySelector('#s-tel').value.replace(/\D/g, '') || null),
      assunto: side.querySelector('#s-assunto').value.trim() || null,
      coluna_id: side.querySelector('#s-col').value,
    };
    if (!payload.nome) { toast('Nome obrigatório', 'erro'); return; }
    const { error } = await supabase.from('leads_crm').update(payload).eq('id', lead.id);
    if (error) toast(error.message, 'erro'); else toast('Lead atualizado', 'sucesso');
  };
  side.querySelector('#s-converter').onclick = async () => {
    if (!await confirmar('Converter este lead em cliente?')) return;
    const { data: cli, error } = await supabase.from('clientes').insert({
      nome: lead.nome, telefone: lead.telefone ?? lead.wa_phone, observacoes: lead.assunto,
    }).select().single();
    if (error) { toast(error.message, 'erro'); return; }
    await supabase.from('leads_crm').update({ cliente_id: cli.id }).eq('id', lead.id);
    toast('Convertido em cliente', 'sucesso');
    fechar();
    location.hash = `#clientes/${cli.id}`;
  };
  side.querySelector('#s-excluir').onclick = async () => {
    if (!await confirmar('Excluir este lead e todo o histórico de mensagens?')) return;
    const { error } = await supabase.from('leads_crm').delete().eq('id', lead.id);
    if (error) { toast(error.message, 'erro'); return; }
    toast('Lead excluído', 'sucesso');
    fechar();
  };
}

async function carregarMensagens(leadId, overlay) {
  const body = overlay.querySelector('#chat-body');
  const { data: msgs } = await supabase.from('crm_mensagens')
    .select('*').eq('lead_id', leadId).order('created_at');
  body.innerHTML = '';
  if (!msgs || msgs.length === 0) {
    body.innerHTML = '<p style="color:var(--texto-suave);text-align:center;margin-top:40px;">Nenhuma mensagem ainda.</p>';
    return;
  }
  msgs.forEach(m => appendMensagem(body, m, false));
  body.scrollTop = body.scrollHeight;
}

function appendMensagem(body, msg, scroll = true) {
  // remove placeholder "nenhuma msg" se existir
  if (body.querySelector('p')) body.innerHTML = '';
  // evita duplicar (realtime + insert local)
  if (body.querySelector(`[data-msg="${msg.id}"]`)) return;
  const wrap = document.createElement('div');
  wrap.className = `chat-bubble-wrap ${msg.direcao}`;
  wrap.dataset.msg = msg.id;
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${msg.direcao}`;
  bubble.innerHTML = `
    ${escapeHtml(msg.texto ?? '(mídia)')}
    <div class="chat-meta">${new Date(msg.created_at).toLocaleString('pt-BR')} · <span data-status>${msg.status}</span></div>`;
  wrap.appendChild(bubble);
  body.appendChild(wrap);
  if (scroll) body.scrollTop = body.scrollHeight;
}

function atualizarStatusMensagem(body, msg) {
  const node = body.querySelector(`[data-msg="${msg.id}"] [data-status]`);
  if (node) node.textContent = msg.status;
}

/**
 * Função pública pedida na spec: envia mensagem via Edge Function.
 */
export async function enviarMensagemWhatsapp(leadId, texto) {
  const { data, error } = await supabase.functions.invoke('whatsapp-send', {
    body: { lead_id: leadId, texto },
  });
  if (error) {
    toast(`Falha ao enviar: ${error.message}`, 'erro');
    return { error };
  }
  if (data?.simulado) toast('Modo simulação (sem credenciais Meta)', 'info');
  return { data };
}

async function openLeadModal(lead, container, colunas) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="m-nome" value="${escapeAttr(lead?.nome ?? '')}" required></div>
    <div class="form-row"><label>Telefone (com DDD)</label><input id="m-tel" value="${escapeAttr(lead?.telefone ?? '')}" placeholder="11987654321"></div>
    <div class="form-row"><label>Assunto</label><textarea id="m-assunto" rows="3">${escapeHtml(lead?.assunto ?? '')}</textarea></div>
    <div class="form-row"><label>Coluna</label><select id="m-col">${colunas.map(c => `<option value="${c.id}" ${c.id === (lead?.coluna_id ?? colunas[0]?.id) ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`).join('')}</select></div>`;
  const ok = await modal({
    titulo: lead ? 'Editar lead' : 'Novo lead',
    conteudo: form,
    textoConfirm: lead ? 'Salvar' : 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#m-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const tel = b.querySelector('#m-tel').value.trim() || null;
      const payload = {
        nome,
        telefone: tel,
        wa_phone: tel ? tel.replace(/\D/g, '') : null,
        assunto: b.querySelector('#m-assunto').value.trim() || null,
        coluna_id: b.querySelector('#m-col').value || null,
        etapa: 'novo_contato',
      };
      const q = lead
        ? supabase.from('leads_crm').update(payload).eq('id', lead.id)
        : supabase.from('leads_crm').insert(payload);
      const { error } = await q;
      if (error) { toast(error.message, 'erro'); return false; }
      toast(lead ? 'Lead atualizado' : 'Lead criado', 'sucesso');
      return true;
    },
  });
  if (ok) render(container);
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
