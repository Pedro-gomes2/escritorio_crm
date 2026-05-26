import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { data as fmtData } from '../lib/format.js';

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
      : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Cliente</th><th>Processo</th><th>Status</th><th>Ações</th></tr></thead>
         <tbody>${prazos.map(p => `<tr data-go="#processos/${p.processo_id}">
             <td>${p.fatal ? '<span class="badge badge-fatal">FATAL</span> ' : ''}${p.tipo}</td>
             <td>${escapeHtml(p.descricao ?? '')}</td>
             <td>${fmtData(p.data_hora)}</td>
             <td>${escapeHtml(p.processos?.clientes?.nome ?? '')}</td>
             <td>${escapeHtml(p.processos?.numero_processo ?? '')}</td>
             <td>${p.concluido ? '<span class="badge badge-pago">Concluído</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
             <td style="display:flex;gap:4px;">
               <button class="btn-icon" data-edit="${p.id}" title="Editar">✏️</button>
               <button class="btn-icon" data-del="${p.id}" title="Excluir">🗑</button>
             </td>
           </tr>`).join('')}</tbody></table>`;

    // Navegação ao processo: só se clicar fora dos botões
    lista.querySelectorAll('tr[data-go]').forEach(tr => tr.onclick = (e) => {
      if (e.target.closest('button')) return;
      location.hash = tr.dataset.go;
    });

    lista.querySelectorAll('[data-edit]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      const prazo = prazos.find(x => x.id === b.dataset.edit);
      if (prazo) await abrirEditModal(prazo, carregar);
    });

    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      if (!await confirmar('Excluir este prazo definitivamente?')) return;
      const { error } = await supabase.from('prazos_audiencias').delete().eq('id', b.dataset.del);
      if (error) toast(error.message, 'erro');
      else { toast('Prazo excluído', 'sucesso'); carregar(); }
    });
  };
  await carregar();
  container.querySelector('#filtro').onchange = carregar;
}

async function abrirEditModal(prazo, reload) {
  const form = el('div');
  const dh = new Date(prazo.data_hora);
  const dhInput = `${dh.getFullYear()}-${String(dh.getMonth()+1).padStart(2,'0')}-${String(dh.getDate()).padStart(2,'0')}T${String(dh.getHours()).padStart(2,'0')}:${String(dh.getMinutes()).padStart(2,'0')}`;
  form.innerHTML = `
    <div class="form-row"><label>Tipo</label><select id="pr-tipo">
      <option value="prazo" ${prazo.tipo === 'prazo' ? 'selected' : ''}>Prazo</option>
      <option value="audiencia" ${prazo.tipo === 'audiencia' ? 'selected' : ''}>Audiência</option>
    </select></div>
    <div class="form-row"><label>Descrição</label><input id="pr-desc" value="${(prazo.descricao ?? '').replace(/"/g,'&quot;')}"></div>
    <div class="form-row"><label>Data/hora*</label><input id="pr-data" type="datetime-local" value="${dhInput}" required></div>
    <div class="form-row"><label><input type="checkbox" id="pr-fatal" ${prazo.fatal ? 'checked' : ''}> Prazo fatal</label></div>
    <div class="form-row"><label><input type="checkbox" id="pr-conc" ${prazo.concluido ? 'checked' : ''}> Concluído</label></div>
    <div class="form-row"><label><input type="checkbox" id="pr-vis" ${prazo.visivel_cliente ? 'checked' : ''}> Visível para o cliente</label></div>`;
  const ok = await modal({
    titulo: 'Editar prazo',
    conteudo: form,
    textoConfirm: 'Salvar',
    onConfirm: async (b) => {
      const dhv = b.querySelector('#pr-data').value;
      if (!dhv) { toast('Data/hora obrigatória', 'erro'); return false; }
      const payload = {
        tipo: b.querySelector('#pr-tipo').value,
        descricao: b.querySelector('#pr-desc').value.trim() || null,
        data_hora: new Date(dhv).toISOString(),
        fatal: b.querySelector('#pr-fatal').checked,
        concluido: b.querySelector('#pr-conc').checked,
        visivel_cliente: b.querySelector('#pr-vis').checked,
      };
      const { error } = await supabase.from('prazos_audiencias').update(payload).eq('id', prazo.id);
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Prazo atualizado', 'sucesso');
      return true;
    },
  });
  if (ok) reload();
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
