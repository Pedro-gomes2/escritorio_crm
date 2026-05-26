// modules/modelos.js
// CRUD de modelos de petição/contrato/procuração com placeholders {{xxx}}.

import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { PLACEHOLDERS, detectarPlaceholders } from '../lib/peticao.js';

export async function render(container, params = {}) {
  if (params.id) return renderEditor(container, params.id);
  return renderLista(container);
}

async function renderLista(container) {
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>Modelos de peças</h1>
      <button class="btn-primary" id="btn-novo">+ Novo modelo</button>
    </header>
    <p style="color:var(--texto-suave);margin-bottom:16px;font-size:13px;">
      Modelos com <code>{{placeholders}}</code> que o sistema preenche automaticamente com dados do cliente, processo, escritório, etc.
      Use no perfil do cliente ou processo: <strong>"Gerar peça"</strong>.
    </p>
    <div id="lista"></div>`;
  const lista = container.querySelector('#lista');
  const carregar = async () => {
    const ms = await call(supabase.from('modelos_peticao').select('*').order('categoria', { nullsFirst: false }).order('nome'));
    if (!ms) return;
    lista.innerHTML = ms.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum modelo. Clique em "+ Novo modelo".</p>'
      : `<table><thead><tr><th>Nome</th><th>Categoria</th><th>Descrição</th><th>Placeholders</th><th></th></tr></thead>
         <tbody>${ms.map(m => {
           const ph = detectarPlaceholders(m.conteudo_html);
           return `<tr data-go="#modelos/${m.id}">
             <td><strong>${esc(m.nome)}</strong></td>
             <td>${esc(m.categoria ?? '')}</td>
             <td style="color:var(--texto-suave);font-size:13px;">${esc(m.descricao ?? '')}</td>
             <td style="font-size:11px;color:var(--gold-500);">${ph.length} campos</td>
             <td style="display:flex;gap:4px;">
               <button class="btn-icon" data-dup="${m.id}" title="Duplicar">📋</button>
               <button class="btn-icon" data-del="${m.id}" title="Excluir">🗑</button>
             </td>
           </tr>`;
         }).join('')}</tbody></table>`;
    lista.querySelectorAll('tr[data-go]').forEach(tr => tr.onclick = (e) => {
      if (e.target.closest('button')) return;
      location.hash = tr.dataset.go;
    });
    lista.querySelectorAll('[data-dup]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      const m = ms.find(x => x.id === b.dataset.dup);
      const { error } = await supabase.from('modelos_peticao').insert({
        nome: `${m.nome} (cópia)`, descricao: m.descricao, categoria: m.categoria,
        conteudo_html: m.conteudo_html,
      });
      if (error) toast(error.message, 'erro'); else { toast('Modelo duplicado', 'sucesso'); carregar(); }
    });
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async (e) => {
      e.stopPropagation();
      if (!await confirmar('Excluir este modelo?')) return;
      const { error } = await supabase.from('modelos_peticao').delete().eq('id', b.dataset.del);
      if (error) toast(error.message, 'erro'); else { toast('Modelo excluído', 'sucesso'); carregar(); }
    });
  };
  await carregar();
  container.querySelector('#btn-novo').onclick = () => abrirNovoModal(carregar);
}

async function abrirNovoModal(reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="m-nome" required placeholder="Ex: Procuração padrão"></div>
    <div class="form-row"><label>Categoria</label><input id="m-cat" placeholder="Procuração, Petição, Contrato..."></div>
    <div class="form-row"><label>Descrição</label><input id="m-desc" placeholder="Opcional"></div>`;
  const ok = await modal({
    titulo: 'Novo modelo',
    conteudo: form,
    textoConfirm: 'Criar e editar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#m-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const { data, error } = await supabase.from('modelos_peticao').insert({
        nome,
        categoria: b.querySelector('#m-cat').value.trim() || null,
        descricao: b.querySelector('#m-desc').value.trim() || null,
        conteudo_html: '<p>Comece a escrever seu modelo aqui...</p>',
      }).select().single();
      if (error) { toast(error.message, 'erro'); return false; }
      location.hash = `#modelos/${data.id}`;
      return true;
    },
  });
  if (ok) reload();
}

async function renderEditor(container, id) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const m = await call(supabase.from('modelos_peticao').select('*').eq('id', id).single());
  if (!m) return;
  container.innerHTML = `
    <header style="margin-bottom:16px;">
      <a href="#modelos" style="font-size:13px;">← Voltar para modelos</a>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;">
        <div>
          <h1>${esc(m.nome)}</h1>
          <p style="color:var(--texto-suave);font-size:13px;">${esc(m.categoria ?? '')} ${m.descricao ? `· ${esc(m.descricao)}` : ''}</p>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn-secondary" id="btn-renomear">Renomear</button>
          <button class="btn-primary" id="btn-salvar">Salvar conteúdo</button>
        </div>
      </div>
    </header>
    <div style="display:grid;grid-template-columns:1fr 280px;gap:16px;">
      <div>
        <label style="margin-bottom:8px;">Conteúdo (HTML aceita, formatação básica como &lt;p&gt;, &lt;h1&gt;, &lt;strong&gt;, &lt;br&gt;)</label>
        <textarea id="m-html" style="width:100%;height:calc(100vh - 280px);font-family:Consolas,Monaco,monospace;font-size:13px;line-height:1.6;">${esc(m.conteudo_html)}</textarea>
      </div>
      <div>
        <label style="margin-bottom:8px;">Placeholders disponíveis</label>
        <p style="font-size:12px;color:var(--texto-suave);margin-bottom:8px;">Clique pra copiar pro clipboard. Cole no texto onde quiser substituir.</p>
        <div id="lista-ph" style="display:flex;flex-direction:column;gap:4px;max-height:calc(100vh - 320px);overflow-y:auto;"></div>
      </div>
    </div>`;

  const phWrap = container.querySelector('#lista-ph');
  phWrap.innerHTML = PLACEHOLDERS.map(p => `
    <button class="btn-secondary" data-ph="${p.key}" style="text-align:left;font-size:12px;padding:6px 10px;">
      <code style="color:var(--gold-500);">{{${p.key}}}</code>
      <div style="color:var(--texto-suave);font-size:11px;margin-top:2px;">${esc(p.label)}</div>
    </button>`).join('');
  phWrap.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => {
    const tag = `{{${b.dataset.ph}}}`;
    navigator.clipboard.writeText(tag);
    toast(`Copiado: ${tag}`, 'sucesso');
    // Tenta inserir direto no textarea se tiver foco
    const ta = container.querySelector('#m-html');
    if (document.activeElement === ta) {
      const start = ta.selectionStart, end = ta.selectionEnd;
      ta.value = ta.value.slice(0, start) + tag + ta.value.slice(end);
      ta.setSelectionRange(start + tag.length, start + tag.length);
      ta.focus();
    }
  });

  container.querySelector('#btn-salvar').onclick = async () => {
    const conteudo = container.querySelector('#m-html').value;
    const { error } = await supabase.from('modelos_peticao').update({ conteudo_html: conteudo }).eq('id', id);
    if (error) toast(error.message, 'erro'); else toast('Modelo salvo', 'sucesso');
  };
  container.querySelector('#btn-renomear').onclick = async () => {
    const form = el('div');
    form.innerHTML = `
      <div class="form-row"><label>Nome</label><input id="r-nome" value="${escAttr(m.nome)}"></div>
      <div class="form-row"><label>Categoria</label><input id="r-cat" value="${escAttr(m.categoria ?? '')}"></div>
      <div class="form-row"><label>Descrição</label><input id="r-desc" value="${escAttr(m.descricao ?? '')}"></div>`;
    const ok = await modal({
      titulo: 'Editar dados do modelo',
      conteudo: form,
      onConfirm: async (b) => {
        const { error } = await supabase.from('modelos_peticao').update({
          nome: b.querySelector('#r-nome').value.trim(),
          categoria: b.querySelector('#r-cat').value.trim() || null,
          descricao: b.querySelector('#r-desc').value.trim() || null,
        }).eq('id', id);
        if (error) { toast(error.message, 'erro'); return false; }
        return true;
      },
    });
    if (ok) renderEditor(container, id);
  };
}

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escAttr(s) { return esc(s).replace(/'/g, '&#39;'); }
