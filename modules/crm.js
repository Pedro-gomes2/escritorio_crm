// modules/crm.js — v0.3
// Kanban de Leads com colunas dinâmicas (crm_colunas) + chat WhatsApp ao vivo.

import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar, skeleton } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink, data as fmtData } from '../lib/format.js';
import { listarColunas, abrirGerenciador } from '../lib/kanban-columns.js';
import { subscribeChanges } from '../lib/realtime.js';
import { abrirMenuAutomacoes } from '../lib/automacao.js';
import { tagsDoLead, renderChipsTags, abrirModalGerenciarTags } from '../lib/tags.js';

let activeChatUnsubscribe = null;
let leadsRealtimeUnsub = null;
const leadsRecemChegados = new Set();

export async function render(container) {
  // Cleanup de subscription anterior antes de re-renderizar
  if (leadsRealtimeUnsub) { leadsRealtimeUnsub(); leadsRealtimeUnsub = null; }

  skeleton(container, 'cards', 4);
  const [colunas, leads, leadTagsRaw, membrosResp] = await Promise.all([
    listarColunas('crm_colunas'),
    call(supabase.from('leads_crm').select('*, membros(id, nome, cor)').order('coluna_id').order('posicao')),
    supabase.from('lead_tags').select('lead_id, tags(*)'),
    supabase.from('membros').select('id, nome, cor').eq('ativo', true).order('nome'),
  ]);
  if (!leads) return;
  // Index de tags por lead pra renderizar nos cards
  const tagsByLead = {};
  (leadTagsRaw.data ?? []).forEach(r => {
    if (!tagsByLead[r.lead_id]) tagsByLead[r.lead_id] = [];
    if (r.tags) tagsByLead[r.lead_id].push(r.tags);
  });
  const membros = membrosResp.data ?? [];

  // Realtime: novos leads (via workflow n8n / WhatsApp) atualizam UI em tempo real
  leadsRealtimeUnsub = subscribeChanges('leads_crm', undefined,
    (lead) => {
      // Marca pra render destacar como recém-chegado por alguns segundos
      leadsRecemChegados.add(lead.id);
      setTimeout(() => leadsRecemChegados.delete(lead.id), 8000);
      const origemTxt = { whatsapp: 'WhatsApp', form: 'formulário', api: 'API' }[lead.origem] || 'externo';
      toast(`🔔 Novo lead via ${origemTxt}: ${lead.nome}`, 'sucesso');
      render(container);
    },
    { onUpdate: () => render(container) }
  );

  // Stats
  const totalLeads = leads.length;
  const novosHoje = leads.filter(l => {
    if (!l.created_at) return false;
    const d = new Date(l.created_at);
    return d.toDateString() === new Date().toDateString();
  }).length;
  const semResp = leads.filter(l => !l.responsavel_id).length;
  const ultimaCol = colunas[colunas.length - 1];
  const fechados = ultimaCol ? leads.filter(l => l.coluna_id === ultimaCol.id).length : 0;
  const taxaConv = totalLeads > 0 ? Math.round((fechados / totalLeads) * 100) : 0;

  container.innerHTML = `
    <div class="crm-hero">
      <div>
        <h1 style="margin:0;">CRM de Leads</h1>
        <div class="crm-stats">
          <span class="t-stat"><strong>${totalLeads}</strong> leads</span>
          <span class="t-stat ${novosHoje > 0 ? 't-stat-warn' : ''}"><strong>${novosHoje}</strong> hoje</span>
          <span class="t-stat ${semResp > 0 ? 't-stat-warn' : ''}"><strong>${semResp}</strong> sem responsável</span>
          <span class="t-stat"><strong>${taxaConv}%</strong> conversão</span>
        </div>
      </div>
      <div class="crm-hero-actions">
        <a class="btn-secondary" href="#crm-dashboard" aria-label="Ver dashboard do CRM">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
          Dashboard
        </a>
        <button class="btn-secondary" id="btn-gerenciar-cols" aria-label="Gerenciar colunas">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="18"/><rect x="10" y="3" width="6" height="12"/><rect x="17" y="3" width="4" height="8"/></svg>
          Colunas
        </button>
        <button class="btn-primary" id="btn-novo-lead" aria-label="Novo lead">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Novo lead
        </button>
      </div>
    </div>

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
      leadsCol.forEach(lead => body.appendChild(makeLeadCard(lead, container, colunas, tagsByLead[lead.id] ?? [], membros)));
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

function makeLeadCard(lead, container, colunas, tags = [], membros = []) {
  const card = el('div', { class: 'tarefa-card lead-card', draggable: 'true', dataset: { id: lead.id } });
  if (lead.mensagens_nao_lidas > 0) card.classList.add('prazo-urgente');
  if (leadsRecemChegados.has(lead.id)) card.classList.add('lead-recem-chegado');

  const origemMeta = {
    whatsapp: { icon: '📱', cor: '#25d366', label: 'WhatsApp' },
    form: { icon: '📝', cor: '#3b82f6', label: 'Formulário' },
    api: { icon: '🔌', cor: '#a855f7', label: 'API' },
    import: { icon: '📥', cor: '#9ca3af', label: 'Importado' },
    manual: { icon: '✋', cor: '#9ca3af', label: 'Manual' },
  };
  const origem = origemMeta[lead.origem] || { icon: '', cor: 'var(--gold-500)', label: lead.origem || '' };
  const naoLidas = lead.mensagens_nao_lidas > 0
    ? `<span class="lead-novas" title="${lead.mensagens_nao_lidas} mensagens não lidas">${lead.mensagens_nao_lidas}</span>`
    : '';
  const wa = lead.telefone
    ? `<a class="btn-icon" href="${whatsappLink(lead.telefone, `Olá ${escapeAttr(lead.nome)}`)}" target="_blank" title="Abrir WhatsApp externo" aria-label="Abrir WhatsApp" onclick="event.stopPropagation()">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
      </a>`
    : '';
  const resp = lead.membros;
  const iniciais = resp ? resp.nome.split(' ').slice(0, 2).map(x => x[0]).join('').toUpperCase() : '?';
  const respAvatar = resp
    ? `<span class="tarefa-avatar" style="background:${resp.cor ?? '#c9a961'};" title="Responsável: ${escapeAttr(resp.nome)}">${iniciais}</span>`
    : `<span class="tarefa-avatar tarefa-avatar-empty" title="Sem responsável">?</span>`;

  card.style.setProperty('--card-accent', origem.cor);

  card.innerHTML = `
    <div class="tarefa-card-bar" style="background:${origem.cor};"></div>
    <div class="tarefa-card-body">
      <div class="lead-card-top">
        <div class="lead-card-nome">${escapeHtml(lead.nome || 'Sem nome')}</div>
        ${origem.icon ? `<span class="lead-origem-badge" style="color:${origem.cor};background:${origem.cor}22;" title="Origem: ${escapeAttr(origem.label)}">${origem.icon}</span>` : ''}
      </div>
      ${tags.length ? `<div class="lead-card-tags">${renderChipsTags(tags)}</div>` : ''}
      ${lead.assunto ? `<div class="lead-card-assunto">${escapeHtml(lead.assunto)}</div>` : ''}
      <div class="lead-card-info">
        ${lead.telefone ? `<span class="lead-info-item">📞 ${escapeHtml(fmtTel(lead.telefone))}</span>` : ''}
        ${lead.ultima_mensagem_at ? `<span class="lead-info-item">⏱ ${escapeHtml(fmtData(lead.ultima_mensagem_at))}</span>` : ''}
      </div>
      <div class="tarefa-card-footer">
        <div class="lead-card-footer-left">${naoLidas}</div>
        <div class="tarefa-card-actions">
          ${wa}
          ${respAvatar}
        </div>
      </div>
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

  // Pre-carrega snippets ativos (texto rápido) e membros (pro select de responsável)
  const [{ data: snippetsData }, { data: membrosData }] = await Promise.all([
    supabase.from('chat_snippets').select('*').eq('ativo', true).order('posicao'),
    supabase.from('membros').select('id, nome, cor').eq('ativo', true).order('nome'),
  ]);
  const snippets = snippetsData ?? [];
  window.__crmMembrosCache = membrosData ?? [];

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
          <div id="chat-snippets" class="chat-snippets">
            ${snippets.map(s => `<button class="snippet-btn" data-snippet-id="${s.id}" title="${escapeAttr(s.texto)}" style="border-left-color:${s.cor};">${escapeHtml(s.titulo)}</button>`).join('')}
          </div>
          <div class="chat-input">
            <input id="chat-input" placeholder="${leadInicial.wa_phone || leadInicial.telefone ? 'Digite ou use / pra snippets...' : 'Adicione um número de WhatsApp ao lead primeiro'}" ${!(leadInicial.wa_phone || leadInicial.telefone) ? 'disabled' : ''} />
            <button class="btn-primary" id="chat-send" ${!(leadInicial.wa_phone || leadInicial.telefone) ? 'disabled' : ''}>Enviar</button>
          </div>
        </section>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  // Snippets: click cola texto no input
  overlay.querySelectorAll('.snippet-btn').forEach(btn => btn.onclick = () => {
    const s = snippets.find(x => x.id === btn.dataset.snippetId);
    if (!s) return;
    const inp = overlay.querySelector('#chat-input');
    inp.value = s.texto;
    inp.focus();
  });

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
    // Normaliza pra formato internacional (com 55 na frente se faltar)
    const numeroBruto = leadInicial.wa_phone || leadInicial.telefone || '';
    const numeroLimpo = String(numeroBruto).replace(/\D/g, '');
    const waPhone = numeroLimpo.startsWith('55') ? numeroLimpo : '55' + numeroLimpo;
    const { error } = await enviarMensagemWhatsapp(leadInicial.id, texto, waPhone);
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
    <div class="form-row"><label>Responsável</label><select id="s-resp">
      <option value="">—</option>
      ${colunas && Array.isArray(window.__crmMembrosCache) ? window.__crmMembrosCache.map(m => `<option value="${m.id}" ${m.id === lead.responsavel_id ? 'selected' : ''}>${escapeHtml(m.nome)}</option>`).join('') : ''}
    </select></div>
    <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;">
      <button class="btn-primary" id="s-salvar">Salvar</button>
      <button class="btn-secondary" id="s-tags">🏷 Tags</button>
      <button class="btn-secondary" id="s-automacoes">⚡ Automações</button>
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
      responsavel_id: side.querySelector('#s-resp')?.value || null,
    };
    if (!payload.nome) { toast('Nome obrigatório', 'erro'); return; }
    const { error } = await supabase.from('leads_crm').update(payload).eq('id', lead.id);
    if (error) toast(error.message, 'erro'); else toast('Lead atualizado', 'sucesso');
  };
  side.querySelector('#s-tags').onclick = () =>
    abrirModalGerenciarTags(lead.id, 'lead_tags', () => render(container));
  side.querySelector('#s-automacoes').onclick = () =>
    abrirMenuAutomacoes('lead', lead.id, { lead });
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

const TIPO_ICONS = { imagem: '📷', audio: '🎵', video: '🎥', documento: '📎' };
const TIPO_LABELS = { imagem: 'Imagem', audio: 'Áudio', video: 'Vídeo', documento: 'Documento' };
const SUPABASE_PUBLIC_BASE = 'https://gfaspbpuezdehibollrn.supabase.co/storage/v1/object/public/chat_midia/';

function midiaPublicUrl(msg) {
  if (msg.midia_url) return msg.midia_url;
  if (msg.storage_key) return SUPABASE_PUBLIC_BASE + msg.storage_key;
  return null;
}

function renderMidiaBadge(msg) {
  if (msg.tipo === 'texto' || !msg.tipo) return '';
  const icon = TIPO_ICONS[msg.tipo] ?? '📎';
  const label = TIPO_LABELS[msg.tipo] ?? msg.tipo;
  const url = midiaPublicUrl(msg);
  // Mídia inline quando temos URL
  if (url) {
    if (msg.tipo === 'imagem') {
      return `<a href="${url}" target="_blank"><img src="${url}" style="max-width:280px;max-height:280px;border-radius:6px;display:block;" loading="lazy"/></a>`;
    }
    if (msg.tipo === 'audio') {
      const tx = msg.transcricao ? `<div class="chat-transcricao">🎙️ <em>${escapeHtml(msg.transcricao)}</em></div>` : '';
      return `<audio controls src="${url}" style="width:280px;display:block;margin-bottom:6px;"></audio>${tx}`;
    }
    if (msg.tipo === 'video') {
      return `<video controls src="${url}" style="max-width:280px;max-height:280px;border-radius:6px;display:block;"></video>`;
    }
    // documento
    const fname = msg.midia_filename || 'arquivo';
    return `<a class="chat-doc-link" href="${url}" target="_blank">📎 <strong>${escapeHtml(fname)}</strong> <span style="opacity:0.7;font-size:11px;">↗</span></a>`;
  }
  // Sem URL ainda — mostra placeholder
  return `<div class="chat-media-badge" title="Mídia ${msg.tipo}">
    <span style="font-size:18px;">${icon}</span>
    <span><strong>${label}</strong> <span style="opacity:0.6;font-size:11px;">(processando...)</span></span>
  </div>`;
}

function renderStatusTicks(status, direcao) {
  if (direcao !== 'enviada') return '';
  const map = {
    enviado: '<span class="msg-tick" title="Enviado">✓</span>',
    entregue: '<span class="msg-tick msg-tick-double" title="Entregue">✓✓</span>',
    lido: '<span class="msg-tick msg-tick-double msg-tick-read" title="Lido">✓✓</span>',
    erro: '<span class="msg-tick msg-tick-error" title="Falhou">⚠</span>',
  };
  return map[status] || '';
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
  const midiaBadge = renderMidiaBadge(msg);
  const textoExibir = msg.texto && msg.texto !== `[${msg.tipo}]` ? escapeHtml(msg.texto) : '';
  bubble.innerHTML = `
    ${midiaBadge}
    ${textoExibir ? `<div>${textoExibir}</div>` : ''}
    <div class="chat-meta">${new Date(msg.created_at).toLocaleString('pt-BR')} ${renderStatusTicks(msg.status, msg.direcao)}</div>`;
  wrap.appendChild(bubble);
  body.appendChild(wrap);
  if (scroll) body.scrollTop = body.scrollHeight;
}

function atualizarStatusMensagem(body, msg) {
  const wrap = body.querySelector(`[data-msg="${msg.id}"]`);
  if (!wrap) return;
  const meta = wrap.querySelector('.chat-meta');
  if (meta) {
    // Re-renderiza meta com novo status
    const created = new Date(msg.created_at).toLocaleString('pt-BR');
    meta.innerHTML = `${created} ${renderStatusTicks(msg.status, msg.direcao)}`;
  }
}

// URL do workflow "CRM - Responder via WhatsApp" no n8n.
// Esse workflow envia via Evolution + registra mensagem em crm_mensagens.
// Trocar pra outra URL aqui se mudar a infra do n8n.
const RESPONDER_WEBHOOK = 'https://pedrogomes22.app.n8n.cloud/webhook/responder-whatsapp';

/**
 * Envia mensagem WhatsApp via webhook do n8n.
 * O n8n cuida de: chamar Evolution + inserir em crm_mensagens (com Realtime,
 * a mensagem aparece sozinha no chat).
 *
 * @param {string} leadId
 * @param {string} texto
 * @param {string} waPhone - número no formato internacional (5521999998888)
 */
export async function enviarMensagemWhatsapp(leadId, texto, waPhone) {
  if (!waPhone) {
    toast('Lead sem número de WhatsApp cadastrado', 'erro');
    return { error: new Error('sem wa_phone') };
  }
  try {
    const r = await fetch(RESPONDER_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: leadId, wa_phone: waPhone, texto }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json().catch(() => ({}));
    if (data?.ok === false) throw new Error(data.erro || 'falha desconhecida');
    return { data };
  } catch (e) {
    toast(`Falha ao enviar: ${e.message}`, 'erro');
    return { error: e };
  }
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
