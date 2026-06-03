import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { telefone as fmtTel } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = `
    <header style="margin-bottom:16px;"><h1>Configurações</h1></header>
    <div class="tabs">
      <button class="tab active" data-tab="escritorio">Escritório</button>
      <button class="tab" data-tab="whatsapp">WhatsApp</button>
      <button class="tab" data-tab="equipe">Equipe</button>
      <button class="tab" data-tab="automacoes">⚡ Automações (n8n)</button>
    </div>
    <div id="tab-body"></div>`;
  const body = container.querySelector('#tab-body');
  const tabs = {
    escritorio: () => tabEscritorio(body),
    whatsapp: () => tabWhatsapp(body),
    equipe: () => tabEquipe(body),
    automacoes: () => tabAutomacoes(body),
  };
  container.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    container.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    tabs[t.dataset.tab]();
  });
  tabs.escritorio();
}

async function tabEscritorio(body) {
  body.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const esc = await call(supabase.from('escritorio').select('*').eq('id', 1).single());
  if (!esc) return;
  body.innerHTML = `
    <div class="card">
      <h3 style="margin-bottom:16px;color:var(--gold-500);">Dados do escritório</h3>
      <div class="form-row"><label>Nome do escritório</label><input id="e-nome" value="${escapeAttr(esc.nome ?? '')}"></div>
      <div class="form-row"><label>CNPJ</label><input id="e-cnpj" value="${escapeAttr(esc.cnpj ?? '')}"></div>
      <div class="form-row"><label>Endereço</label><textarea id="e-end" rows="2">${escapeHtml(esc.endereco ?? '')}</textarea></div>
      <div class="form-row"><label>E-mail de contato</label><input id="e-email" type="email" value="${escapeAttr(esc.email ?? '')}"></div>
      <div class="form-row"><label>URL do logotipo</label><input id="e-logo" placeholder="https://..." value="${escapeAttr(esc.logo_url ?? '')}"></div>
      ${esc.logo_url ? `<img src="${esc.logo_url}" alt="logo" style="max-height:80px;margin-bottom:12px;">` : ''}
      <div style="display:flex;justify-content:flex-end;">
        <button class="btn-primary" id="btn-salvar">Salvar</button>
      </div>
    </div>`;
  body.querySelector('#btn-salvar').onclick = async () => {
    const payload = {
      nome: body.querySelector('#e-nome').value.trim() || null,
      cnpj: body.querySelector('#e-cnpj').value.trim() || null,
      endereco: body.querySelector('#e-end').value.trim() || null,
      email: body.querySelector('#e-email').value.trim() || null,
      logo_url: body.querySelector('#e-logo').value.trim() || null,
    };
    const { error } = await supabase.from('escritorio').update(payload).eq('id', 1);
    if (error) toast(error.message, 'erro'); else { toast('Dados salvos', 'sucesso'); tabEscritorio(body); }
  };
}

async function tabWhatsapp(body) {
  body.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const esc = await call(supabase.from('escritorio').select('*').eq('id', 1).single());
  if (!esc) return;
  const dias = esc.dias_semana ?? [1,2,3,4,5];
  const ehDiaAtivo = (d) => dias.includes(d);
  body.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h3 style="margin-bottom:16px;color:var(--gold-500);">Integração WhatsApp</h3>
      <div class="form-row"><label>Número oficial (com DDD, sem +55)</label><input id="w-num" placeholder="11999998888" value="${escapeAttr(esc.whatsapp_oficial ?? '')}"></div>
      ${esc.whatsapp_oficial ? `
        <p style="font-size:13px;color:var(--texto-suave);margin-bottom:12px;">
          Link de teste: <a href="https://wa.me/55${esc.whatsapp_oficial.replace(/\\D/g,'')}" target="_blank">wa.me/55${esc.whatsapp_oficial.replace(/\\D/g,'')}</a>
        </p>` : ''}
    </div>

    <div class="card">
      <h3 style="margin-bottom:16px;color:var(--gold-500);">🕐 Horário comercial &amp; resposta automática</h3>
      <p style="color:var(--texto-suave);margin-bottom:16px;font-size:13px;">
        Quando um lead manda mensagem fora deste horário, o sistema responde automaticamente.
      </p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="form-row"><label>Início</label><input id="h-ini" type="time" value="${(esc.horario_inicio ?? '09:00:00').slice(0,5)}"></div>
        <div class="form-row"><label>Fim</label><input id="h-fim" type="time" value="${(esc.horario_fim ?? '18:00:00').slice(0,5)}"></div>
      </div>
      <div class="form-row">
        <label>Dias da semana</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((nome, i) => `
            <label class="dia-toggle" style="border-color:var(--gold-500);${ehDiaAtivo(i) ? 'background:rgba(201,169,97,0.2);color:var(--gold-500);' : ''}">
              <input type="checkbox" data-dia="${i}" ${ehDiaAtivo(i) ? 'checked' : ''} style="display:none;">
              ${nome}
            </label>`).join('')}
        </div>
      </div>
      <div class="form-row"><label><input type="checkbox" id="h-ativa" ${esc.auto_resposta_ativa ? 'checked' : ''}> Resposta automática ativa</label></div>
      <div class="form-row"><label>Mensagem fora do horário</label>
        <textarea id="h-msg" rows="4">${escapeHtml(esc.auto_resposta_msg ?? '')}</textarea>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button class="btn-primary" id="btn-salvar">Salvar tudo</button>
      </div>
    </div>`;
  // Toggle de dias
  body.querySelectorAll('.dia-toggle').forEach(lb => {
    lb.onclick = (e) => {
      e.preventDefault();
      const ck = lb.querySelector('input');
      ck.checked = !ck.checked;
      if (ck.checked) { lb.style.background = 'rgba(201,169,97,0.2)'; lb.style.color = 'var(--gold-500)'; }
      else { lb.style.background = ''; lb.style.color = ''; }
    };
  });
  body.querySelector('#btn-salvar').onclick = async () => {
    const num = body.querySelector('#w-num').value.replace(/\D/g, '');
    const diasSel = [...body.querySelectorAll('input[data-dia]:checked')].map(i => parseInt(i.dataset.dia));
    const payload = {
      whatsapp_oficial: num || null,
      horario_inicio: body.querySelector('#h-ini').value || '09:00',
      horario_fim: body.querySelector('#h-fim').value || '18:00',
      dias_semana: diasSel.length ? diasSel : [1,2,3,4,5],
      auto_resposta_ativa: body.querySelector('#h-ativa').checked,
      auto_resposta_msg: body.querySelector('#h-msg').value.trim() || null,
    };
    const { error } = await supabase.from('escritorio').update(payload).eq('id', 1);
    if (error) toast(error.message, 'erro'); else { toast('Configurações salvas', 'sucesso'); tabWhatsapp(body); }
  };
}

async function tabEquipe(body) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo">+ Novo membro</button>
    </div>
    <div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const membros = await call(supabase.from('membros').select('*').order('nome'));
    if (!membros) return;
    lista.innerHTML = membros.length === 0
      ? '<p style="color:var(--texto-suave)">Nenhum membro cadastrado.</p>'
      : `<table><thead><tr><th></th><th>Nome</th><th>Cargo</th><th>OAB</th><th>E-mail</th><th>Acesso</th><th>Status</th><th></th></tr></thead>
         <tbody>${membros.map(m => `<tr>
           <td><span class="tarefa-avatar" style="background:${m.cor ?? '#c9a961'}">${m.nome.split(' ').slice(0,2).map(x => x[0]).join('').toUpperCase()}</span></td>
           <td>${escapeHtml(m.nome)}</td>
           <td>${escapeHtml(m.cargo ?? '')}</td>
           <td>${escapeHtml(m.oab ?? '')}</td>
           <td>${escapeHtml(m.email ?? '')}</td>
           <td>${escapeHtml(m.nivel_acesso ?? '')}</td>
           <td>${m.ativo ? '<span class="badge badge-ativo">Ativo</span>' : '<span class="badge badge-arquivado">Inativo</span>'}</td>
           <td style="display:flex;gap:4px;">
             <button class="btn-icon" data-edit="${m.id}">✏️</button>
             <button class="btn-icon" data-del="${m.id}">🗑</button>
           </td>
         </tr>`).join('')}</tbody></table>`;
    lista.querySelectorAll('[data-edit]').forEach(b => b.onclick = (e) => {
      e.stopPropagation();
      const m = membros.find(x => x.id === b.dataset.edit);
      openMembroModal(m, carregar);
    });
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      if (!await confirmar('Excluir membro? Tarefas atribuídas a ele ficam sem responsável.')) return;
      await supabase.from('membros').delete().eq('id', b.dataset.del);
      carregar();
    });
  };
  await carregar();
  body.querySelector('#btn-novo').onclick = () => openMembroModal(null, carregar);
}

async function openMembroModal(membro, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="m-nome" value="${escapeAttr(membro?.nome ?? '')}" required></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-row"><label>Cargo</label><input id="m-cargo" value="${escapeAttr(membro?.cargo ?? '')}" placeholder="Advogado, Estagiário..."></div>
      <div class="form-row"><label>OAB</label><input id="m-oab" value="${escapeAttr(membro?.oab ?? '')}"></div>
    </div>
    <div class="form-row"><label>E-mail</label><input id="m-email" type="email" value="${escapeAttr(membro?.email ?? '')}"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-row"><label>Nível de acesso</label><select id="m-nivel">
        <option value="admin" ${membro?.nivel_acesso === 'admin' ? 'selected' : ''}>Admin</option>
        <option value="advogado" ${(membro?.nivel_acesso ?? 'advogado') === 'advogado' ? 'selected' : ''}>Advogado</option>
        <option value="membro" ${membro?.nivel_acesso === 'membro' ? 'selected' : ''}>Membro</option>
        <option value="estagiario" ${membro?.nivel_acesso === 'estagiario' ? 'selected' : ''}>Estagiário</option>
      </select></div>
      <div class="form-row"><label>Cor (avatar)</label><input id="m-cor" type="color" value="${membro?.cor ?? '#c9a961'}"></div>
    </div>
    <div class="form-row"><label><input type="checkbox" id="m-ativo" ${(membro?.ativo ?? true) ? 'checked' : ''}> Ativo</label></div>`;
  await modal({
    titulo: membro ? 'Editar membro' : 'Novo membro',
    conteudo: form,
    textoConfirm: membro ? 'Salvar' : 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#m-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const payload = {
        nome,
        cargo: b.querySelector('#m-cargo').value.trim() || null,
        oab: b.querySelector('#m-oab').value.trim() || null,
        email: b.querySelector('#m-email').value.trim() || null,
        nivel_acesso: b.querySelector('#m-nivel').value,
        cor: b.querySelector('#m-cor').value,
        ativo: b.querySelector('#m-ativo').checked,
      };
      const q = membro
        ? supabase.from('membros').update(payload).eq('id', membro.id)
        : supabase.from('membros').insert(payload);
      const { error } = await q;
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Membro salvo', 'sucesso'); reload(); return true;
    },
  });
}

async function tabAutomacoes(body) {
  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <p style="color:var(--texto-suave);font-size:13px;max-width:60ch;">
        Cadastre webhooks do <strong>n8n</strong> (ou Zapier/Make/etc). Eles aparecerão como botão ⚡ no perfil do cliente, processo ou lead, dependendo do contexto.
      </p>
      <button class="btn-primary" id="btn-nova-aut">+ Nova automação</button>
    </div>
    <div id="lista-aut"></div>
    <div style="margin-top:24px;">
      <h3 style="margin-bottom:8px;font-size:14px;">Últimas execuções</h3>
      <div id="log-aut"></div>
    </div>`;
  const lista = body.querySelector('#lista-aut');
  const log = body.querySelector('#log-aut');
  const carregar = async () => {
    const auts = await call(supabase.from('automacoes').select('*').order('contexto').order('nome'));
    if (auts) {
      lista.innerHTML = auts.length === 0
        ? '<p style="color:var(--texto-suave)">Nenhuma automação. Crie uma pra disparar workflows do n8n.</p>'
        : `<table><thead><tr><th></th><th>Nome</th><th>Contexto</th><th>URL</th><th>Ativo</th><th></th></tr></thead>
           <tbody>${auts.map(a => `<tr>
             <td>${escapeHtml(a.icone ?? '⚡')}</td>
             <td><strong>${escapeHtml(a.nome)}</strong>${a.descricao ? `<div style="font-size:11px;color:var(--texto-suave);">${escapeHtml(a.descricao)}</div>` : ''}</td>
             <td><span class="badge" style="background:rgba(201,169,97,0.15);color:var(--gold-500);">${escapeHtml(a.contexto)}</span></td>
             <td style="font-family:monospace;font-size:11px;color:var(--texto-suave);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(a.webhook_url)}</td>
             <td><input type="checkbox" data-toggle="${a.id}" ${a.ativo ? 'checked' : ''}></td>
             <td style="display:flex;gap:4px;">
               <button class="btn-icon" data-test="${a.id}" title="Testar">🧪</button>
               <button class="btn-icon" data-edit="${a.id}" title="Editar">✏️</button>
               <button class="btn-icon" data-del="${a.id}" title="Excluir">🗑</button>
             </td>
           </tr>`).join('')}</tbody></table>`;
      lista.querySelectorAll('[data-toggle]').forEach(i => i.onchange = async () => {
        await supabase.from('automacoes').update({ ativo: i.checked }).eq('id', i.dataset.toggle);
      });
      lista.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => abrirAutModal(auts.find(x => x.id === b.dataset.edit), carregar));
      lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (!await confirmar('Excluir esta automação?')) return;
        await supabase.from('automacoes').delete().eq('id', b.dataset.del);
        carregar();
      });
      lista.querySelectorAll('[data-test]').forEach(b => b.onclick = async () => {
        const a = auts.find(x => x.id === b.dataset.test);
        const { dispararWebhook } = await import('../lib/automacao.js');
        const r = await dispararWebhook(a, a.contexto, null, { teste: true, mensagem: 'Disparo de teste do CRM' });
        if (r.ok) toast(`✅ Teste OK (${r.ms}ms) — HTTP ${r.status}`, 'sucesso');
        else toast(`❌ ${r.erro}`, 'erro');
        carregarLog();
      });
    }
    carregarLog();
  };
  const carregarLog = async () => {
    const { data } = await supabase.from('automacoes_log').select('*, automacoes(nome)').order('created_at', { ascending: false }).limit(10);
    log.innerHTML = (data ?? []).length === 0 ? '<p style="color:var(--texto-suave);font-size:13px;">Nenhuma execução ainda.</p>'
      : `<table><thead><tr><th>Quando</th><th>Automação</th><th>Status</th><th>Resposta</th><th>Duração</th></tr></thead>
         <tbody>${data.map(r => `<tr>
           <td style="font-size:12px;">${new Date(r.created_at).toLocaleString('pt-BR')}</td>
           <td>${escapeHtml(r.automacoes?.nome ?? '(removida)')}</td>
           <td>${r.status === 'ok' ? '<span class="badge badge-pago">OK</span>' : '<span class="badge badge-pendente">ERRO</span>'}</td>
           <td style="font-size:11px;color:var(--texto-suave);">${r.resposta_status ?? r.erro ?? ''}</td>
           <td style="font-size:12px;">${r.duracao_ms ?? '-'} ms</td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  body.querySelector('#btn-nova-aut').onclick = () => abrirAutModal(null, carregar);
}

async function abrirAutModal(aut, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="a-nome" value="${escapeAttr(aut?.nome ?? '')}" placeholder="Ex: Enviar boas-vindas" required></div>
    <div class="form-row"><label>Descrição</label><input id="a-desc" value="${escapeAttr(aut?.descricao ?? '')}"></div>
    <div class="form-row"><label>Webhook URL* (n8n / Zapier / etc)</label><input id="a-url" type="url" value="${escapeAttr(aut?.webhook_url ?? '')}" placeholder="https://pedrogomes22.app.n8n.cloud/webhook/abc-123" required></div>
    <div style="display:grid;grid-template-columns:1fr 1fr 100px 100px;gap:8px;">
      <div class="form-row"><label>Contexto*</label><select id="a-ctx">
        <option value="cliente" ${aut?.contexto === 'cliente' ? 'selected' : ''}>Cliente</option>
        <option value="processo" ${aut?.contexto === 'processo' ? 'selected' : ''}>Processo</option>
        <option value="lead" ${aut?.contexto === 'lead' ? 'selected' : ''}>Lead (CRM)</option>
        <option value="tarefa" ${aut?.contexto === 'tarefa' ? 'selected' : ''}>Tarefa</option>
        <option value="global" ${(aut?.contexto ?? 'global') === 'global' ? 'selected' : ''}>Global (aparece em todos)</option>
      </select></div>
      <div class="form-row"><label>Método</label><select id="a-met">
        <option value="POST" ${(aut?.metodo ?? 'POST') === 'POST' ? 'selected' : ''}>POST</option>
        <option value="GET" ${aut?.metodo === 'GET' ? 'selected' : ''}>GET</option>
        <option value="PUT" ${aut?.metodo === 'PUT' ? 'selected' : ''}>PUT</option>
      </select></div>
      <div class="form-row"><label>Ícone</label><input id="a-icone" value="${escapeAttr(aut?.icone ?? '⚡')}" maxlength="2"></div>
      <div class="form-row"><label>Cor</label><input id="a-cor" type="color" value="${aut?.cor ?? '#c9a961'}"></div>
    </div>
    <div class="form-row"><label>Headers extras (JSON, opcional)</label><textarea id="a-hd" rows="2" placeholder='{"Authorization": "Bearer xxx"}'>${escapeHtml(aut?.headers_extra ? JSON.stringify(aut.headers_extra) : '')}</textarea></div>
    <p style="font-size:11px;color:var(--texto-suave);">
      <strong>Pegue a URL no n8n:</strong> abra seu workflow → adicione um nó <code>Webhook</code> como trigger → copie a "Test/Production URL".<br>
      O CRM envia POST JSON com os dados do contexto (ex: cliente completo com id, nome, cpf, telefone, etc.).
    </p>`;
  await modal({
    titulo: aut ? 'Editar automação' : 'Nova automação',
    conteudo: form,
    textoConfirm: aut ? 'Salvar' : 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#a-nome').value.trim();
      const url = b.querySelector('#a-url').value.trim();
      if (!nome || !url) { toast('Nome e URL obrigatórios', 'erro'); return false; }
      let headers = {};
      const hdRaw = b.querySelector('#a-hd').value.trim();
      if (hdRaw) {
        try { headers = JSON.parse(hdRaw); }
        catch { toast('Headers extras: JSON inválido', 'erro'); return false; }
      }
      const payload = {
        nome,
        descricao: b.querySelector('#a-desc').value.trim() || null,
        webhook_url: url,
        contexto: b.querySelector('#a-ctx').value,
        metodo: b.querySelector('#a-met').value,
        icone: b.querySelector('#a-icone').value.trim() || '⚡',
        cor: b.querySelector('#a-cor').value,
        headers_extra: headers,
      };
      const q = aut
        ? supabase.from('automacoes').update(payload).eq('id', aut.id)
        : supabase.from('automacoes').insert(payload);
      const { error } = await q;
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Automação salva', 'sucesso'); reload(); return true;
    },
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
