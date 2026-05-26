import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { data as fmtData, googleCalendarUrl } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const [colunas, tarefas, membros, processos, clientes] = await Promise.all([
    call(supabase.from('tarefas_colunas').select('*').order('posicao')),
    call(supabase.from('tarefas').select('*, clientes(nome), processos(numero_processo), membros(nome, cor)').order('posicao')),
    call(supabase.from('membros').select('id, nome, cor').eq('ativo', true).order('nome')),
    call(supabase.from('processos').select('id, numero_processo, clientes(nome)').order('created_at', { ascending: false })),
    call(supabase.from('clientes').select('id, nome').order('nome')),
  ]);
  if (!colunas) return;

  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>Tarefas — Kanban</h1>
      <div style="display:flex;gap:8px;">
        <button class="btn-secondary" id="btn-gerenciar-cols">Gerenciar colunas</button>
        <button class="btn-primary" id="btn-nova-tarefa">+ Nova tarefa</button>
      </div>
    </header>
    <div class="kanban-tarefas" id="kanban"></div>`;

  const kanban = container.querySelector('#kanban');
  for (const col of colunas) {
    const tarefasCol = (tarefas ?? []).filter(t => t.coluna_id === col.id);
    const colEl = el('div', { class: 'tarefa-col', dataset: { colid: col.id } });
    colEl.innerHTML = `
      <div class="tarefa-col-head">
        <div class="tarefa-col-titulo"><span style="width:8px;height:8px;border-radius:50%;background:${col.cor};display:inline-block;"></span>${col.nome}</div>
        <span class="tarefa-col-contador">${tarefasCol.length}</span>
      </div>`;
    const body = el('div', { class: 'tarefa-col-body' });
    tarefasCol.forEach(t => body.appendChild(makeTarefaCard(t, container, { membros, processos, clientes, colunas })));
    colEl.appendChild(body);
    attachDrop(colEl, body, col.id);
    kanban.appendChild(colEl);
  }
  const addCol = el('button', { class: 'tarefa-add-col' }, '+ Adicionar coluna');
  addCol.onclick = () => openColunaModal(null, container);
  kanban.appendChild(addCol);

  container.querySelector('#btn-nova-tarefa').onclick = () =>
    openTarefaModal(null, container, { membros, processos, clientes, colunas });
  container.querySelector('#btn-gerenciar-cols').onclick = () => openGerenciarColunas(container, colunas);
}

function makeTarefaCard(tarefa, container, ctx) {
  const card = el('div', { class: 'tarefa-card', draggable: 'true', dataset: { id: tarefa.id } });
  let classePrazo = '';
  let txtPrazo = '';
  if (tarefa.prazo_final) {
    const p = new Date(tarefa.prazo_final);
    const agora = new Date();
    const diffH = (p - agora) / 3600_000;
    txtPrazo = fmtData(tarefa.prazo_final);
    if (diffH < 24 && diffH > -240) { card.classList.add('prazo-urgente'); classePrazo = 'urgente'; }
    else if (diffH < 48) { card.classList.add('prazo-proximo'); classePrazo = 'proximo'; }
  }
  const responsavel = tarefa.membros;
  const iniciais = responsavel ? responsavel.nome.split(' ').slice(0,2).map(x => x[0]).join('').toUpperCase() : '';
  const gUrl = tarefa.prazo_final ? googleCalendarUrl({
    titulo: tarefa.titulo,
    inicio: tarefa.prazo_final,
    descricao: [tarefa.descricao, tarefa.clientes?.nome && `Cliente: ${tarefa.clientes.nome}`, tarefa.processos?.numero_processo && `Processo: ${tarefa.processos.numero_processo}`].filter(Boolean).join('\n'),
  }) : null;
  card.innerHTML = `
    <div class="tarefa-card-titulo">${escapeHtml(tarefa.titulo)}</div>
    <div class="tarefa-card-meta">
      ${tarefa.processos?.numero_processo ? `<span>📋 ${escapeHtml(tarefa.processos.numero_processo)}</span>` : ''}
      ${tarefa.clientes?.nome ? `<span>👤 ${escapeHtml(tarefa.clientes.nome)}</span>` : ''}
    </div>
    <div class="tarefa-card-footer">
      ${txtPrazo ? `<span class="tarefa-prazo ${classePrazo}">⏰ ${txtPrazo}</span>` : '<span></span>'}
      <span style="display:flex;gap:4px;align-items:center;">
        ${gUrl ? `<a class="btn-icon" href="${gUrl}" target="_blank" rel="noopener" title="Adicionar ao Google Calendar" onclick="event.stopPropagation()">📅</a>` : ''}
        ${responsavel ? `<span class="tarefa-avatar" style="background:${responsavel.cor ?? '#c9a961'}" title="${escapeHtml(responsavel.nome)}">${iniciais}</span>` : ''}
      </span>
    </div>`;
  card.addEventListener('dragstart', (e) => {
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', tarefa.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('click', () => openTarefaModal(tarefa, container, ctx));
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
    const { error } = await supabase.from('tarefas').update({ coluna_id: colunaId, posicao }).eq('id', id);
    if (error) { toast(error.message, 'erro'); render(document.getElementById('view-container')); }
    else {
      // atualizar contadores
      document.querySelectorAll('.tarefa-col').forEach(c => {
        const n = c.querySelectorAll('.tarefa-card').length;
        c.querySelector('.tarefa-col-contador').textContent = n;
      });
    }
  });
}

async function openTarefaModal(tarefa, container, ctx) {
  const form = el('div');
  const opt = (arr, valKey, labelFn, sel) =>
    `<option value="">—</option>` +
    arr.map(x => `<option value="${x[valKey]}" ${x[valKey] === sel ? 'selected' : ''}>${labelFn(x)}</option>`).join('');
  form.innerHTML = `
    <div class="form-row"><label>Título*</label><input id="t-tit" value="${escapeAttr(tarefa?.titulo ?? '')}" required></div>
    <div class="form-row"><label>Descrição</label><textarea id="t-desc" rows="3">${escapeHtml(tarefa?.descricao ?? '')}</textarea></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-row"><label>Coluna</label><select id="t-col">${ctx.colunas.map(c => `<option value="${c.id}" ${c.id === tarefa?.coluna_id ? 'selected' : ''}>${c.nome}</option>`).join('')}</select></div>
      <div class="form-row"><label>Prioridade</label><select id="t-prio">
        <option value="baixa" ${tarefa?.prioridade === 'baixa' ? 'selected' : ''}>Baixa</option>
        <option value="normal" ${(tarefa?.prioridade ?? 'normal') === 'normal' ? 'selected' : ''}>Normal</option>
        <option value="alta" ${tarefa?.prioridade === 'alta' ? 'selected' : ''}>Alta</option>
        <option value="urgente" ${tarefa?.prioridade === 'urgente' ? 'selected' : ''}>Urgente</option>
      </select></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-row"><label>Responsável</label><select id="t-resp">${opt(ctx.membros ?? [], 'id', m => m.nome, tarefa?.responsavel_id)}</select></div>
      <div class="form-row"><label>Prazo final</label><input type="datetime-local" id="t-prazo" value="${tarefa?.prazo_final ? new Date(tarefa.prazo_final).toISOString().slice(0,16) : ''}"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-row"><label>Cliente</label><select id="t-cli">${opt(ctx.clientes ?? [], 'id', c => c.nome, tarefa?.cliente_id)}</select></div>
      <div class="form-row"><label>Processo</label><select id="t-proc">${opt(ctx.processos ?? [], 'id', p => `${p.numero_processo ?? 'sem nº'} (${p.clientes?.nome ?? ''})`, tarefa?.processo_id)}</select></div>
    </div>
    ${tarefa ? '<button class="btn-danger" id="btn-excluir" style="margin-top:8px;">Excluir tarefa</button>' : ''}`;

  const ok = await modal({
    titulo: tarefa ? 'Editar tarefa' : 'Nova tarefa',
    conteudo: form,
    textoConfirm: tarefa ? 'Salvar' : 'Criar',
    onConfirm: async (b) => {
      const titulo = b.querySelector('#t-tit').value.trim();
      if (!titulo) { toast('Título obrigatório', 'erro'); return false; }
      const payload = {
        titulo,
        descricao: b.querySelector('#t-desc').value.trim() || null,
        coluna_id: b.querySelector('#t-col').value || null,
        prioridade: b.querySelector('#t-prio').value,
        responsavel_id: b.querySelector('#t-resp').value || null,
        prazo_final: b.querySelector('#t-prazo').value ? new Date(b.querySelector('#t-prazo').value).toISOString() : null,
        cliente_id: b.querySelector('#t-cli').value || null,
        processo_id: b.querySelector('#t-proc').value || null,
      };
      const q = tarefa
        ? supabase.from('tarefas').update(payload).eq('id', tarefa.id)
        : supabase.from('tarefas').insert(payload);
      const { error } = await q;
      if (error) { toast(error.message, 'erro'); return false; }
      toast(tarefa ? 'Tarefa atualizada' : 'Tarefa criada', 'sucesso');
      return true;
    },
  });
  if (tarefa) {
    document.querySelector('#btn-excluir')?.addEventListener('click', async () => {
      if (!await confirmar('Excluir esta tarefa?')) return;
      await supabase.from('tarefas').delete().eq('id', tarefa.id);
      document.querySelector('.modal-overlay')?.remove();
      render(container);
    });
  }
  if (ok) render(container);
}

async function openColunaModal(coluna, container) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="c-nome" value="${escapeAttr(coluna?.nome ?? '')}" required></div>
    <div class="form-row"><label>Cor (hex)</label><input id="c-cor" type="color" value="${coluna?.cor ?? '#243447'}"></div>`;
  const ok = await modal({
    titulo: coluna ? 'Editar coluna' : 'Nova coluna',
    conteudo: form,
    textoConfirm: coluna ? 'Salvar' : 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#c-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const payload = { nome, cor: b.querySelector('#c-cor').value };
      let res;
      if (coluna) res = await supabase.from('tarefas_colunas').update(payload).eq('id', coluna.id);
      else {
        const { data: existing } = await supabase.from('tarefas_colunas').select('posicao').order('posicao', { ascending: false }).limit(1);
        payload.posicao = ((existing?.[0]?.posicao ?? -1)) + 1;
        res = await supabase.from('tarefas_colunas').insert(payload);
      }
      if (res.error) { toast(res.error.message, 'erro'); return false; }
      toast('Coluna salva', 'sucesso');
      return true;
    },
  });
  if (ok) render(container);
}

async function openGerenciarColunas(container, colunas) {
  const wrap = el('div');
  wrap.innerHTML = colunas.map(c => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border-bottom:1px solid var(--borda);">
      <span style="display:flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:3px;background:${c.cor};display:inline-block;"></span>${escapeHtml(c.nome)}</span>
      <span style="display:flex;gap:4px;">
        <button class="btn-icon" data-edit="${c.id}">✏️</button>
        <button class="btn-icon" data-del="${c.id}">🗑</button>
      </span>
    </div>`).join('');
  await modal({
    titulo: 'Colunas do Kanban',
    conteudo: wrap,
    textoConfirm: 'Fechar',
    onConfirm: () => true,
  });
  wrap.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    const col = colunas.find(c => c.id === b.dataset.edit);
    document.querySelector('.modal-overlay')?.remove();
    openColunaModal(col, container);
  });
  wrap.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!await confirmar('Excluir coluna? As tarefas dela ficarão sem coluna.')) return;
    await supabase.from('tarefas_colunas').delete().eq('id', b.dataset.del);
    document.querySelector('.modal-overlay')?.remove();
    render(container);
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
