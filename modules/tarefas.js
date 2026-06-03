import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar, skeleton } from '../lib/ui.js';
import { data as fmtData, googleCalendarUrl } from '../lib/format.js';

// Estado local de filtros (persiste durante a sessão)
const filtros = {
  busca: '',
  responsavel: '',
  prioridade: '',
  soMinhas: false,
  apenasAtrasadas: false,
};
let userIdAtual = null;

const PRIO_META = {
  urgente: { label: 'Urgente', cor: '#ff3030', icon: '🔥' },
  alta: { label: 'Alta', cor: '#ff8a00', icon: '⚡' },
  normal: { label: 'Normal', cor: '#3b82f6', icon: '●' },
  baixa: { label: 'Baixa', cor: '#9ca3af', icon: '○' },
};

export async function render(container) {
  skeleton(container, 'cards', 4);

  const { data: { user } } = await supabase.auth.getUser();
  const emailAtual = user?.email;

  const [colunas, tarefas, membros, processos, clientes] = await Promise.all([
    call(supabase.from('tarefas_colunas').select('*').order('posicao')),
    call(supabase.from('tarefas').select('*, clientes(nome), processos(numero_processo), membros(id, nome, cor, email)').order('posicao')),
    call(supabase.from('membros').select('id, nome, cor, email').eq('ativo', true).order('nome')),
    call(supabase.from('processos').select('id, numero_processo, clientes(nome)').order('created_at', { ascending: false })),
    call(supabase.from('clientes').select('id, nome').order('nome')),
  ]);
  if (!colunas) return;
  const tarefasArr = tarefas ?? [];

  const minhaMembro = membros?.find(m => m.email && emailAtual && m.email.toLowerCase() === emailAtual.toLowerCase());

  // Calcular stats globais
  const agora = new Date();
  const total = tarefasArr.length;
  const atrasadas = tarefasArr.filter(t => t.prazo_final && new Date(t.prazo_final) < agora).length;
  const hoje = tarefasArr.filter(t => {
    if (!t.prazo_final) return false;
    const d = new Date(t.prazo_final);
    return d.toDateString() === agora.toDateString();
  }).length;
  const urgentes = tarefasArr.filter(t => t.prioridade === 'urgente').length;

  // Aplicar filtros
  const tarefasFiltradas = tarefasArr.filter(t => {
    if (filtros.busca) {
      const q = filtros.busca.toLowerCase();
      const blob = `${t.titulo} ${t.descricao ?? ''} ${t.clientes?.nome ?? ''} ${t.processos?.numero_processo ?? ''}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    if (filtros.responsavel && t.responsavel_id !== filtros.responsavel) return false;
    if (filtros.prioridade && t.prioridade !== filtros.prioridade) return false;
    if (filtros.soMinhas && minhaMembro && t.responsavel_id !== minhaMembro.id) return false;
    if (filtros.apenasAtrasadas) {
      if (!t.prazo_final || new Date(t.prazo_final) >= agora) return false;
    }
    return true;
  });

  container.innerHTML = `
    <div class="tarefas-hero">
      <div>
        <h1 style="margin:0;">Tarefas — Kanban</h1>
        <div class="tarefas-stats">
          <span class="t-stat"><strong>${total}</strong> totais</span>
          <span class="t-stat ${hoje > 0 ? 't-stat-warn' : ''}"><strong>${hoje}</strong> p/ hoje</span>
          <span class="t-stat ${atrasadas > 0 ? 't-stat-danger' : ''}"><strong>${atrasadas}</strong> atrasada${atrasadas === 1 ? '' : 's'}</span>
          <span class="t-stat ${urgentes > 0 ? 't-stat-danger' : ''}"><strong>${urgentes}</strong> urgente${urgentes === 1 ? '' : 's'}</span>
        </div>
      </div>
      <div class="tarefas-hero-actions">
        <button class="btn-secondary" id="btn-gerenciar-cols" aria-label="Gerenciar colunas">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="18"/><rect x="10" y="3" width="6" height="12"/><rect x="17" y="3" width="4" height="8"/></svg>
          Colunas
        </button>
        <button class="btn-primary" id="btn-nova-tarefa" aria-label="Criar nova tarefa">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Nova tarefa
        </button>
      </div>
    </div>

    <div class="tarefas-filter-bar">
      <div class="tarefas-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="search" id="f-busca" placeholder="Buscar tarefa, cliente ou processo..." value="${escapeAttr(filtros.busca)}" aria-label="Buscar tarefa">
      </div>
      <select id="f-resp" aria-label="Filtrar por responsável" class="tarefas-filter-select">
        <option value="">Todos responsáveis</option>
        ${(membros ?? []).map(m => `<option value="${m.id}" ${m.id === filtros.responsavel ? 'selected' : ''}>${escapeHtml(m.nome)}</option>`).join('')}
      </select>
      <select id="f-prio" aria-label="Filtrar por prioridade" class="tarefas-filter-select">
        <option value="">Todas prioridades</option>
        ${Object.entries(PRIO_META).map(([k, v]) => `<option value="${k}" ${k === filtros.prioridade ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}
      </select>
      ${minhaMembro ? `
        <button class="tarefas-chip ${filtros.soMinhas ? 'active' : ''}" id="f-minhas" aria-pressed="${filtros.soMinhas}">
          👤 Só minhas
        </button>` : ''}
      <button class="tarefas-chip ${filtros.apenasAtrasadas ? 'active danger' : ''}" id="f-atrasadas" aria-pressed="${filtros.apenasAtrasadas}">
        🔴 Atrasadas
      </button>
      ${(filtros.busca || filtros.responsavel || filtros.prioridade || filtros.soMinhas || filtros.apenasAtrasadas) ? `
        <button class="tarefas-chip" id="f-limpar" aria-label="Limpar filtros">✕ Limpar</button>
      ` : ''}
    </div>

    <div class="kanban-tarefas" id="kanban"></div>`;

  const kanban = container.querySelector('#kanban');
  const visiveis = new Set(tarefasFiltradas.map(t => t.id));

  for (const col of colunas) {
    const tarefasCol = tarefasArr.filter(t => t.coluna_id === col.id);
    const visiveisCol = tarefasCol.filter(t => visiveis.has(t.id));
    const colEl = el('div', { class: 'tarefa-col', dataset: { colid: col.id } });
    colEl.innerHTML = `
      <div class="tarefa-col-head" style="border-bottom-color:${col.cor};">
        <div class="tarefa-col-titulo">
          <span class="tarefa-col-dot" style="background:${col.cor};"></span>
          ${escapeHtml(col.nome)}
        </div>
        <span class="tarefa-col-contador" title="${visiveisCol.length} visíveis de ${tarefasCol.length} totais">
          ${visiveisCol.length}${visiveisCol.length !== tarefasCol.length ? `/${tarefasCol.length}` : ''}
        </span>
      </div>`;
    const body = el('div', { class: 'tarefa-col-body' });

    if (visiveisCol.length === 0) {
      const emptyMsg = tarefasCol.length === 0
        ? 'Solte uma tarefa aqui'
        : 'Nenhuma corresponde aos filtros';
      body.innerHTML = `<div class="tarefa-col-empty">${emptyMsg}</div>`;
    } else {
      visiveisCol.forEach((t, idx) => {
        const card = makeTarefaCard(t, container, { membros, processos, clientes, colunas });
        card.style.animationDelay = `${idx * 30}ms`;
        body.appendChild(card);
      });
    }

    // Botão + tarefa inline
    const btnAdd = el('button', { class: 'tarefa-col-add', 'aria-label': `Nova tarefa em ${col.nome}` }, '+ Tarefa');
    btnAdd.onclick = () => openTarefaModal({ coluna_id: col.id }, container, { membros, processos, clientes, colunas });

    colEl.appendChild(body);
    colEl.appendChild(btnAdd);
    attachDrop(colEl, body, col.id);
    kanban.appendChild(colEl);
  }
  const addCol = el('button', { class: 'tarefa-add-col', 'aria-label': 'Adicionar nova coluna' });
  addCol.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>Adicionar coluna</span>`;
  addCol.onclick = () => openColunaModal(null, container);
  kanban.appendChild(addCol);

  // Listeners de filtro (com debounce na busca)
  let buscaTimer;
  container.querySelector('#f-busca').oninput = (e) => {
    clearTimeout(buscaTimer);
    buscaTimer = setTimeout(() => { filtros.busca = e.target.value; render(container); }, 250);
  };
  container.querySelector('#f-resp').onchange = (e) => { filtros.responsavel = e.target.value; render(container); };
  container.querySelector('#f-prio').onchange = (e) => { filtros.prioridade = e.target.value; render(container); };
  const btnMinhas = container.querySelector('#f-minhas');
  if (btnMinhas) btnMinhas.onclick = () => { filtros.soMinhas = !filtros.soMinhas; render(container); };
  container.querySelector('#f-atrasadas').onclick = () => { filtros.apenasAtrasadas = !filtros.apenasAtrasadas; render(container); };
  const btnLimpar = container.querySelector('#f-limpar');
  if (btnLimpar) btnLimpar.onclick = () => {
    Object.assign(filtros, { busca: '', responsavel: '', prioridade: '', soMinhas: false, apenasAtrasadas: false });
    render(container);
  };

  container.querySelector('#btn-nova-tarefa').onclick = () =>
    openTarefaModal(null, container, { membros, processos, clientes, colunas });
  container.querySelector('#btn-gerenciar-cols').onclick = () => openGerenciarColunas(container, colunas);

  // Atalho Ctrl+N
  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'n' && !e.target.matches('input,textarea')) {
      e.preventDefault();
      openTarefaModal(null, container, { membros, processos, clientes, colunas });
    }
  };
  document.addEventListener('keydown', onKey);
  // cleanup quando re-render
  container._cleanupTarefas = () => document.removeEventListener('keydown', onKey);
}

function makeTarefaCard(tarefa, container, ctx) {
  const card = el('div', { class: 'tarefa-card', draggable: 'true', dataset: { id: tarefa.id } });
  let classePrazo = '';
  let txtPrazo = '';
  let prazoIcon = '⏰';
  if (tarefa.prazo_final) {
    const p = new Date(tarefa.prazo_final);
    const agora = new Date();
    const diffH = (p - agora) / 3600_000;
    txtPrazo = fmtData(tarefa.prazo_final);
    if (diffH < 0) { card.classList.add('prazo-atrasado'); classePrazo = 'atrasado'; prazoIcon = '🔴'; }
    else if (diffH < 24) { card.classList.add('prazo-urgente'); classePrazo = 'urgente'; prazoIcon = '🔥'; }
    else if (diffH < 48) { card.classList.add('prazo-proximo'); classePrazo = 'proximo'; prazoIcon = '⚡'; }
  }
  const prio = PRIO_META[tarefa.prioridade ?? 'normal'];
  const responsavel = tarefa.membros;
  const iniciais = responsavel ? responsavel.nome.split(' ').slice(0, 2).map(x => x[0]).join('').toUpperCase() : '';
  const gUrl = tarefa.prazo_final ? googleCalendarUrl({
    titulo: tarefa.titulo,
    inicio: tarefa.prazo_final,
    descricao: [tarefa.descricao, tarefa.clientes?.nome && `Cliente: ${tarefa.clientes.nome}`, tarefa.processos?.numero_processo && `Processo: ${tarefa.processos.numero_processo}`].filter(Boolean).join('\n'),
  }) : null;
  card.style.setProperty('--card-accent', prio.cor);
  card.innerHTML = `
    <div class="tarefa-card-bar" style="background:${prio.cor};"></div>
    <div class="tarefa-card-body">
      <div class="tarefa-card-head">
        <span class="tarefa-prio-badge" style="background:${prio.cor}22;color:${prio.cor};" title="Prioridade ${prio.label}">${prio.icon} ${prio.label}</span>
      </div>
      <div class="tarefa-card-titulo">${escapeHtml(tarefa.titulo)}</div>
      ${tarefa.descricao ? `<div class="tarefa-card-desc">${escapeHtml(tarefa.descricao).slice(0, 120)}${tarefa.descricao.length > 120 ? '...' : ''}</div>` : ''}
      ${(tarefa.processos?.numero_processo || tarefa.clientes?.nome) ? `<div class="tarefa-card-meta">
        ${tarefa.processos?.numero_processo ? `<span class="tarefa-meta-chip">📋 ${escapeHtml(tarefa.processos.numero_processo)}</span>` : ''}
        ${tarefa.clientes?.nome ? `<span class="tarefa-meta-chip">👤 ${escapeHtml(tarefa.clientes.nome)}</span>` : ''}
      </div>` : ''}
      <div class="tarefa-card-footer">
        ${txtPrazo ? `<span class="tarefa-prazo ${classePrazo}">${prazoIcon} ${txtPrazo}</span>` : '<span></span>'}
        <span class="tarefa-card-actions">
          ${gUrl ? `<a class="btn-icon" href="${gUrl}" target="_blank" rel="noopener" title="Adicionar ao Google Calendar" aria-label="Adicionar ao Google Calendar" onclick="event.stopPropagation()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          </a>` : ''}
          ${responsavel
            ? `<span class="tarefa-avatar" style="background:${responsavel.cor ?? '#c9a961'}" title="${escapeAttr(responsavel.nome)}">${iniciais}</span>`
            : `<span class="tarefa-avatar tarefa-avatar-empty" title="Sem responsável">?</span>`}
        </span>
      </span>
      </div>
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
    // Remove empty placeholder se houver
    body.querySelector('.tarefa-col-empty')?.remove();
    body.appendChild(card);
    const posicao = Array.from(body.children).indexOf(card);
    const { error } = await supabase.from('tarefas').update({ coluna_id: colunaId, posicao }).eq('id', id);
    if (error) { toast(error.message, 'erro'); render(document.getElementById('view-container')); }
    else {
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
  const colunaPre = tarefa?.coluna_id;
  form.innerHTML = `
    <div class="form-row"><label>Título*</label><input id="t-tit" value="${escapeAttr(tarefa?.titulo ?? '')}" required autofocus></div>
    <div class="form-row"><label>Descrição</label><textarea id="t-desc" rows="3" placeholder="Detalhes da tarefa...">${escapeHtml(tarefa?.descricao ?? '')}</textarea></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-row"><label>Coluna</label><select id="t-col">${ctx.colunas.map(c => `<option value="${c.id}" ${c.id === colunaPre ? 'selected' : ''}>${escapeHtml(c.nome)}</option>`).join('')}</select></div>
      <div class="form-row"><label>Prioridade</label><select id="t-prio">
        ${Object.entries(PRIO_META).map(([k, v]) => `<option value="${k}" ${(tarefa?.prioridade ?? 'normal') === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}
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
    ${tarefa?.id ? '<button class="btn-danger" id="btn-excluir" style="margin-top:8px;">🗑 Excluir tarefa</button>' : ''}`;

  // Registrar listener ANTES do await modal — senão o botão some antes do click chegar
  if (tarefa?.id) {
    form.querySelector('#btn-excluir')?.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!await confirmar(`Excluir tarefa "${tarefa.titulo}"? Esta ação não pode ser desfeita.`)) return;
      const { error } = await supabase.from('tarefas').delete().eq('id', tarefa.id);
      if (error) { toast(error.message, 'erro'); return; }
      toast('Tarefa excluída', 'sucesso');
      document.querySelector('.modal-overlay')?.remove();
      render(container);
    });
  }

  const ok = await modal({
    titulo: tarefa?.id ? 'Editar tarefa' : 'Nova tarefa',
    conteudo: form,
    textoConfirm: tarefa?.id ? 'Salvar' : 'Criar',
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
      const q = tarefa?.id
        ? supabase.from('tarefas').update(payload).eq('id', tarefa.id)
        : supabase.from('tarefas').insert(payload);
      const { error } = await q;
      if (error) { toast(error.message, 'erro'); return false; }
      toast(tarefa?.id ? 'Tarefa atualizada' : 'Tarefa criada', 'sucesso');
      return true;
    },
  });
  if (ok) render(container);
}

async function openColunaModal(coluna, container) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="c-nome" value="${escapeAttr(coluna?.nome ?? '')}" required autofocus></div>
    <div class="form-row"><label>Cor</label><input id="c-cor" type="color" value="${coluna?.cor ?? '#243447'}" style="height:40px;"></div>`;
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
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px;border-bottom:1px solid var(--borda);">
      <span style="display:flex;align-items:center;gap:10px;"><span style="width:14px;height:14px;border-radius:4px;background:${c.cor};display:inline-block;"></span>${escapeHtml(c.nome)}</span>
      <span style="display:flex;gap:4px;">
        <button class="btn-icon" data-edit="${c.id}" aria-label="Editar coluna ${escapeAttr(c.nome)}">✏️</button>
        <button class="btn-icon" data-del="${c.id}" aria-label="Excluir coluna ${escapeAttr(c.nome)}">🗑</button>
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
