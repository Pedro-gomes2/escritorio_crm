import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { data as fmtData, googleCalendarUrl } from '../lib/format.js';
import { linkDocumento, uploadFiles, deleteDocumento, makeDropzone, formatTamanho } from '../lib/storage.js';
import { openDocModal, abrirGerarPeca } from './clientes.js';
import { abrirMenuAutomacoes } from '../lib/automacao.js';

export async function render(container, params) {
  if (!params?.id) { container.innerHTML = '<p>Processo não informado.</p>'; return; }
  const id = params.id;
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const proc = await call(supabase.from('processos').select('*, clientes(*)').eq('id', id).single());
  if (!proc) return;
  container.innerHTML = `
    <header style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
      <div>
        <a href="#clientes/${proc.cliente_id}" style="font-size:13px;">← Voltar para ${escapeHtml(proc.clientes?.nome ?? 'cliente')}</a>
        <h1 style="margin-top:8px;">${escapeHtml(proc.numero_processo ?? 'Processo sem número')}</h1>
        <p style="color:var(--texto-suave);font-size:13px;">${escapeHtml(proc.vara ?? '')} · ${escapeHtml(proc.comarca ?? '')} · ${escapeHtml(proc.area ?? '')} · <span class="badge badge-${proc.status}">${proc.status}</span> ${proc.visivel_cliente ? '· 👁️ visível ao cliente' : ''}</p>
        <p style="margin-top:8px;">${escapeHtml(proc.objeto ?? '')}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-secondary" id="btn-aut-proc">⚡ Automações</button>
        <button class="btn-secondary" id="btn-gerar-peca-proc">📄 Gerar peça</button>
        <button class="btn-secondary" id="btn-editar-proc">✏️ Editar</button>
        <button class="btn-danger" id="btn-excluir-proc">🗑 Excluir</button>
      </div>
    </header>
    <div class="tabs">
      <button class="tab active" data-tab="documentos">Documentos</button>
      <button class="tab" data-tab="prazos">Prazos & Audiências</button>
      <button class="tab" data-tab="andamentos">Andamentos</button>
    </div>
    <div id="tab-body"></div>`;
  const body = container.querySelector('#tab-body');
  const tabs = {
    documentos: () => tabDocs(body, proc),
    prazos: () => tabPrazos(body, proc),
    andamentos: () => tabAndamentos(body, proc),
  };
  container.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    container.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    tabs[t.dataset.tab]();
  });
  container.querySelector('#btn-gerar-peca-proc').onclick = () =>
    abrirGerarPeca(proc.clientes, proc.id);
  container.querySelector('#btn-aut-proc').onclick = () =>
    abrirMenuAutomacoes('processo', proc.id, { processo: proc, cliente: proc.clientes });
  container.querySelector('#btn-editar-proc').onclick = () =>
    abrirEditProcessoModal(proc, () => render(container, { id }));
  container.querySelector('#btn-excluir-proc').onclick = () =>
    excluirProcesso(proc);
  tabs.documentos();
}

async function abrirEditProcessoModal(proc, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Número do processo</label><input id="ep-num" value="${escapeAttr(proc.numero_processo ?? '')}"></div>
    <div class="form-row"><label>Vara</label><input id="ep-vara" value="${escapeAttr(proc.vara ?? '')}"></div>
    <div class="form-row"><label>Comarca</label><input id="ep-com" value="${escapeAttr(proc.comarca ?? '')}"></div>
    <div class="form-row"><label>Área</label><input id="ep-area" value="${escapeAttr(proc.area ?? '')}" placeholder="cível, trabalhista, criminal..."></div>
    <div class="form-row"><label>Status</label><select id="ep-status">
      <option value="ativo" ${proc.status === 'ativo' ? 'selected' : ''}>Ativo</option>
      <option value="arquivado" ${proc.status === 'arquivado' ? 'selected' : ''}>Arquivado</option>
      <option value="suspenso" ${proc.status === 'suspenso' ? 'selected' : ''}>Suspenso</option>
    </select></div>
    <div class="form-row"><label>Objeto</label><textarea id="ep-obj" rows="3">${escapeHtml(proc.objeto ?? '')}</textarea></div>
    <div class="form-row"><label><input type="checkbox" id="ep-vis" ${proc.visivel_cliente ? 'checked' : ''}> Visível para o cliente</label></div>`;
  const ok = await modal({
    titulo: 'Editar processo',
    conteudo: form,
    textoConfirm: 'Salvar',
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
      const { error } = await supabase.from('processos').update(payload).eq('id', proc.id);
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Processo atualizado', 'sucesso');
      return true;
    },
  });
  if (ok) reload();
}

async function excluirProcesso(proc) {
  if (!await confirmar(`Excluir este processo? Todos os prazos, andamentos e documentos vinculados serão apagados também.`)) return;
  const { error } = await supabase.from('processos').delete().eq('id', proc.id);
  if (error) { toast(error.message, 'erro'); return; }
  toast('Processo excluído', 'sucesso');
  location.hash = `#clientes/${proc.cliente_id}`;
}

function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }

async function tabDocs(body, proc) {
  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
      <div id="dropzone-p" class="dropzone">
        <span>📎 Arraste arquivos aqui ou <button class="btn-link" id="btn-pick-p">selecione</button></span>
        <input type="file" id="file-input-p" multiple hidden>
      </div>
      <button class="btn-secondary" id="btn-link-p">+ Adicionar link externo</button>
    </div>
    <div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const docs = await call(supabase.from('documentos').select('*').eq('processo_id', proc.id).order('created_at', { ascending: false }));
    if (!docs) return;
    lista.innerHTML = docs.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum documento neste processo.</p>'
      : `<table><thead><tr><th>Nome</th><th>Tipo</th><th>Origem</th><th>Tamanho</th><th>Visível</th><th></th></tr></thead>
         <tbody>${docs.map(d => `<tr>
           <td><a href="${linkDocumento(d) ?? '#'}" target="_blank" rel="noopener">${escapeHtml(d.nome)} ↗</a></td>
           <td>${escapeHtml(d.tipo ?? '')}</td>
           <td>${d.storage_key ? '📦 Storage' : '🔗 Externo'}</td>
           <td>${d.storage_key ? formatTamanho(d.tamanho_bytes) : ''}</td>
           <td><input type="checkbox" data-toggle-vis="${d.id}" ${d.visivel_cliente ? 'checked' : ''}></td>
           <td><button class="btn-icon" data-del="${d.id}">🗑</button></td>
         </tr>`).join('')}</tbody></table>`;
    lista.querySelectorAll('[data-toggle-vis]').forEach(i => i.onchange = async () => {
      await supabase.from('documentos').update({ visivel_cliente: i.checked }).eq('id', i.dataset.toggleVis);
    });
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmar('Excluir documento?')) return;
      const doc = docs.find(x => x.id === b.dataset.del);
      const r = await deleteDocumento(doc);
      if (r.ok) { toast('Documento excluído', 'sucesso'); carregar(); }
      else toast(r.error, 'erro');
    });
  };
  await carregar();

  const fi = body.querySelector('#file-input-p');
  const dz = body.querySelector('#dropzone-p');
  body.querySelector('#btn-pick-p').onclick = () => fi.click();
  fi.onchange = async (e) => {
    if (e.target.files?.length) {
      await uploadFiles(e.target.files, { clienteId: proc.cliente_id, processoId: proc.id });
      fi.value = '';
      carregar();
    }
  };
  makeDropzone(dz, async (files) => {
    await uploadFiles(files, { clienteId: proc.cliente_id, processoId: proc.id });
    carregar();
  });
  body.querySelector('#btn-link-p').onclick = () => openDocModal(proc.cliente_id, proc.id, carregar);
}

async function tabPrazos(body, proc) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo">+ Adicionar prazo/audiência</button>
    </div><div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const prazos = await call(supabase.from('prazos_audiencias').select('*').eq('processo_id', proc.id).order('data_hora'));
    if (!prazos) return;
    lista.innerHTML = prazos.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum prazo.</p>'
      : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data/hora</th><th>Fatal</th><th>Concluído</th><th>Visível</th><th>Google</th><th></th></tr></thead>
         <tbody>${prazos.map(p => {
           const gUrl = googleCalendarUrl({
             titulo: `${p.fatal ? '⚠ FATAL ' : ''}${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}: ${p.descricao ?? ''}`,
             inicio: p.data_hora,
             descricao: p.descricao ?? '',
           });
           return `<tr>
             <td>${p.tipo}</td><td>${escapeHtml(p.descricao ?? '')}</td><td>${fmtData(p.data_hora)}</td>
             <td><input type="checkbox" data-fatal="${p.id}" ${p.fatal ? 'checked' : ''}></td>
             <td><input type="checkbox" data-conc="${p.id}" ${p.concluido ? 'checked' : ''}></td>
             <td><input type="checkbox" data-vis="${p.id}" ${p.visivel_cliente ? 'checked' : ''}></td>
             <td><a class="btn-icon" href="${gUrl}" target="_blank" rel="noopener" title="Adicionar ao Google Calendar" onclick="event.stopPropagation()">📅</a></td>
             <td><button class="btn-icon" data-del="${p.id}">🗑</button></td>
           </tr>`;
         }).join('')}</tbody></table>`;
    const wire = (sel, campo) => lista.querySelectorAll(`[${sel}]`).forEach(i => i.onchange = async () => {
      const id = i.getAttribute(sel);
      await supabase.from('prazos_audiencias').update({ [campo]: i.checked }).eq('id', id);
    });
    wire('data-fatal', 'fatal'); wire('data-conc', 'concluido'); wire('data-vis', 'visivel_cliente');
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmar('Excluir prazo?')) return;
      const id = b.dataset.del;
      await supabase.from('prazos_audiencias').delete().eq('id', id); carregar();
    });
  };
  await carregar();
  body.querySelector('#btn-novo').onclick = () => openPrazoModal(proc.id, carregar);
}

async function openPrazoModal(processoId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Tipo</label><select id="pr-tipo"><option value="prazo">Prazo</option><option value="audiencia">Audiência</option></select></div>
    <div class="form-row"><label>Descrição</label><input id="pr-desc"></div>
    <div class="form-row"><label>Data/hora*</label><input id="pr-data" type="datetime-local" required></div>
    <div class="form-row"><label><input type="checkbox" id="pr-fatal"> Prazo fatal</label></div>
    <div class="form-row"><label><input type="checkbox" id="pr-vis"> Visível para o cliente</label></div>`;
  await modal({
    titulo: 'Novo prazo/audiência', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const dh = b.querySelector('#pr-data').value;
      if (!dh) { toast('Data/hora obrigatória', 'erro'); return false; }
      const { error } = await supabase.from('prazos_audiencias').insert({
        processo_id: processoId,
        tipo: b.querySelector('#pr-tipo').value,
        descricao: b.querySelector('#pr-desc').value.trim() || null,
        data_hora: new Date(dh).toISOString(),
        fatal: b.querySelector('#pr-fatal').checked,
        visivel_cliente: b.querySelector('#pr-vis').checked,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      reload(); return true;
    },
  });
}

async function tabAndamentos(body, proc) {
  body.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h3 style="margin-bottom:8px;">Adicionar andamento</h3>
      <div class="form-row"><label>Data</label><input id="a-data" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
      <div class="form-row"><label>Descrição*</label><textarea id="a-desc" rows="3"></textarea></div>
      <div class="form-row"><label><input type="checkbox" id="a-vis"> Visível ao cliente</label></div>
      <button class="btn-primary" id="btn-add">Adicionar</button>
    </div>
    <div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const ands = await call(supabase.from('andamentos').select('*').eq('processo_id', proc.id).order('data', { ascending: false }));
    if (!ands) return;
    lista.innerHTML = ands.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum andamento.</p>'
      : ands.map(a => `<div class="card" style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${a.data}</strong>
            <span style="font-size:12px;color:var(--texto-suave);">${a.visivel_cliente ? '👁️ visível' : 'interno'}</span>
          </div>
          <p style="margin-top:6px;">${escapeHtml(a.descricao)}</p>
        </div>`).join('');
  };
  await carregar();
  body.querySelector('#btn-add').onclick = async () => {
    const desc = body.querySelector('#a-desc').value.trim();
    if (!desc) { toast('Descrição obrigatória', 'erro'); return; }
    const { error } = await supabase.from('andamentos').insert({
      processo_id: proc.id,
      data: body.querySelector('#a-data').value,
      descricao: desc,
      visivel_cliente: body.querySelector('#a-vis').checked,
    });
    if (error) toast(error.message, 'erro'); else { toast('Andamento registrado', 'sucesso'); body.querySelector('#a-desc').value = ''; carregar(); }
  };
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
