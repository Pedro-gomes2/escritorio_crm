import { supabase } from '../supabase-config.js';
import { call, toast, skeleton, confirmar } from '../lib/ui.js';
import { money, data as fmtData } from '../lib/format.js';

const FILTROS = [
  { k: 'todos', label: 'Todos', icon: '📋' },
  { k: 'pendente', label: 'Pendentes', icon: '⏳' },
  { k: 'vencidos', label: 'Atrasados', icon: '🔴' },
  { k: 'pago', label: 'Pagos', icon: '✅' },
  { k: 'mes', label: 'Este mês', icon: '📅' },
];

let estado = { filtro: 'todos', busca: '' };

export async function render(container) {
  skeleton(container, 'cards', 3);

  const fin = await call(supabase.from('financeiro').select('*, clientes(id, nome)').order('vencimento', { ascending: false, nullsFirst: false }));
  if (!fin) return;

  const renderUI = () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const inicioMes = new Date(); inicioMes.setDate(1);
    const inicioMesStr = inicioMes.toISOString().slice(0, 10);

    // Stats
    const totalRec = fin.filter(f => f.pago).reduce((s, f) => s + Number(f.valor || 0), 0);
    const totalPend = fin.filter(f => !f.pago).reduce((s, f) => s + Number(f.valor || 0), 0);
    const totalVenc = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje).reduce((s, f) => s + Number(f.valor || 0), 0);
    const recMes = fin.filter(f => f.pago && f.data_pagamento && f.data_pagamento >= inicioMesStr).reduce((s, f) => s + Number(f.valor || 0), 0);
    const qtdVenc = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje).length;

    // Aplicar filtro + busca
    let filtrados = fin;
    if (estado.filtro === 'pendente') filtrados = fin.filter(f => !f.pago);
    else if (estado.filtro === 'pago') filtrados = fin.filter(f => f.pago);
    else if (estado.filtro === 'vencidos') filtrados = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje);
    else if (estado.filtro === 'mes') filtrados = fin.filter(f => (f.data_pagamento && f.data_pagamento >= inicioMesStr) || (f.vencimento && f.vencimento >= inicioMesStr));
    if (estado.busca) {
      const q = estado.busca.toLowerCase();
      filtrados = filtrados.filter(f =>
        (f.descricao ?? '').toLowerCase().includes(q) ||
        (f.clientes?.nome ?? '').toLowerCase().includes(q)
      );
    }

    const totalFiltrado = filtrados.reduce((s, f) => s + Number(f.valor || 0), 0);

    container.innerHTML = `
      <div class="fin-hero">
        <div>
          <h1 style="margin:0;">Financeiro</h1>
          <p style="color:var(--texto-suave);margin-top:4px;font-size:var(--text-sm);">Acompanhe receitas, pendências e atrasos</p>
        </div>
        ${qtdVenc > 0 ? `<div class="fin-alert">
          <span style="font-size:20px;">⚠️</span>
          <div>
            <strong>${qtdVenc}</strong> cobrança${qtdVenc === 1 ? '' : 's'} em atraso
            <div style="font-size:12px;color:var(--texto-suave);">${money(totalVenc)} a recuperar</div>
          </div>
        </div>` : ''}
      </div>

      <div class="fin-metrics">
        <div class="fin-card fin-card-success" data-filter="pago" role="button" tabindex="0">
          <div class="fin-card-icon">💰</div>
          <div class="fin-card-body">
            <div class="fin-card-label">Recebido total</div>
            <div class="fin-card-value">${money(totalRec)}</div>
            <div class="fin-card-foot">Este mês: <strong>${money(recMes)}</strong></div>
          </div>
        </div>
        <div class="fin-card fin-card-warn" data-filter="pendente" role="button" tabindex="0">
          <div class="fin-card-icon">⏳</div>
          <div class="fin-card-body">
            <div class="fin-card-label">A receber</div>
            <div class="fin-card-value">${money(totalPend)}</div>
            <div class="fin-card-foot">${fin.filter(f => !f.pago).length} cobrança(s) abertas</div>
          </div>
        </div>
        <div class="fin-card fin-card-danger" data-filter="vencidos" role="button" tabindex="0">
          <div class="fin-card-icon">🔴</div>
          <div class="fin-card-body">
            <div class="fin-card-label">Atrasado</div>
            <div class="fin-card-value">${money(totalVenc)}</div>
            <div class="fin-card-foot">${qtdVenc} vencida(s)</div>
          </div>
        </div>
      </div>

      <div class="fin-toolbar">
        <div class="fin-tabs" role="tablist">
          ${FILTROS.map(f => `<button class="fin-tab ${f.k === estado.filtro ? 'active' : ''}" data-f="${f.k}" role="tab">
            ${f.icon} ${f.label}
          </button>`).join('')}
        </div>
        <div class="fin-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="search" id="busca" placeholder="Buscar cobrança ou cliente..." value="${escapeAttr(estado.busca)}" aria-label="Buscar">
        </div>
      </div>

      <div class="card" style="padding:0;overflow:hidden;">
        ${filtrados.length === 0
          ? `<div class="fin-empty">
              <div style="font-size:48px;opacity:0.4;">📭</div>
              <div style="margin-top:8px;color:var(--texto-suave);">Nenhuma cobrança ${estado.filtro !== 'todos' ? 'neste filtro' : ''}</div>
            </div>`
          : `<table>
              <thead><tr>
                <th>Status</th>
                <th>Cliente</th>
                <th>Descrição</th>
                <th style="text-align:right;">Valor</th>
                <th>Vencimento</th>
                <th>Pagamento</th>
                <th style="width:120px;text-align:right;">Ações</th>
              </tr></thead>
              <tbody>
                ${filtrados.map(f => {
                  const venc = f.vencimento;
                  const atrasado = !f.pago && venc && venc < hoje;
                  const diasAtraso = atrasado ? Math.floor((Date.now() - new Date(venc + 'T00:00:00').getTime()) / 86400000) : 0;
                  return `<tr ${atrasado ? 'class="row-atrasado"' : ''}>
                    <td>${
                      f.pago
                        ? '<span class="fin-badge pago">✓ Pago</span>'
                        : atrasado
                          ? `<span class="fin-badge atrasado">🔴 ${diasAtraso}d atraso</span>`
                          : '<span class="fin-badge pendente">⏳ Pendente</span>'
                    }</td>
                    <td>${f.clientes?.id ? `<a href="#clientes/${f.clientes.id}" style="color:var(--texto);">${escapeHtml(f.clientes.nome)}</a>` : '<span style="color:var(--texto-suave);">—</span>'}</td>
                    <td>${escapeHtml(f.descricao ?? '—')}</td>
                    <td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:600;">${money(f.valor)}</td>
                    <td style="font-variant-numeric:tabular-nums;">${venc ? fmtData(venc) : '—'}</td>
                    <td style="font-variant-numeric:tabular-nums;color:var(--texto-suave);">${f.data_pagamento ? fmtData(f.data_pagamento) : '—'}</td>
                    <td style="text-align:right;">
                      <button class="btn-icon" data-toggle="${f.id}" data-pago="${f.pago}" aria-label="${f.pago ? 'Marcar como pendente' : 'Marcar como pago'}" title="${f.pago ? 'Desfazer pagamento' : 'Marcar como pago'}">
                        ${f.pago ? '↺' : '✓'}
                      </button>
                      <button class="btn-icon" data-del="${f.id}" aria-label="Excluir cobrança" title="Excluir">🗑</button>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="3" style="font-weight:600;color:var(--texto-suave);text-transform:uppercase;font-size:11px;letter-spacing:0.5px;">Total filtrado (${filtrados.length})</td>
                  <td style="text-align:right;font-weight:700;color:var(--gold-500);font-variant-numeric:tabular-nums;">${money(totalFiltrado)}</td>
                  <td colspan="3"></td>
                </tr>
              </tfoot>
            </table>`}
      </div>
    `;

    // Listeners
    container.querySelectorAll('.fin-tab').forEach(b => {
      b.onclick = () => { estado.filtro = b.dataset.f; renderUI(); };
    });
    container.querySelectorAll('[data-filter]').forEach(c => {
      c.onclick = () => { estado.filtro = c.dataset.filter; renderUI(); };
      c.onkeydown = (e) => { if (e.key === 'Enter') { estado.filtro = c.dataset.filter; renderUI(); } };
    });
    let timer;
    container.querySelector('#busca').oninput = (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => { estado.busca = e.target.value.trim(); renderUI(); }, 250);
    };
    container.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
      const pago = b.dataset.pago !== 'true';
      const payload = pago ? { pago: true, data_pagamento: hoje } : { pago: false, data_pagamento: null };
      const { error } = await supabase.from('financeiro').update(payload).eq('id', b.dataset.toggle);
      if (error) toast(error.message, 'erro');
      else {
        const idx = fin.findIndex(x => x.id === b.dataset.toggle);
        if (idx >= 0) Object.assign(fin[idx], payload);
        toast(pago ? '💰 Marcado como pago' : 'Pagamento desfeito', 'sucesso');
        renderUI();
      }
    });
    container.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmar('Excluir esta cobrança? Não pode ser desfeito.')) return;
      const { error } = await supabase.from('financeiro').delete().eq('id', b.dataset.del);
      if (error) { toast(error.message, 'erro'); return; }
      const idx = fin.findIndex(x => x.id === b.dataset.del);
      if (idx >= 0) fin.splice(idx, 1);
      toast('Cobrança excluída', 'sucesso');
      renderUI();
    });
  };

  renderUI();
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
