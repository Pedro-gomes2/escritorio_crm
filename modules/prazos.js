import { supabase } from '../supabase-config.js';
import { call } from '../lib/ui.js';
import { data as fmtData, googleCalendarUrl } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = `
    <header style="margin-bottom:16px;"><h1>Prazos & Audiências</h1></header>
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <select id="filtro"><option value="todos">Todos</option><option value="hoje">Hoje</option><option value="semana">Esta semana</option><option value="mes">Este mês</option><option value="vencidos">Vencidos</option><option value="fatais">Fatais</option></select>
    </div>
    <div id="lista"></div>`;
  const lista = container.querySelector('#lista');
  const carregar = async () => {
    const filtro = container.querySelector('#filtro').value;
    let q = supabase.from('prazos_audiencias').select('*, processos!inner(numero_processo, clientes!inner(nome))').order('data_hora');
    const agora = new Date();
    const fim = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return d.toISOString(); };
    const inicioDia = new Date(); inicioDia.setHours(0,0,0,0);
    const fimDia = new Date(); fimDia.setHours(23,59,59,999);
    if (filtro === 'hoje') q = q.gte('data_hora', inicioDia.toISOString()).lte('data_hora', fimDia.toISOString());
    else if (filtro === 'semana') q = q.gte('data_hora', agora.toISOString()).lte('data_hora', fim(7));
    else if (filtro === 'mes') q = q.gte('data_hora', agora.toISOString()).lte('data_hora', fim(30));
    else if (filtro === 'vencidos') q = q.lt('data_hora', agora.toISOString()).eq('concluido', false);
    else if (filtro === 'fatais') q = q.eq('fatal', true).eq('concluido', false);
    const prazos = await call(q);
    if (!prazos) return;
    lista.innerHTML = prazos.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum prazo.</p>'
      : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Cliente</th><th>Processo</th><th>Status</th><th>Google</th></tr></thead>
         <tbody>${prazos.map(p => {
           const gUrl = googleCalendarUrl({
             titulo: `${p.fatal ? '⚠ FATAL ' : ''}${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}: ${p.descricao ?? ''}`,
             inicio: p.data_hora,
             descricao: [p.processos?.clientes?.nome && `Cliente: ${p.processos.clientes.nome}`, p.processos?.numero_processo && `Processo: ${p.processos.numero_processo}`, p.descricao].filter(Boolean).join('\n'),
           });
           return `<tr onclick="location.hash='#processos/${p.processo_id}'">
             <td>${p.fatal ? '<span class="badge badge-fatal">FATAL</span> ' : ''}${p.tipo}</td>
             <td>${escapeHtml(p.descricao ?? '')}</td>
             <td>${fmtData(p.data_hora)}</td>
             <td>${escapeHtml(p.processos?.clientes?.nome ?? '')}</td>
             <td>${escapeHtml(p.processos?.numero_processo ?? '')}</td>
             <td>${p.concluido ? '<span class="badge badge-pago">Concluído</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
             <td><a class="btn-icon" href="${gUrl}" target="_blank" rel="noopener" title="Adicionar ao Google" onclick="event.stopPropagation()">📅</a></td>
           </tr>`;
         }).join('')}</tbody></table>`;
  };
  await carregar();
  container.querySelector('#filtro').onchange = carregar;
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
