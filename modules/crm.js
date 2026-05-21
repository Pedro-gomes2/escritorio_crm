import { supabase } from '../supabase-config.js';
import { call, modal, toast, el } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink } from '../lib/format.js';

const ETAPAS = [
  { key: 'novo_contato', label: 'Novo Contato' },
  { key: 'reuniao_agendada', label: 'Reunião Agendada' },
  { key: 'proposta_enviada', label: 'Proposta Enviada' },
  { key: 'aguardando_documentacao', label: 'Aguardando Documentação' },
  { key: 'contrato_fechado', label: 'Contrato Fechado' },
];

export async function render(container) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const leads = await call(
    supabase.from('leads_crm').select('*').order('etapa').order('posicao')
  );
  if (!leads) return;
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>CRM de Leads</h1>
      <button class="btn-primary" id="btn-novo-lead">+ Novo lead</button>
    </header>
    <div class="kanban" id="kanban"></div>`;
  const kanban = container.querySelector('#kanban');
  for (const etapa of ETAPAS) {
    const leadsEtapa = leads.filter(l => l.etapa === etapa.key);
    const col = el('div', { class: 'kanban-col', dataset: { etapa: etapa.key } });
    col.innerHTML = `<div class="kanban-col-head"><span>${etapa.label}</span><span>${leadsEtapa.length}</span></div>`;
    const body = el('div', { class: 'kanban-col-body' });
    leadsEtapa.forEach(lead => body.appendChild(makeCard(lead, container)));
    col.appendChild(body);
    attachDropZone(col, body);
    kanban.appendChild(col);
  }
  container.querySelector('#btn-novo-lead').onclick = () => openLeadModal(null, container);
}

function makeCard(lead, container) {
  const wa = lead.telefone
    ? `<a class="btn-wa" href="${whatsappLink(lead.telefone, `Olá ${lead.nome}, sobre ${lead.assunto ?? ''}`)}" target="_blank">WhatsApp</a>`
    : '';
  const card = el('div', { class: 'lead-card', draggable: 'true', dataset: { id: lead.id } });
  card.innerHTML = `
    <div class="lead-card-nome">${escapeHtml(lead.nome)}</div>
    <div class="lead-card-assunto">${escapeHtml(lead.assunto ?? '')}</div>
    <div class="lead-card-assunto">${fmtTel(lead.telefone)}</div>
    <div class="lead-card-actions">
      ${wa}
      <button class="btn-icon" data-action="editar" title="Editar">✏️</button>
      <button class="btn-icon" data-action="converter" title="Converter em cliente">→</button>
    </div>`;
  card.addEventListener('dragstart', (e) => {
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', lead.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.querySelector('[data-action="editar"]').onclick = () => openLeadModal(lead, container);
  card.querySelector('[data-action="converter"]').onclick = () => converterEmCliente(lead, container);
  return card;
}

function attachDropZone(col, body) {
  col.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
  col.addEventListener('drop', async (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    const card = document.querySelector(`.lead-card[data-id="${id}"]`);
    if (!card) return;
    const novaEtapa = col.dataset.etapa;
    body.appendChild(card);
    const posicao = Array.from(body.children).indexOf(card);
    const { error } = await supabase.from('leads_crm').update({ etapa: novaEtapa, posicao }).eq('id', id);
    if (error) { toast(error.message, 'erro'); render(document.getElementById('view-container')); }
  });
}

async function openLeadModal(lead, container) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome</label><input id="m-nome" value="${escapeAttr(lead?.nome ?? '')}" required></div>
    <div class="form-row"><label>Telefone</label><input id="m-tel" value="${escapeAttr(lead?.telefone ?? '')}"></div>
    <div class="form-row"><label>Assunto</label><textarea id="m-assunto" rows="3">${escapeHtml(lead?.assunto ?? '')}</textarea></div>
    <div class="form-row"><label>Etapa</label><select id="m-etapa">${ETAPAS.map(e => `<option value="${e.key}" ${e.key === (lead?.etapa ?? 'novo_contato') ? 'selected' : ''}>${e.label}</option>`).join('')}</select></div>`;
  const ok = await modal({
    titulo: lead ? 'Editar lead' : 'Novo lead',
    conteudo: form,
    onConfirm: async (body) => {
      const payload = {
        nome: body.querySelector('#m-nome').value.trim(),
        telefone: body.querySelector('#m-tel').value.trim() || null,
        assunto: body.querySelector('#m-assunto').value.trim() || null,
        etapa: body.querySelector('#m-etapa').value,
      };
      if (!payload.nome) { toast('Nome obrigatório', 'erro'); return false; }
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

async function converterEmCliente(lead, container) {
  const { data: cli, error } = await supabase.from('clientes').insert({
    nome: lead.nome, telefone: lead.telefone, observacoes: lead.assunto,
  }).select().single();
  if (error) { toast(error.message, 'erro'); return; }
  await supabase.from('leads_crm').update({ cliente_id: cli.id, etapa: 'contrato_fechado' }).eq('id', lead.id);
  toast('Convertido em cliente', 'sucesso');
  render(container);
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
