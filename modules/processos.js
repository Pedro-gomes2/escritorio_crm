import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar, skeleton } from '../lib/ui.js';

const STATUS_META = {
  ativo: { label: 'Ativo', cor: '#00d97e', icon: '🟢' },
  arquivado: { label: 'Arquivado', cor: '#9ca3af', icon: '📦' },
  suspenso: { label: 'Suspenso', cor: '#ff8a00', icon: '⏸' },
};

const estado = { busca: '', status: '', area: '' };

export async function render(container) {
  skeleton(container, 'cards', 3);

  const procs = await call(supabase.from('processos').select('*, clientes(id, nome)').order('created_at', { ascending: false }));
  if (!procs) return;

  // Stats
  const total = procs.length;
  const ativos = procs.filter(p => p.status === 'ativo').length;
  const arquivados = procs.filter(p => p.status === 'arquivado').length;
  const suspensos = procs.filter(p => p.status === 'suspenso').length;

  const renderUI = () => {
    // Filtros
    let filtrados = procs;
    if (estado.status) filtrados = filtrados.filter(p => p.status === estado.status);
    if (estado.area) filtrados = filtrados.filter(p => (p.area ?? '').toLowerCase().includes(estado.area.toLowerCase()));
    if (estado.busca) {
      const q = estado.busca.toLowerCase();
      filtrados = filtrados.filter(p => `${p.numero_processo ?? ''} ${p.vara ?? ''} ${p.area ?? ''} ${p.clientes?.nome ?? ''}`.toLowerCase().includes(q));
    }

    container.innerHTML = `
      <div class="proc-hero">
        <div>
          <h1 style="margin:0;">Processos</h1>
          <p style="color:var(--texto-suave);margin-top:4px;font-size:var(--text-sm);">
            ${filtrados.length} de ${total} processo${total === 1 ? '' : 's'}
          </p>
        </div>
        <button class="btn-primary" id="btn-novo-proc">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Novo processo
        </button>
      </div>

      <div class="proc-stats">
        <button class="proc-stat-card ${!estado.status ? 'active' : ''}" data-status="">
          <div class="proc-stat-icon" style="background:rgba(201,169,97,0.15);color:var(--gold-500);">📋</div>
          <div class="proc-stat-body">
            <div class="proc-stat-value">${total}</div>
            <div class="proc-stat-label">Todos</div>
          </div>
        </button>
        <button class="proc-stat-card ${estado.status === 'ativo' ? 'active' : ''}" data-status="ativo">
          <div class="proc-stat-icon" style="background:rgba(0,217,126,0.15);color:var(--ok);">🟢</div>
          <div class="proc-stat-body">
            <div class="proc-stat-value">${ativos}</div>
            <div class="proc-stat-label">Ativos</div>
          </div>
        </button>
        <button class="proc-stat-card ${estado.status === 'suspenso' ? 'active' : ''}" data-status="suspenso">
          <div class="proc-stat-icon" style="background:rgba(255,138,0,0.15);color:var(--warn);">⏸</div>
          <div class="proc-stat-body">
            <div class="proc-stat-value">${suspensos}</div>
            <div class="proc-stat-label">Suspensos</div>
          </div>
        </button>
        <button class="proc-stat-card ${estado.status === 'arquivado' ? 'active' : ''}" data-status="arquivado">
          <div class="proc-stat-icon" style="background:var(--surface-3);color:var(--texto-suave);">📦</div>
          <div class="proc-stat-body">
            <div class="proc-stat-value">${arquivados}</div>
            <div class="proc-stat-label">Arquivados</div>
          </div>
        </button>
      </div>

      <div class="proc-toolbar">
        <div class="proc-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input id="f-busca" placeholder="Buscar por número, vara, área ou cliente..." value="${escAttr(estado.busca)}" aria-label="Buscar processo">
        </div>
        <input id="f-area" placeholder="Filtrar por área..." value="${escAttr(estado.area)}" style="max-width:200px;" aria-label="Filtrar por área">
      </div>

      ${filtrados.length === 0
        ? `<div class="proc-empty">
            <div style="font-size:48px;opacity:0.4;">${estado.busca || estado.area || estado.status ? '🔍' : '⚖️'}</div>
            <div style="margin-top:12px;color:var(--texto-suave);">
              ${estado.busca || estado.area || estado.status ? 'Nenhum processo nos filtros atuais' : 'Nenhum processo cadastrado ainda'}
            </div>
          </div>`
        : `<div class="card" style="padding:0;overflow:hidden;">
          <table>
            <thead><tr>
              <th>Número</th>
              <th>Cliente</th>
              <th>Vara / Comarca</th>
              <th>Área</th>
              <th>Status</th>
              <th style="width:90px;text-align:right;">Ações</th>
            </tr></thead>
            <tbody>${filtrados.map(p => {
              const st = STATUS_META[p.status] ?? { label: p.status, cor: 'var(--texto-suave)', icon: '' };
              return `<tr data-go="#processos/${p.id}">
                <td style="font-family:var(--serif);font-weight:600;color:var(--texto);font-variant-numeric:tabular-nums;">${esc(p.numero_processo ?? '—')}</td>
                <td>${p.clientes?.id ? `<a href="#clientes/${p.clientes.id}" style="color:var(--texto);" onclick="event.stopPropagation()">${esc(p.clientes.nome)}</a>` : '<span style="color:var(--texto-suave);">—</span>'}</td>
                <td>
                  <div style="font-size:var(--text-sm);">${esc(p.vara ?? '—')}</div>
                  ${p.comarca ? `<div style="font-size:11px;color:var(--texto-suave);">${esc(p.comarca)}</div>` : ''}
                </td>
                <td><span class="proc-area-chip">${esc(p.area ?? '—')}</span></td>
                <td><span class="proc-status-badge" style="background:${st.cor}22;color:${st.cor};">${st.icon} ${st.label}</span></td>
                <td style="text-align:right;">
                  <button class="btn-icon" data-edit="${p.id}" aria-label="Editar processo" title="Editar">✏️</button>
                  <button class="btn-icon" data-del="${p.id}" aria-label="Excluir processo" title="Excluir">🗑</button>
                </td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        </div>`}`;

    // Stats card filters
    container.querySelectorAll('.proc-stat-card').forEach(b => b.onclick = () => {
      estado.status = b.dataset.status;
      renderUI();
    });

    container.querySelectorAll('tr[data-go]').forEach(tr => tr.onclick = (e) => {
      if (e.target.closest('button, a')) return;
      location.hash = tr.dataset.go;
    });
    container.querySelectorAll('[data-edit]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      const p = filtrados.find(x => x.id === b.dataset.edit);
      if (p) {
        const ok = await abrirEditProcessoModalLista(p, () => {});
        if (ok) {
          // Recarrega dados
          const novos = await call(supabase.from('processos').select('*, clientes(id, nome)').order('created_at', { ascending: false }));
          if (novos) { procs.length = 0; procs.push(...novos); renderUI(); }
        }
      }
    });
    container.querySelectorAll('[data-del]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      if (!await confirmar('Excluir este processo? Tudo vinculado (prazos, andamentos, documentos) também será removido.')) return;
      const { error } = await supabase.from('processos').delete().eq('id', b.dataset.del);
      if (error) toast(error.message, 'erro');
      else {
        const idx = procs.findIndex(x => x.id === b.dataset.del);
        if (idx >= 0) procs.splice(idx, 1);
        toast('Processo excluído', 'sucesso');
        renderUI();
      }
    });

    let timer;
    container.querySelector('#f-busca').oninput = (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => { estado.busca = e.target.value.trim(); renderUI(); }, 250);
    };
    container.querySelector('#f-area').oninput = (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => { estado.area = e.target.value.trim(); renderUI(); }, 250);
    };
    container.querySelector('#btn-novo-proc').onclick = async () => {
      const ok = await abrirEditProcessoModalLista({ status: 'ativo', visivel_cliente: true }, () => {});
      if (ok) {
        const novos = await call(supabase.from('processos').select('*, clientes(id, nome)').order('created_at', { ascending: false }));
        if (novos) { procs.length = 0; procs.push(...novos); renderUI(); }
      }
    };
  };

  renderUI();
}

async function abrirEditProcessoModalLista(proc, reload) {
  const isNew = !proc.id;
  let clientesOpts = '';
  if (isNew) {
    const cls = await call(supabase.from('clientes').select('id, nome').order('nome'));
    clientesOpts = (cls ?? []).map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
  }
  const form = el('div');
  form.innerHTML = `
    ${isNew ? `<div class="form-row"><label>Cliente *</label><select id="ep-cli" required>
      <option value="">— selecione —</option>${clientesOpts}
    </select></div>` : ''}
    <div class="dados-row-2">
      <div class="form-row"><label>Número do processo</label><input id="ep-num" value="${escAttr(proc.numero_processo ?? '')}" placeholder="0000000-00.0000.0.00.0000"></div>
      <div class="form-row"><label>Área</label><input id="ep-area" value="${escAttr(proc.area ?? '')}" placeholder="Trabalhista, Cível..."></div>
    </div>
    <div class="dados-row-2">
      <div class="form-row"><label>Vara</label><input id="ep-vara" value="${escAttr(proc.vara ?? '')}" placeholder="Ex: 1ª Vara do Trabalho"></div>
      <div class="form-row"><label>Comarca</label><input id="ep-com" value="${escAttr(proc.comarca ?? '')}" placeholder="Ex: São Paulo - SP"></div>
    </div>
    <div class="form-row"><label>Status</label><select id="ep-status">
      <option value="ativo" ${proc.status === 'ativo' ? 'selected' : ''}>🟢 Ativo</option>
      <option value="suspenso" ${proc.status === 'suspenso' ? 'selected' : ''}>⏸ Suspenso</option>
      <option value="arquivado" ${proc.status === 'arquivado' ? 'selected' : ''}>📦 Arquivado</option>
    </select></div>
    <div class="form-row"><label>Objeto da ação</label><textarea id="ep-obj" rows="3" placeholder="Descreva o objeto/pedido do processo...">${esc(proc.objeto ?? '')}</textarea></div>
    <div class="form-row" style="background:var(--surface-2);padding:10px;border-radius:6px;">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;text-transform:none;letter-spacing:0;font-size:var(--text-sm);margin:0;">
        <input type="checkbox" id="ep-vis" ${proc.visivel_cliente ? 'checked' : ''} style="width:auto;min-height:auto;">
        Visível para o cliente no portal externo
      </label>
    </div>`;
  const ok = await modal({
    titulo: isNew ? '+ Novo processo' : 'Editar processo',
    conteudo: form,
    textoConfirm: isNew ? 'Criar processo' : 'Salvar',
    onConfirm: async (b) => {
      const payload = {
        numero_processo: b.querySelector('#ep-num').value.trim() || null,
        vara: b.querySelector('#ep-vara').value.trim() || null,
        comarca: b.querySelector('#ep-com').value.trim() || null,
        area: b.querySelector('#ep-area').value.trim() || null,
        status: b.querySelector('#ep-status').value,
        objeto: b.querySelector('#ep-obj').value.trim() || null,
        visivel_cliente: b.querySelector('#ep-vis').checked,
      };
      if (isNew) {
        const cli = b.querySelector('#ep-cli').value;
        if (!cli) { toast('Selecione o cliente', 'erro'); return false; }
        payload.cliente_id = cli;
        const { error } = await supabase.from('processos').insert(payload);
        if (error) { toast(error.message, 'erro'); return false; }
        toast('✓ Processo criado', 'sucesso');
      } else {
        const { error } = await supabase.from('processos').update(payload).eq('id', proc.id);
        if (error) { toast(error.message, 'erro'); return false; }
        toast('✓ Processo atualizado', 'sucesso');
      }
      return true;
    },
  });
  if (ok && reload) reload();
  return ok;
}

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escAttr(s) { return esc(s).replace(/'/g, '&#39;'); }
