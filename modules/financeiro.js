import { supabase } from '../supabase-config.js';
import { call, toast } from '../lib/ui.js';
import { money } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = `
    <header style="margin-bottom:16px;"><h1>Financeiro</h1></header>
    <div id="metricas" style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:16px;"></div>
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <select id="filtro"><option value="todos">Todos</option><option value="pendente">Pendentes</option><option value="pago">Pagos</option><option value="vencidos">Vencidos</option></select>
    </div>
    <div id="lista"></div>`;
  const carregar = async () => {
    const filtro = container.querySelector('#filtro').value;
    const fin = await call(supabase.from('financeiro').select('*, clientes(nome)').order('vencimento', { ascending: false, nullsFirst: false }));
    if (!fin) return;
    const hoje = new Date().toISOString().slice(0,10);
    let filtrados = fin;
    if (filtro === 'pendente') filtrados = fin.filter(f => !f.pago);
    if (filtro === 'pago') filtrados = fin.filter(f => f.pago);
    if (filtro === 'vencidos') filtrados = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje);
    const totalRec = fin.filter(f => f.pago).reduce((s,f) => s + Number(f.valor), 0);
    const totalPend = fin.filter(f => !f.pago).reduce((s,f) => s + Number(f.valor), 0);
    const totalVenc = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje).reduce((s,f) => s + Number(f.valor), 0);
    container.querySelector('#metricas').innerHTML = `
      <div class="metric"><div class="metric-label">Recebido</div><div class="metric-value">${money(totalRec)}</div></div>
      <div class="metric"><div class="metric-label">A receber</div><div class="metric-value">${money(totalPend)}</div></div>
      <div class="metric" style="border-left-color:var(--erro)"><div class="metric-label">Vencido</div><div class="metric-value">${money(totalVenc)}</div></div>`;
    container.querySelector('#lista').innerHTML = filtrados.length === 0 ? '<p style="color:var(--texto-suave)">Nada por aqui.</p>'
      : `<table><thead><tr><th>Cliente</th><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
         <tbody>${filtrados.map(f => `<tr>
           <td>${escapeHtml(f.clientes?.nome ?? '')}</td>
           <td>${escapeHtml(f.descricao ?? '')}</td>
           <td>${money(f.valor)}</td>
           <td>${f.vencimento ?? ''}</td>
           <td>${f.pago ? '<span class="badge badge-pago">Pago</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
           <td><button class="btn-icon" data-toggle="${f.id}" data-pago="${f.pago}">${f.pago ? '↺' : '✓'}</button></td>
         </tr>`).join('')}</tbody></table>`;
    container.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
      const pago = b.dataset.pago !== 'true';
      const payload = pago ? { pago: true, data_pagamento: hoje } : { pago: false, data_pagamento: null };
      const { error } = await supabase.from('financeiro').update(payload).eq('id', b.dataset.toggle);
      if (error) toast(error.message, 'erro'); else carregar();
    });
  };
  await carregar();
  container.querySelector('#filtro').onchange = carregar;
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
