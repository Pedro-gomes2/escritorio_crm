import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar, modalConfirmDigitando } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink, money, data as fmtData } from '../lib/format.js';
import { linkDocumento, uploadFiles, deleteDocumento, makeDropzone, formatTamanho } from '../lib/storage.js';
import { uuidv4 } from '../lib/uuid.js';

export async function render(container, params = {}) {
  if (params.id) return renderPerfil(container, params.id);
  return renderLista(container);
}

async function renderLista(container) {
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>Clientes</h1>
      <button class="btn-primary" id="btn-novo">+ Novo cliente</button>
    </header>
    <div class="form-row"><input id="busca" placeholder="Buscar por nome ou CPF/CNPJ..."></div>
    <div id="tabela-wrap"><div class="spinner-wrap"><div class="spinner"></div></div></div>`;
  const wrap = container.querySelector('#tabela-wrap');
  const carregar = async (filtro = '') => {
    let q = supabase.from('clientes').select('id, nome, cpf_cnpj, telefone, email').order('nome');
    if (filtro) q = q.or(`nome.ilike.%${filtro}%,cpf_cnpj.ilike.%${filtro}%`);
    const lista = await call(q);
    if (!lista) return;
    wrap.innerHTML = lista.length === 0
      ? '<p style="color:var(--texto-suave)">Nenhum cliente.</p>'
      : `<table><thead><tr><th>Nome</th><th>CPF/CNPJ</th><th>Telefone</th><th>E-mail</th></tr></thead>
         <tbody>${lista.map(c => `<tr onclick="location.hash='#clientes/${c.id}'">
           <td>${escapeHtml(c.nome)}</td>
           <td>${escapeHtml(c.cpf_cnpj ?? '')}</td>
           <td>${fmtTel(c.telefone)}</td>
           <td>${escapeHtml(c.email ?? '')}</td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  let timer;
  container.querySelector('#busca').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => carregar(e.target.value.trim()), 250); };
  container.querySelector('#btn-novo').onclick = () => openClienteModal(null, () => renderLista(container));
}

async function renderPerfil(container, id) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const cli = await call(supabase.from('clientes').select('*').eq('id', id).single());
  if (!cli) return;
  container.innerHTML = `
    <header style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
      <div>
        <a href="#clientes" style="font-size:13px;">← Voltar para clientes</a>
        <h1 style="margin-top:8px;">${escapeHtml(cli.nome)}</h1>
        <p style="color:var(--texto-suave);font-size:13px;">${escapeHtml(cli.cpf_cnpj ?? '')} · ${fmtTel(cli.telefone)} · ${escapeHtml(cli.email ?? '')}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-secondary" id="btn-gerar-peca">📄 Gerar peça</button>
        <button class="btn-danger" id="btn-excluir-cliente">🗑 Excluir cliente</button>
      </div>
    </header>
    <div class="tabs">
      <button class="tab active" data-tab="dados">Dados</button>
      <button class="tab" data-tab="processos">Processos</button>
      <button class="tab" data-tab="prazos">Prazos</button>
      <button class="tab" data-tab="financeiro">Financeiro</button>
      <button class="tab" data-tab="documentos">Documentos gerais</button>
      <button class="tab" data-tab="acesso">Acesso externo</button>
    </div>
    <div id="tab-body"></div>`;
  const body = container.querySelector('#tab-body');
  const renderers = {
    dados: () => tabDados(body, cli, () => renderPerfil(container, id)),
    processos: () => tabProcessos(body, cli),
    prazos: () => tabPrazos(body, cli),
    financeiro: () => tabFinanceiro(body, cli),
    documentos: () => tabDocumentos(body, cli),
    acesso: () => tabAcesso(body, cli, () => renderPerfil(container, id)),
  };
  container.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    container.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    renderers[t.dataset.tab]();
  });
  container.querySelector('#btn-excluir-cliente').onclick = () => excluirCliente(cli);
  container.querySelector('#btn-gerar-peca').onclick = () => abrirGerarPeca(cli, null);
  renderers.dados();
}

async function abrirGerarPeca(cli, processoId) {
  const modelos = await call(supabase.from('modelos_peticao').select('id, nome, categoria').order('categoria').order('nome'));
  if (!modelos) return;
  if (modelos.length === 0) {
    toast('Nenhum modelo cadastrado. Vai em "Modelos de peças" pra criar.', 'erro');
    return;
  }
  const form = el('div');
  form.innerHTML = `
    <div class="form-row">
      <label>Modelo</label>
      <select id="g-modelo">
        ${modelos.map(m => `<option value="${m.id}">${escapeHtml((m.categoria ? '[' + m.categoria + '] ' : '') + m.nome)}</option>`).join('')}
      </select>
    </div>
    <p style="font-size:13px;color:var(--texto-suave);">
      A peça abrirá em nova aba, já preenchida com dados deste cliente${processoId ? ' e processo' : ''}. Você pode imprimir, salvar como PDF (impressão → "Salvar como PDF") ou salvar nos documentos.
    </p>`;
  await modal({
    titulo: 'Gerar peça preenchida',
    conteudo: form,
    textoConfirm: 'Abrir peça',
    onConfirm: async (b) => {
      const modeloId = b.querySelector('#g-modelo').value;
      const url = `peticao.html?modelo=${modeloId}&cliente=${cli.id}${processoId ? `&processo=${processoId}` : ''}`;
      window.open(url, '_blank');
      return true;
    },
  });
}

export { abrirGerarPeca };

async function excluirCliente(cli) {
  const ok = await modalConfirmDigitando({
    titulo: 'Excluir cliente',
    mensagem: `Isso apagará <strong>PERMANENTEMENTE</strong> o cliente <strong>${escapeHtml(cli.nome)}</strong> e TODOS os processos, prazos, andamentos, documentos e lançamentos financeiros vinculados a ele. Não há recuperação.`,
    paraDigitar: cli.nome,
  });
  if (!ok) return;
  const { error } = await supabase.from('clientes').delete().eq('id', cli.id);
  if (error) { toast(error.message, 'erro'); return; }
  toast('Cliente excluído', 'sucesso');
  location.hash = '#clientes';
}

function tabDados(body, cli, reload) {
  body.innerHTML = `
    <div class="card">
      <div class="form-row"><label>Nome</label><input id="f-nome" value="${escapeAttr(cli.nome)}"></div>
      <div class="form-row"><label>CPF/CNPJ</label><input id="f-cpf" value="${escapeAttr(cli.cpf_cnpj ?? '')}"></div>
      <div class="form-row"><label>Telefone</label><input id="f-tel" value="${escapeAttr(cli.telefone ?? '')}"></div>
      <div class="form-row"><label>E-mail</label><input id="f-email" value="${escapeAttr(cli.email ?? '')}"></div>
      <div class="form-row"><label>Endereço</label><input id="f-end" value="${escapeAttr(cli.endereco ?? '')}"></div>
      <div class="form-row"><label>Observações</label><textarea id="f-obs" rows="4">${escapeHtml(cli.observacoes ?? '')}</textarea></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        ${cli.telefone ? `<a class="btn-wa" href="${whatsappLink(cli.telefone, `Olá ${cli.nome}`)}" target="_blank">WhatsApp</a>` : ''}
        <button class="btn-primary" id="btn-salvar">Salvar</button>
      </div>
    </div>`;
  body.querySelector('#btn-salvar').onclick = async () => {
    const payload = {
      nome: body.querySelector('#f-nome').value.trim(),
      cpf_cnpj: body.querySelector('#f-cpf').value.trim() || null,
      telefone: body.querySelector('#f-tel').value.trim() || null,
      email: body.querySelector('#f-email').value.trim() || null,
      endereco: body.querySelector('#f-end').value.trim() || null,
      observacoes: body.querySelector('#f-obs').value.trim() || null,
    };
    const { error } = await supabase.from('clientes').update(payload).eq('id', cli.id);
    if (error) toast(error.message, 'erro'); else { toast('Salvo', 'sucesso'); reload(); }
  };
}

async function tabProcessos(body, cli) {
  body.innerHTML = `
    <div style="margin-bottom:12px;display:flex;gap:8px;">
      <input id="filtro-proc" placeholder="Filtrar por número, vara, área..." style="flex:1;">
      <button class="btn-primary" id="btn-novo-proc">+ Novo processo</button>
    </div>
    <div id="lista-proc"></div>`;
  const lista = body.querySelector('#lista-proc');
  const carregar = async (filtro = '') => {
    const procs = await call(supabase.from('processos').select('*').eq('cliente_id', cli.id).order('created_at', { ascending: false }));
    if (!procs) return;
    const filtrados = filtro ? procs.filter(p => `${p.numero_processo} ${p.vara} ${p.area}`.toLowerCase().includes(filtro.toLowerCase())) : procs;
    lista.innerHTML = filtrados.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum processo.</p>'
      : `<table><thead><tr><th>Número</th><th>Vara</th><th>Área</th><th>Status</th></tr></thead>
         <tbody>${filtrados.map(p => `<tr onclick="location.hash='#processos/${p.id}'">
           <td>${escapeHtml(p.numero_processo ?? '')}</td><td>${escapeHtml(p.vara ?? '')}</td>
           <td>${escapeHtml(p.area ?? '')}</td><td><span class="badge badge-${p.status}">${p.status}</span></td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  body.querySelector('#filtro-proc').oninput = (e) => carregar(e.target.value);
  body.querySelector('#btn-novo-proc').onclick = () => openProcessoModal(null, cli.id, carregar);
}

async function tabPrazos(body, cli) {
  body.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const prazos = await call(supabase.from('prazos_audiencias').select('*, processos!inner(numero_processo, cliente_id)').eq('processos.cliente_id', cli.id).order('data_hora'));
  if (!prazos) return;
  body.innerHTML = prazos.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum prazo.</p>'
    : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Processo</th><th>Status</th></tr></thead>
       <tbody>${prazos.map(p => `<tr>
         <td>${p.fatal ? '<span class="badge badge-fatal">FATAL</span> ' : ''}${p.tipo}</td>
         <td>${escapeHtml(p.descricao ?? '')}</td>
         <td>${fmtData(p.data_hora)}</td>
         <td>${escapeHtml(p.processos?.numero_processo ?? '')}</td>
         <td>${p.concluido ? '<span class="badge badge-pago">Concluído</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
       </tr>`).join('')}</tbody></table>`;
}

async function tabFinanceiro(body, cli) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo-fin">+ Novo lançamento</button>
    </div>
    <div id="lista-fin"></div>`;
  const lista = body.querySelector('#lista-fin');
  const carregar = async () => {
    const fin = await call(supabase.from('financeiro').select('*').eq('cliente_id', cli.id).order('vencimento', { ascending: false }));
    if (!fin) return;
    const totalRec = fin.filter(f => f.pago).reduce((s,f) => s + Number(f.valor), 0);
    const totalPend = fin.filter(f => !f.pago).reduce((s,f) => s + Number(f.valor), 0);
    lista.innerHTML = `
      <div style="display:flex;gap:16px;margin-bottom:12px;">
        <div class="metric" style="flex:1;"><div class="metric-label">Recebido</div><div class="metric-value">${money(totalRec)}</div></div>
        <div class="metric" style="flex:1;"><div class="metric-label">A receber</div><div class="metric-value">${money(totalPend)}</div></div>
      </div>
      ${fin.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum lançamento.</p>'
        : `<table><thead><tr><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
           <tbody>${fin.map(f => `<tr>
             <td>${escapeHtml(f.descricao ?? '')}</td>
             <td>${money(f.valor)}</td>
             <td>${f.vencimento ?? ''}</td>
             <td>${f.pago ? '<span class="badge badge-pago">Pago</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
             <td><button class="btn-icon" data-toggle="${f.id}" data-pago="${f.pago}">${f.pago ? 'Marcar pendente' : 'Marcar pago'}</button></td>
           </tr>`).join('')}</tbody></table>`}`;
    lista.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
      const pago = b.dataset.pago !== 'true';
      const payload = pago ? { pago: true, data_pagamento: new Date().toISOString().slice(0,10) } : { pago: false, data_pagamento: null };
      const { error } = await supabase.from('financeiro').update(payload).eq('id', b.dataset.toggle);
      if (error) toast(error.message, 'erro'); else carregar();
    });
  };
  await carregar();
  body.querySelector('#btn-novo-fin').onclick = () => openFinModal(cli.id, carregar);
}

async function tabDocumentos(body, cli) {
  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
      <div id="dropzone" class="dropzone">
        <span>📎 Arraste arquivos aqui ou <button class="btn-link" id="btn-pick">selecione</button></span>
        <input type="file" id="file-input" multiple hidden>
      </div>
      <button class="btn-secondary" id="btn-link">+ Adicionar link externo</button>
    </div>
    <div id="lista-doc"></div>`;
  const lista = body.querySelector('#lista-doc');
  const carregar = async () => {
    const docs = await call(supabase.from('documentos').select('*').eq('cliente_id', cli.id).is('processo_id', null).order('created_at', { ascending: false }));
    if (!docs) return;
    lista.innerHTML = docs.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum documento geral.</p>'
      : `<table><thead><tr><th>Nome</th><th>Tipo</th><th>Origem</th><th>Tamanho</th><th>Visível</th><th></th></tr></thead>
         <tbody>${docs.map(d => `<tr>
           <td><a href="${linkDocumento(d) ?? '#'}" target="_blank" rel="noopener">${escapeHtml(d.nome)} ↗</a></td>
           <td>${escapeHtml(d.tipo ?? '')}</td>
           <td>${d.storage_key ? '📦 Storage' : '🔗 Externo'}</td>
           <td>${d.storage_key ? formatTamanho(d.tamanho_bytes) : ''}</td>
           <td><input type="checkbox" data-vis="${d.id}" ${d.visivel_cliente ? 'checked' : ''}></td>
           <td><button class="btn-icon" data-del="${d.id}" title="Excluir">🗑</button></td>
         </tr>`).join('')}</tbody></table>`;
    lista.querySelectorAll('[data-vis]').forEach(i => i.onchange = async () => {
      await supabase.from('documentos').update({ visivel_cliente: i.checked }).eq('id', i.dataset.vis);
    });
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmar('Excluir este documento?')) return;
      const doc = docs.find(x => x.id === b.dataset.del);
      const r = await deleteDocumento(doc);
      if (r.ok) { toast('Documento excluído', 'sucesso'); carregar(); }
      else toast(r.error, 'erro');
    });
  };
  await carregar();

  // Upload via input ou drag-drop
  const fi = body.querySelector('#file-input');
  const dz = body.querySelector('#dropzone');
  body.querySelector('#btn-pick').onclick = () => fi.click();
  fi.onchange = async (e) => {
    if (e.target.files?.length) {
      await uploadFiles(e.target.files, { clienteId: cli.id });
      fi.value = '';
      carregar();
    }
  };
  makeDropzone(dz, async (files) => {
    await uploadFiles(files, { clienteId: cli.id });
    carregar();
  });
  body.querySelector('#btn-link').onclick = () => openDocModal(cli.id, null, carregar);
}

function tabAcesso(body, cli, reload) {
  const link = `${location.origin}${location.pathname.replace(/index\.html?$/, '')}cliente.html?id=${cli.token_consulta}`;
  body.innerHTML = `
    <div class="card">
      <p style="margin-bottom:12px;">Link público de consulta para o cliente:</p>
      <div style="display:flex;gap:8px;">
        <input value="${link}" readonly id="f-link">
        <button class="btn-primary" id="btn-copiar">Copiar</button>
      </div>
      <p style="margin-top:16px;color:var(--texto-suave);font-size:13px;">Apenas itens marcados como "visível para cliente" aparecerão.</p>
      <button class="btn-secondary" id="btn-regen" style="margin-top:12px;">Regenerar token</button>
    </div>`;
  body.querySelector('#btn-copiar').onclick = () => {
    navigator.clipboard.writeText(link);
    toast('Link copiado', 'sucesso');
  };
  body.querySelector('#btn-regen').onclick = async () => {
    if (!await confirmar('Regenerar invalida o link atual. Continuar?')) return;
    const novo = uuidv4();
    const { error } = await supabase.from('clientes').update({ token_consulta: novo }).eq('id', cli.id);
    if (error) toast(error.message, 'erro'); else { toast('Token regenerado', 'sucesso'); reload(); }
  };
}

async function openClienteModal(_, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="c-nome" required></div>
    <div class="form-row"><label>CPF/CNPJ</label><input id="c-cpf"></div>
    <div class="form-row"><label>Telefone</label><input id="c-tel"></div>
    <div class="form-row"><label>E-mail</label><input id="c-email"></div>`;
  await modal({
    titulo: 'Novo cliente', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#c-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const { error } = await supabase.from('clientes').insert({
        nome,
        cpf_cnpj: b.querySelector('#c-cpf').value.trim() || null,
        telefone: b.querySelector('#c-tel').value.trim() || null,
        email: b.querySelector('#c-email').value.trim() || null,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Cliente criado', 'sucesso'); reload(); return true;
    },
  });
}

async function openProcessoModal(_proc, clienteId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Número do processo</label><input id="p-num"></div>
    <div class="form-row"><label>Vara</label><input id="p-vara"></div>
    <div class="form-row"><label>Comarca</label><input id="p-com"></div>
    <div class="form-row"><label>Área</label><input id="p-area" placeholder="cível, trabalhista, criminal..."></div>
    <div class="form-row"><label>Status</label><select id="p-status"><option value="ativo">Ativo</option><option value="arquivado">Arquivado</option><option value="suspenso">Suspenso</option></select></div>
    <div class="form-row"><label>Objeto</label><textarea id="p-obj" rows="3"></textarea></div>
    <div class="form-row"><label><input type="checkbox" id="p-vis"> Visível para o cliente</label></div>`;
  await modal({
    titulo: 'Novo processo', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const { error } = await supabase.from('processos').insert({
        cliente_id: clienteId,
        numero_processo: b.querySelector('#p-num').value.trim() || null,
        vara: b.querySelector('#p-vara').value.trim() || null,
        comarca: b.querySelector('#p-com').value.trim() || null,
        area: b.querySelector('#p-area').value.trim() || null,
        status: b.querySelector('#p-status').value,
        objeto: b.querySelector('#p-obj').value.trim() || null,
        visivel_cliente: b.querySelector('#p-vis').checked,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Processo criado', 'sucesso'); reload(); return true;
    },
  });
}

async function openFinModal(clienteId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Descrição</label><input id="ff-desc"></div>
    <div class="form-row"><label>Valor (R$)</label><input id="ff-val" type="number" step="0.01" required></div>
    <div class="form-row"><label>Vencimento</label><input id="ff-venc" type="date"></div>
    <div class="form-row"><label>Forma de pagamento</label><input id="ff-forma"></div>
    <div class="form-row"><label><input type="checkbox" id="ff-pago"> Já pago</label></div>`;
  await modal({
    titulo: 'Novo lançamento', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const valor = parseFloat(b.querySelector('#ff-val').value);
      if (!valor) { toast('Valor obrigatório', 'erro'); return false; }
      const pago = b.querySelector('#ff-pago').checked;
      const { error } = await supabase.from('financeiro').insert({
        cliente_id: clienteId, descricao: b.querySelector('#ff-desc').value.trim() || null,
        valor, vencimento: b.querySelector('#ff-venc').value || null,
        forma_pagamento: b.querySelector('#ff-forma').value.trim() || null,
        pago, data_pagamento: pago ? new Date().toISOString().slice(0,10) : null,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Lançamento criado', 'sucesso'); reload(); return true;
    },
  });
}

export async function openDocModal(clienteId, processoId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="d-nome" required></div>
    <div class="form-row"><label>URL*</label><input id="d-url" required placeholder="https://drive.google.com/..."></div>
    <div class="form-row"><label>Tipo</label><input id="d-tipo" placeholder="contrato, RG, petição..."></div>
    <div class="form-row"><label><input type="checkbox" id="d-vis"> Visível para o cliente</label></div>`;
  await modal({
    titulo: 'Novo documento', conteudo: form, textoConfirm: 'Adicionar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#d-nome').value.trim();
      const url = b.querySelector('#d-url').value.trim();
      if (!nome || !url) { toast('Nome e URL obrigatórios', 'erro'); return false; }
      const { error } = await supabase.from('documentos').insert({
        cliente_id: clienteId, processo_id: processoId, nome, url,
        tipo: b.querySelector('#d-tipo').value.trim() || null,
        visivel_cliente: b.querySelector('#d-vis').checked,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Documento adicionado', 'sucesso'); reload(); return true;
    },
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
