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
    </div>
    <div id="tab-body"></div>`;
  const body = container.querySelector('#tab-body');
  const tabs = {
    escritorio: () => tabEscritorio(body),
    whatsapp: () => tabWhatsapp(body),
    equipe: () => tabEquipe(body),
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
  body.innerHTML = `
    <div class="card">
      <h3 style="margin-bottom:16px;color:var(--gold-500);">Integração WhatsApp</h3>
      <p style="color:var(--texto-suave);margin-bottom:16px;font-size:13px;">
        Este número será usado em links públicos (QR code do cliente, rodapé de mensagens).
        Não envia mensagens automaticamente — apenas referência para o cliente entrar em contato.
      </p>
      <div class="form-row"><label>Número oficial (com DDD, sem +55)</label><input id="w-num" placeholder="11999998888" value="${escapeAttr(esc.whatsapp_oficial ?? '')}"></div>
      ${esc.whatsapp_oficial ? `
        <p style="font-size:13px;color:var(--texto-suave);margin-bottom:12px;">
          Link de teste: <a href="https://wa.me/55${esc.whatsapp_oficial.replace(/\\D/g,'')}" target="_blank">wa.me/55${esc.whatsapp_oficial.replace(/\\D/g,'')}</a>
        </p>` : ''}
      <div style="display:flex;justify-content:flex-end;">
        <button class="btn-primary" id="btn-salvar">Salvar</button>
      </div>
    </div>`;
  body.querySelector('#btn-salvar').onclick = async () => {
    const num = body.querySelector('#w-num').value.replace(/\D/g, '');
    const { error } = await supabase.from('escritorio').update({ whatsapp_oficial: num || null }).eq('id', 1);
    if (error) toast(error.message, 'erro'); else { toast('Número salvo', 'sucesso'); tabWhatsapp(body); }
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

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
