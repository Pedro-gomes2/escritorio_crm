import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar, modalConfirmDigitando, skeleton } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink, money, data as fmtData } from '../lib/format.js';
import { linkDocumento, uploadFiles, deleteDocumento, makeDropzone, formatTamanho } from '../lib/storage.js';
import { uuidv4 } from '../lib/uuid.js';
import { abrirMenuAutomacoes } from '../lib/automacao.js';
import { copiarTexto } from '../lib/clipboard.js';

export async function render(container, params = {}) {
  if (params.id) return renderPerfil(container, params.id);
  return renderLista(container);
}

async function renderLista(container) {
  container.innerHTML = `
    <div class="cli-hero">
      <div>
        <h1 style="margin:0;">Clientes</h1>
        <p id="cli-stats" style="color:var(--texto-suave);margin-top:4px;font-size:var(--text-sm);">Carregando...</p>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn-secondary" id="btn-view-toggle" aria-label="Alternar visualização" title="Alternar visualização">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
          <span id="view-toggle-label">Grade</span>
        </button>
        <button class="btn-primary" id="btn-novo">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Novo cliente
        </button>
      </div>
    </div>
    <div class="cli-search-bar">
      <div class="cli-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="busca" placeholder="Buscar por nome, CPF/CNPJ ou e-mail..." aria-label="Buscar cliente">
      </div>
    </div>
    <div id="tabela-wrap"></div>`;

  const wrap = container.querySelector('#tabela-wrap');
  skeleton(wrap, 'table', 6);

  let viewMode = localStorage.getItem('cli-view') || 'table'; // table | grid
  const updateViewLabel = () => {
    container.querySelector('#view-toggle-label').textContent = viewMode === 'table' ? 'Grade' : 'Lista';
  };
  updateViewLabel();

  const carregar = async (filtro = '') => {
    skeleton(wrap, viewMode === 'grid' ? 'cards' : 'table', 6);
    let q = supabase.from('clientes').select('id, nome, cpf_cnpj, telefone, email, created_at').order('nome');
    if (filtro) q = q.or(`nome.ilike.%${filtro}%,cpf_cnpj.ilike.%${filtro}%,email.ilike.%${filtro}%`);
    const lista = await call(q);
    if (!lista) return;

    const stats = container.querySelector('#cli-stats');
    if (stats) stats.textContent = `${lista.length} cliente${lista.length === 1 ? '' : 's'}${filtro ? ` para "${filtro}"` : ''}`;

    if (lista.length === 0) {
      wrap.innerHTML = `
        <div class="cli-empty">
          <div style="font-size:48px;opacity:0.4;">${filtro ? '🔍' : '👥'}</div>
          <div style="margin-top:12px;color:var(--texto-suave);font-weight:500;">
            ${filtro ? `Nenhum cliente encontrado para "${escapeHtml(filtro)}"` : 'Nenhum cliente cadastrado ainda'}
          </div>
          ${!filtro ? '<button class="btn-primary" id="btn-empty-novo" style="margin-top:16px;">+ Cadastrar primeiro cliente</button>' : ''}
        </div>`;
      const btn = container.querySelector('#btn-empty-novo');
      if (btn) btn.onclick = () => openClienteModal(null, () => renderLista(container));
      return;
    }

    if (viewMode === 'grid') {
      wrap.innerHTML = `<div class="cli-grid">${lista.map((c, idx) => `
        <a class="cli-card" href="#clientes/${c.id}" style="animation-delay:${idx * 30}ms;">
          <div class="cli-card-avatar" style="background:hsl(${stringHash(c.nome) % 360}, 45%, 35%);">
            ${(c.nome || '?').charAt(0).toUpperCase()}
          </div>
          <div class="cli-card-body">
            <div class="cli-card-nome">${escapeHtml(c.nome)}</div>
            <div class="cli-card-meta">${escapeHtml(c.cpf_cnpj ?? '—')}</div>
            <div class="cli-card-meta-sub">
              ${c.telefone ? `<span>📞 ${fmtTel(c.telefone)}</span>` : ''}
              ${c.email ? `<span>✉ ${escapeHtml(c.email)}</span>` : ''}
            </div>
          </div>
        </a>
      `).join('')}</div>`;
    } else {
      wrap.innerHTML = `
        <div class="card" style="padding:0;overflow:hidden;">
        <table>
          <thead><tr><th></th><th>Nome</th><th>CPF/CNPJ</th><th>Telefone</th><th>E-mail</th></tr></thead>
          <tbody>${lista.map(c => `<tr onclick="location.hash='#clientes/${c.id}'">
            <td style="width:48px;">
              <div class="cli-avatar-mini" style="background:hsl(${stringHash(c.nome) % 360}, 45%, 35%);">
                ${(c.nome || '?').charAt(0).toUpperCase()}
              </div>
            </td>
            <td style="font-weight:500;">${escapeHtml(c.nome)}</td>
            <td style="font-variant-numeric:tabular-nums;">${escapeHtml(c.cpf_cnpj ?? '—')}</td>
            <td style="font-variant-numeric:tabular-nums;">${fmtTel(c.telefone) || '—'}</td>
            <td>${escapeHtml(c.email ?? '—')}</td>
          </tr>`).join('')}</tbody>
        </table>
        </div>`;
    }
  };

  await carregar();
  let timer;
  container.querySelector('#busca').oninput = (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => carregar(e.target.value.trim()), 250);
  };
  container.querySelector('#btn-novo').onclick = () => openClienteModal(null, () => renderLista(container));
  container.querySelector('#btn-view-toggle').onclick = () => {
    viewMode = viewMode === 'table' ? 'grid' : 'table';
    localStorage.setItem('cli-view', viewMode);
    updateViewLabel();
    carregar(container.querySelector('#busca').value.trim());
  };
}

function stringHash(s) {
  let h = 0;
  for (let i = 0; i < (s || '').length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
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
        <p style="color:var(--texto-suave);font-size:13px;">${[
          cli.cpf_cnpj,
          cli.profissao,
          ({solteiro:'Solteiro(a)',casado:'Casado(a)',divorciado:'Divorciado(a)',viuvo:'Viúvo(a)',uniao_estavel:'União estável',separado:'Separado(a)'})[cli.estado_civil],
          fmtTel(cli.telefone),
          cli.email,
        ].filter(Boolean).map(escapeHtml).join(' · ')}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-secondary" id="btn-automacoes">⚡ Automações</button>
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
  container.querySelector('#btn-automacoes').onclick = () => abrirMenuAutomacoes('cliente', cli.id, { cliente: cli });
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
  const ESTADOS_CIVIS = [
    { v: '', l: '—' },
    { v: 'solteiro', l: 'Solteiro(a)' },
    { v: 'casado', l: 'Casado(a)' },
    { v: 'divorciado', l: 'Divorciado(a)' },
    { v: 'viuvo', l: 'Viúvo(a)' },
    { v: 'uniao_estavel', l: 'União estável' },
    { v: 'separado', l: 'Separado(a)' },
  ];
  body.innerHTML = `
    <div class="dados-grid">
      <div class="dados-section">
        <h3 class="dados-section-title">📇 Identificação</h3>
        <div class="dados-row-2">
          <div class="form-row"><label>Nome completo *</label><input id="f-nome" value="${escapeAttr(cli.nome)}" required></div>
          <div class="form-row"><label>Data de nascimento</label><input type="date" id="f-nasc" value="${cli.data_nascimento ?? ''}"></div>
        </div>
        <div class="dados-row-2">
          <div class="form-row"><label>CPF / CNPJ</label><input id="f-cpf" value="${escapeAttr(cli.cpf_cnpj ?? '')}" placeholder="000.000.000-00"></div>
          <div class="form-row"><label>RG</label><input id="f-rg" value="${escapeAttr(cli.rg ?? '')}" placeholder="00.000.000-0"></div>
        </div>
        <div class="dados-row-2">
          <div class="form-row"><label>Nacionalidade</label><input id="f-nac" value="${escapeAttr(cli.nacionalidade ?? 'Brasileira')}"></div>
          <div class="form-row"><label>Estado civil</label><select id="f-ec">
            ${ESTADOS_CIVIS.map(e => `<option value="${e.v}" ${e.v === (cli.estado_civil ?? '') ? 'selected' : ''}>${e.l}</option>`).join('')}
          </select></div>
        </div>
        <div class="form-row"><label>Profissão</label><input id="f-prof" value="${escapeAttr(cli.profissao ?? '')}" placeholder="Ex: Engenheiro, Comerciante, Advogado..."></div>
      </div>

      <div class="dados-section">
        <h3 class="dados-section-title">📞 Contato</h3>
        <div class="dados-row-2">
          <div class="form-row"><label>Telefone</label><input type="tel" id="f-tel" value="${escapeAttr(cli.telefone ?? '')}" placeholder="(11) 9 9999-9999"></div>
          <div class="form-row"><label>E-mail</label><input type="email" id="f-email" value="${escapeAttr(cli.email ?? '')}" placeholder="email@exemplo.com"></div>
        </div>
        <div class="form-row"><label>Endereço completo</label><input id="f-end" value="${escapeAttr(cli.endereco ?? '')}" placeholder="Rua, número, bairro, cidade — UF, CEP"></div>
      </div>

      <div class="dados-section">
        <h3 class="dados-section-title">📝 Observações</h3>
        <div class="form-row">
          <textarea id="f-obs" rows="5" placeholder="Notas internas sobre o cliente (não aparecem no portal externo)...">${escapeHtml(cli.observacoes ?? '')}</textarea>
        </div>
      </div>

      <div class="dados-actions">
        ${cli.telefone ? `<a class="btn-wa" href="${whatsappLink(cli.telefone, `Olá ${cli.nome}`)}" target="_blank">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          WhatsApp
        </a>` : ''}
        <button class="btn-primary" id="btn-salvar">💾 Salvar alterações</button>
      </div>
    </div>`;

  body.querySelector('#btn-salvar').onclick = async () => {
    const btn = body.querySelector('#btn-salvar');
    btn.disabled = true; btn.textContent = 'Salvando...';
    const payload = {
      nome: body.querySelector('#f-nome').value.trim(),
      data_nascimento: body.querySelector('#f-nasc').value || null,
      cpf_cnpj: body.querySelector('#f-cpf').value.trim() || null,
      rg: body.querySelector('#f-rg').value.trim() || null,
      nacionalidade: body.querySelector('#f-nac').value.trim() || null,
      estado_civil: body.querySelector('#f-ec').value || null,
      profissao: body.querySelector('#f-prof').value.trim() || null,
      telefone: body.querySelector('#f-tel').value.trim() || null,
      email: body.querySelector('#f-email').value.trim() || null,
      endereco: body.querySelector('#f-end').value.trim() || null,
      observacoes: body.querySelector('#f-obs').value.trim() || null,
    };
    if (!payload.nome) { toast('Nome é obrigatório', 'erro'); btn.disabled = false; btn.textContent = '💾 Salvar alterações'; return; }
    const { error } = await supabase.from('clientes').update(payload).eq('id', cli.id);
    if (error) { toast(error.message, 'erro'); btn.disabled = false; btn.textContent = '💾 Salvar alterações'; }
    else { toast('✓ Cliente atualizado', 'sucesso'); reload(); }
  };
}

const PROC_STATUS_META = {
  ativo: { label: 'Ativo', cor: '#00d97e', icon: '🟢' },
  arquivado: { label: 'Arquivado', cor: '#9ca3af', icon: '📦' },
  suspenso: { label: 'Suspenso', cor: '#ff8a00', icon: '⏸' },
};

async function tabProcessos(body, cli) {
  body.innerHTML = `
    <div class="tab-toolbar">
      <div class="proc-search" style="flex:1;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="filtro-proc" placeholder="Filtrar por número, vara, área..." aria-label="Filtrar processos">
      </div>
      <button class="btn-primary" id="btn-novo-proc">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        Novo processo
      </button>
    </div>
    <div id="lista-proc"></div>`;
  const lista = body.querySelector('#lista-proc');
  skeleton(lista, 'cards', 3);
  const carregar = async (filtro = '') => {
    const procs = await call(supabase.from('processos').select('*').eq('cliente_id', cli.id).order('created_at', { ascending: false }));
    if (!procs) return;
    const filtrados = filtro ? procs.filter(p => `${p.numero_processo} ${p.vara} ${p.area}`.toLowerCase().includes(filtro.toLowerCase())) : procs;
    if (filtrados.length === 0) {
      lista.innerHTML = `<div class="tab-empty">
        <div style="font-size:48px;opacity:0.4;">⚖️</div>
        <div style="margin-top:12px;color:var(--texto-suave);">${filtro ? 'Nenhum processo neste filtro' : 'Nenhum processo vinculado a este cliente'}</div>
      </div>`;
      return;
    }
    lista.innerHTML = `<div class="proc-cards">${filtrados.map((p, idx) => {
      const st = PROC_STATUS_META[p.status] ?? { label: p.status, cor: 'var(--texto-suave)', icon: '' };
      return `<a class="proc-mini-card" href="#processos/${p.id}" style="animation-delay:${idx * 40}ms;border-left-color:${st.cor};">
        <div class="proc-mini-top">
          <div class="proc-mini-num">${escapeHtml(p.numero_processo ?? 'Sem número')}</div>
          <span class="proc-status-badge" style="background:${st.cor}22;color:${st.cor};">${st.icon} ${st.label}</span>
        </div>
        <div class="proc-mini-meta">
          ${p.vara ? `<span>🏛 ${escapeHtml(p.vara)}</span>` : ''}
          ${p.area ? `<span class="proc-area-chip">${escapeHtml(p.area)}</span>` : ''}
          ${p.comarca ? `<span>📍 ${escapeHtml(p.comarca)}</span>` : ''}
        </div>
        ${p.objeto ? `<div class="proc-mini-obj">${escapeHtml(p.objeto.slice(0, 140))}${p.objeto.length > 140 ? '...' : ''}</div>` : ''}
      </a>`;
    }).join('')}</div>`;
  };
  await carregar();
  let timer;
  body.querySelector('#filtro-proc').oninput = (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => carregar(e.target.value.trim()), 200);
  };
  body.querySelector('#btn-novo-proc').onclick = () => openProcessoModal(null, cli.id, carregar);
}

async function tabPrazos(body, cli) {
  body.innerHTML = '';
  skeleton(body, 'list', 5);
  const prazos = await call(supabase.from('prazos_audiencias').select('*, processos!inner(id, numero_processo, cliente_id)').eq('processos.cliente_id', cli.id).order('data_hora'));
  if (!prazos) return;

  const agora = new Date();
  const fatais = prazos.filter(p => !p.concluido && p.fatal).length;
  const proximos48 = prazos.filter(p => !p.concluido && new Date(p.data_hora) - agora < 48 * 3600 * 1000 && new Date(p.data_hora) > agora).length;
  const concluidos = prazos.filter(p => p.concluido).length;
  const pendentes = prazos.filter(p => !p.concluido).length;

  if (prazos.length === 0) {
    body.innerHTML = `<div class="tab-empty">
      <div style="font-size:48px;opacity:0.4;">⏰</div>
      <div style="margin-top:12px;color:var(--texto-suave);">Nenhum prazo ou audiência cadastrado</div>
    </div>`;
    return;
  }

  body.innerHTML = `
    <div class="prazos-stats">
      <div class="prazos-stat ${fatais > 0 ? 'danger' : ''}"><strong>${fatais}</strong> fatais</div>
      <div class="prazos-stat ${proximos48 > 0 ? 'warn' : ''}"><strong>${proximos48}</strong> em 48h</div>
      <div class="prazos-stat"><strong>${pendentes}</strong> pendentes</div>
      <div class="prazos-stat success"><strong>${concluidos}</strong> concluídos</div>
    </div>
    <div class="prazos-timeline">
      ${prazos.map((p, idx) => {
        const dt = new Date(p.data_hora);
        const diffH = (dt - agora) / 3600000;
        let badge = '';
        let bColor = 'var(--borda)';
        if (p.concluido) { badge = '<span class="prazo-pill ok">✓ Concluído</span>'; bColor = 'var(--ok)'; }
        else if (diffH < 0) { badge = '<span class="prazo-pill danger">🔴 Vencido</span>'; bColor = 'var(--urgent)'; }
        else if (p.fatal) { badge = '<span class="prazo-pill danger">⚠ FATAL</span>'; bColor = 'var(--urgent)'; }
        else if (diffH < 48) { badge = '<span class="prazo-pill warn">⏰ Urgente</span>'; bColor = 'var(--warn)'; }
        else { badge = '<span class="prazo-pill">⏳ Pendente</span>'; }
        const tipoIcon = p.tipo === 'audiencia' ? '⚖️' : p.tipo === 'prazo' ? '📅' : '📌';
        return `<div class="prazo-item" style="animation-delay:${idx * 30}ms;border-left-color:${bColor};">
          <div class="prazo-data">
            <div class="prazo-dia">${dt.getDate().toString().padStart(2, '0')}</div>
            <div class="prazo-mes">${dt.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</div>
            <div class="prazo-hora">${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
          </div>
          <div class="prazo-body">
            <div class="prazo-head">
              <span style="font-size:16px;">${tipoIcon}</span>
              <strong>${escapeHtml(p.descricao || p.tipo)}</strong>
              ${badge}
            </div>
            ${p.processos?.numero_processo ? `<a href="#processos/${p.processos.id}" class="prazo-link">📋 Processo ${escapeHtml(p.processos.numero_processo)}</a>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

async function tabFinanceiro(body, cli) {
  body.innerHTML = `
    <div class="tab-toolbar">
      <h3 style="margin:0;font-size:var(--text-base);color:var(--texto-suave);text-transform:uppercase;letter-spacing:0.5px;">Financeiro do cliente</h3>
      <button class="btn-primary" id="btn-novo-fin">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        Novo lançamento
      </button>
    </div>
    <div id="lista-fin"></div>`;
  const lista = body.querySelector('#lista-fin');
  skeleton(lista, 'cards', 3);
  const carregar = async () => {
    const fin = await call(supabase.from('financeiro').select('*').eq('cliente_id', cli.id).order('vencimento', { ascending: false, nullsFirst: false }));
    if (!fin) return;
    const hoje = new Date().toISOString().slice(0, 10);
    const totalRec = fin.filter(f => f.pago).reduce((s, f) => s + Number(f.valor || 0), 0);
    const totalPend = fin.filter(f => !f.pago).reduce((s, f) => s + Number(f.valor || 0), 0);
    const totalVenc = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje).reduce((s, f) => s + Number(f.valor || 0), 0);

    lista.innerHTML = `
      <div class="cli-fin-stats">
        <div class="cli-fin-stat success">
          <div class="cli-fin-stat-label">💰 Recebido</div>
          <div class="cli-fin-stat-value">${money(totalRec)}</div>
        </div>
        <div class="cli-fin-stat warn">
          <div class="cli-fin-stat-label">⏳ A receber</div>
          <div class="cli-fin-stat-value">${money(totalPend)}</div>
        </div>
        ${totalVenc > 0 ? `<div class="cli-fin-stat danger">
          <div class="cli-fin-stat-label">🔴 Atrasado</div>
          <div class="cli-fin-stat-value">${money(totalVenc)}</div>
        </div>` : ''}
      </div>
      ${fin.length === 0
        ? `<div class="tab-empty"><div style="font-size:48px;opacity:0.4;">💰</div><div style="margin-top:12px;color:var(--texto-suave);">Nenhum lançamento financeiro</div></div>`
        : `<div class="card" style="padding:0;overflow:hidden;">
          <table>
            <thead><tr><th>Status</th><th>Descrição</th><th style="text-align:right;">Valor</th><th>Vencimento</th><th style="text-align:right;width:120px;">Ações</th></tr></thead>
            <tbody>${fin.map(f => {
              const atrasado = !f.pago && f.vencimento && f.vencimento < hoje;
              return `<tr ${atrasado ? 'class="row-atrasado"' : ''}>
                <td>${
                  f.pago
                    ? '<span class="fin-badge pago">✓ Pago</span>'
                    : atrasado
                      ? '<span class="fin-badge atrasado">🔴 Atraso</span>'
                      : '<span class="fin-badge pendente">⏳ Pendente</span>'
                }</td>
                <td>${escapeHtml(f.descricao ?? '—')}</td>
                <td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:600;">${money(f.valor)}</td>
                <td style="font-variant-numeric:tabular-nums;">${f.vencimento ? fmtData(f.vencimento) : '—'}</td>
                <td style="text-align:right;">
                  <button class="btn-icon" data-toggle="${f.id}" data-pago="${f.pago}" aria-label="${f.pago ? 'Desfazer pagamento' : 'Marcar como pago'}" title="${f.pago ? 'Desfazer pagamento' : 'Marcar como pago'}">${f.pago ? '↺' : '✓'}</button>
                </td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        </div>`}`;
    lista.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
      const pago = b.dataset.pago !== 'true';
      const payload = pago ? { pago: true, data_pagamento: hoje } : { pago: false, data_pagamento: null };
      const { error } = await supabase.from('financeiro').update(payload).eq('id', b.dataset.toggle);
      if (error) toast(error.message, 'erro');
      else { toast(pago ? '💰 Marcado como pago' : 'Pagamento desfeito', 'sucesso'); carregar(); }
    });
  };
  await carregar();
  body.querySelector('#btn-novo-fin').onclick = () => openFinModal(cli.id, carregar);
}

async function tabDocumentos(body, cli) {
  body.innerHTML = `
    <div class="docs-uploader">
      <div id="dropzone" class="dropzone-card">
        <div class="dropzone-icon">📎</div>
        <div class="dropzone-text">
          <strong>Arraste arquivos aqui</strong>
          <span>ou <button class="btn-link" id="btn-pick">selecione do computador</button></span>
        </div>
        <input type="file" id="file-input" multiple hidden>
      </div>
      <button class="btn-secondary" id="btn-link">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Link externo
      </button>
    </div>
    <div id="lista-doc"></div>`;
  const lista = body.querySelector('#lista-doc');
  skeleton(lista, 'list', 4);
  const carregar = async () => {
    const docs = await call(supabase.from('documentos').select('*').eq('cliente_id', cli.id).is('processo_id', null).order('created_at', { ascending: false }));
    if (!docs) return;
    if (docs.length === 0) {
      lista.innerHTML = `<div class="tab-empty">
        <div style="font-size:48px;opacity:0.4;">📂</div>
        <div style="margin-top:12px;color:var(--texto-suave);">Nenhum documento geral. Arraste arquivos acima ou adicione um link.</div>
      </div>`;
      return;
    }
    const iconExt = (nome) => {
      const ext = (nome || '').split('.').pop()?.toLowerCase() || '';
      if (['pdf'].includes(ext)) return { icon: '📕', cor: '#ef4444' };
      if (['doc', 'docx'].includes(ext)) return { icon: '📘', cor: '#2563eb' };
      if (['xls', 'xlsx'].includes(ext)) return { icon: '📗', cor: '#16a34a' };
      if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return { icon: '🖼', cor: '#a855f7' };
      if (['mp4', 'mov', 'avi'].includes(ext)) return { icon: '🎬', cor: '#f97316' };
      if (['mp3', 'wav', 'ogg'].includes(ext)) return { icon: '🎵', cor: '#06b6d4' };
      if (['zip', 'rar', '7z'].includes(ext)) return { icon: '🗜', cor: '#eab308' };
      return { icon: '📄', cor: 'var(--gold-500)' };
    };
    lista.innerHTML = `<div class="docs-grid">${docs.map((d, idx) => {
      const ic = iconExt(d.nome);
      return `<div class="doc-card" style="animation-delay:${idx * 30}ms;">
        <div class="doc-card-icon" style="color:${ic.cor};background:${ic.cor}1a;">${ic.icon}</div>
        <div class="doc-card-body">
          <a href="${linkDocumento(d) ?? '#'}" target="_blank" rel="noopener" class="doc-card-nome">${escapeHtml(d.nome)}</a>
          <div class="doc-card-meta">
            <span class="doc-card-source">${d.storage_key ? '📦 Storage' : '🔗 Link externo'}</span>
            ${d.storage_key && d.tamanho_bytes ? `<span>${formatTamanho(d.tamanho_bytes)}</span>` : ''}
            ${d.tipo ? `<span class="doc-tipo-chip">${escapeHtml(d.tipo)}</span>` : ''}
          </div>
        </div>
        <div class="doc-card-actions">
          <label class="doc-vis-toggle" title="${d.visivel_cliente ? 'Visível para o cliente' : 'Oculto para o cliente'}">
            <input type="checkbox" data-vis="${d.id}" ${d.visivel_cliente ? 'checked' : ''}>
            <span class="doc-vis-label">👁 ${d.visivel_cliente ? 'Visível' : 'Privado'}</span>
          </label>
          <button class="btn-icon" data-del="${d.id}" aria-label="Excluir documento" title="Excluir">🗑</button>
        </div>
      </div>`;
    }).join('')}</div>`;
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
  const waMsg = `Olá ${cli.nome}, segue o link para acompanhar seu processo: ${link}`;
  body.innerHTML = `
    <div class="acesso-grid">
      <div class="acesso-card acesso-hero">
        <div class="acesso-icon">🔐</div>
        <div>
          <h3 style="margin:0 0 4px;font-size:var(--text-lg);">Portal externo do cliente</h3>
          <p style="color:var(--texto-suave);font-size:var(--text-sm);margin:0;">
            Link único e privado. Apenas processos, prazos e documentos marcados como
            <strong style="color:var(--gold-500);">visível para cliente</strong> aparecem aqui.
          </p>
        </div>
      </div>

      <div class="acesso-card">
        <label style="text-transform:uppercase;letter-spacing:0.5px;font-size:var(--text-xs);color:var(--gold-500);">🔗 Link de acesso</label>
        <div class="acesso-link-wrap">
          <input value="${link}" readonly id="f-link" aria-label="Link de acesso do cliente">
          <button class="btn-primary" id="btn-copiar" aria-label="Copiar link">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            Copiar
          </button>
        </div>

        <div class="acesso-share-actions">
          ${cli.telefone ? `<a class="btn-wa" href="${whatsappLink(cli.telefone, waMsg)}" target="_blank">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
            Enviar por WhatsApp
          </a>` : ''}
          ${cli.email ? `<a class="btn-secondary" href="mailto:${cli.email}?subject=${encodeURIComponent('Acesso ao seu portal jurídico')}&body=${encodeURIComponent(waMsg)}" aria-label="Enviar por e-mail">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            E-mail
          </a>` : ''}
          <a class="btn-secondary" href="${link}" target="_blank" aria-label="Abrir portal em nova aba">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            Abrir portal
          </a>
        </div>
      </div>

      <div class="acesso-card acesso-danger">
        <div style="display:flex;align-items:flex-start;gap:12px;">
          <span style="font-size:24px;">⚠️</span>
          <div style="flex:1;">
            <strong style="display:block;margin-bottom:4px;">Regenerar token</strong>
            <p style="color:var(--texto-suave);font-size:var(--text-sm);margin:0 0 12px;">
              Gera um novo link e <strong>invalida o anterior imediatamente</strong>.
              Use se o link foi vazado ou compartilhado por engano.
            </p>
            <button class="btn-danger" id="btn-regen">🔄 Regenerar token</button>
          </div>
        </div>
      </div>
    </div>`;
  body.querySelector('#btn-copiar').onclick = async () => {
    await copiarTexto(link, '✓ Link copiado');
  };
  body.querySelector('#f-link').onclick = (e) => e.target.select();
  body.querySelector('#btn-regen').onclick = async () => {
    if (!await confirmar('Regenerar invalida o link atual. Continuar?')) return;
    const novo = uuidv4();
    const { error } = await supabase.from('clientes').update({ token_consulta: novo }).eq('id', cli.id);
    if (error) toast(error.message, 'erro'); else { toast('🔐 Token regenerado', 'sucesso'); reload(); }
  };
}

async function openClienteModal(_, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome completo *</label><input id="c-nome" required autofocus placeholder="Nome do cliente"></div>
    <div class="dados-row-2">
      <div class="form-row"><label>CPF / CNPJ</label><input id="c-cpf" placeholder="000.000.000-00"></div>
      <div class="form-row"><label>Profissão</label><input id="c-prof" placeholder="Ex: Engenheiro"></div>
    </div>
    <div class="dados-row-2">
      <div class="form-row"><label>Estado civil</label><select id="c-ec">
        <option value="">—</option>
        <option value="solteiro">Solteiro(a)</option>
        <option value="casado">Casado(a)</option>
        <option value="divorciado">Divorciado(a)</option>
        <option value="viuvo">Viúvo(a)</option>
        <option value="uniao_estavel">União estável</option>
        <option value="separado">Separado(a)</option>
      </select></div>
      <div class="form-row"><label>Data de nascimento</label><input type="date" id="c-nasc"></div>
    </div>
    <div class="dados-row-2">
      <div class="form-row"><label>Telefone</label><input type="tel" id="c-tel" placeholder="(11) 9 9999-9999"></div>
      <div class="form-row"><label>E-mail</label><input type="email" id="c-email" placeholder="email@exemplo.com"></div>
    </div>
    <p style="font-size:var(--text-xs);color:var(--texto-suave);margin-top:8px;">
      💡 Endereço, RG e mais dados podem ser preenchidos depois na aba <strong>Dados</strong>.
    </p>`;
  await modal({
    titulo: '+ Novo cliente', conteudo: form, textoConfirm: 'Criar cliente',
    onConfirm: async (b) => {
      const nome = b.querySelector('#c-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const { error } = await supabase.from('clientes').insert({
        nome,
        cpf_cnpj: b.querySelector('#c-cpf').value.trim() || null,
        profissao: b.querySelector('#c-prof').value.trim() || null,
        estado_civil: b.querySelector('#c-ec').value || null,
        data_nascimento: b.querySelector('#c-nasc').value || null,
        telefone: b.querySelector('#c-tel').value.trim() || null,
        email: b.querySelector('#c-email').value.trim() || null,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('✓ Cliente criado', 'sucesso'); reload(); return true;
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
