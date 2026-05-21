import { supabase } from '../supabase-config.js';
import { call } from '../lib/ui.js';

export async function render(container) {
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>Processos</h1>
    </header>
    <div style="display:grid;grid-template-columns:1fr 200px 200px;gap:8px;margin-bottom:12px;">
      <input id="f-busca" placeholder="Buscar por número, vara, área...">
      <select id="f-status"><option value="">Todos os status</option><option value="ativo">Ativo</option><option value="arquivado">Arquivado</option><option value="suspenso">Suspenso</option></select>
      <input id="f-area" placeholder="Área">
    </div>
    <div id="lista"></div>`;
  const lista = container.querySelector('#lista');
  const carregar = async () => {
    const busca = container.querySelector('#f-busca').value.trim();
    const status = container.querySelector('#f-status').value;
    const area = container.querySelector('#f-area').value.trim();
    let q = supabase.from('processos').select('*, clientes(nome)').order('created_at', { ascending: false });
    if (status) q = q.eq('status', status);
    if (area) q = q.ilike('area', `%${area}%`);
    const procs = await call(q);
    if (!procs) return;
    const filtrados = busca ? procs.filter(p => `${p.numero_processo} ${p.vara} ${p.area} ${p.clientes?.nome}`.toLowerCase().includes(busca.toLowerCase())) : procs;
    lista.innerHTML = filtrados.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum processo.</p>'
      : `<table><thead><tr><th>Número</th><th>Cliente</th><th>Vara</th><th>Área</th><th>Status</th></tr></thead>
         <tbody>${filtrados.map(p => `<tr onclick="location.hash='#processos/${p.id}'">
           <td>${esc(p.numero_processo ?? '')}</td>
           <td>${esc(p.clientes?.nome ?? '')}</td>
           <td>${esc(p.vara ?? '')}</td>
           <td>${esc(p.area ?? '')}</td>
           <td><span class="badge badge-${p.status}">${p.status}</span></td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  let timer;
  ['f-busca','f-status','f-area'].forEach(id => {
    const elx = container.querySelector('#'+id);
    elx.oninput = elx.onchange = () => { clearTimeout(timer); timer = setTimeout(carregar, 200); };
  });
}

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
