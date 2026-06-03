// src/ui/simpleTemplateEditor.js
// Editor de modelos de peças com placeholders ARRASTÁVEIS,
// busca, preview ao vivo, e UX intuitiva.

import { supabase } from '../../supabase-config.js';
import { call, toast, el, modal, skeleton } from '../../lib/ui.js';
import { PLACEHOLDERS, detectarPlaceholders, preencher } from '../../lib/peticao.js';
import { copiarTexto } from '../../lib/clipboard.js';

const ESTADO = { busca: '', categoria: 'all', preview: false };

/**
 * Abre editor do modelo no container.
 */
export async function openSimpleEditor(container, id) {
  skeleton(container, 'cards', 2);
  const modelo = await call(supabase.from('modelos_peticao').select('*').eq('id', id).single());
  if (!modelo) { toast('Modelo não encontrado', 'erro'); return; }

  const categorias = ['all', ...Array.from(new Set(PLACEHOLDERS.map(p => p.cat)))];

  const renderUI = () => {
    const usadosSet = new Set(detectarPlaceholders(modelo.conteudo_html));
    container.innerHTML = `
      <div class="mp-editor">
        <header class="mp-header">
          <div>
            <a href="#modelos" class="mp-back">← Voltar para modelos</a>
            <h1 class="mp-title">${escapeHtml(modelo.nome)}</h1>
            <div class="mp-meta">
              ${modelo.categoria ? `<span class="mp-cat-chip">📁 ${escapeHtml(modelo.categoria)}</span>` : ''}
              <span class="mp-stat-chip">🏷 ${usadosSet.size} placeholder${usadosSet.size === 1 ? '' : 's'} em uso</span>
              <span class="mp-stat-chip">📝 ${(modelo.conteudo_html || '').length} caracteres</span>
            </div>
            ${modelo.descricao ? `<p class="mp-desc">${escapeHtml(modelo.descricao)}</p>` : ''}
          </div>
          <div class="mp-actions">
            <button class="btn-secondary" id="btn-preview-toggle" aria-pressed="${ESTADO.preview}">
              ${ESTADO.preview ? '✏️ Editar' : '👁 Pré-visualizar'}
            </button>
            <button class="btn-secondary" id="btn-renomear">⚙️ Editar info</button>
            <button class="btn-primary" id="btn-salvar">💾 Salvar</button>
          </div>
        </header>

        <div class="mp-body">
          <aside class="mp-sidebar">
            <div class="mp-sidebar-head">
              <h3>🏷 Placeholders</h3>
              <p class="mp-hint">💡 Arraste para dentro do texto ou clique para inserir no cursor</p>
            </div>

            <div class="mp-ph-search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input type="search" id="ph-busca" placeholder="Buscar placeholder..." value="${escapeAttr(ESTADO.busca)}" aria-label="Buscar placeholder">
            </div>

            <div class="mp-cat-tabs">
              ${categorias.map(c => `<button class="mp-cat-tab ${c === ESTADO.categoria ? 'active' : ''}" data-cat="${c}">
                ${c === 'all' ? '📋 Todos' : c}
              </button>`).join('')}
            </div>

            <div class="mp-ph-list" id="ph-list"></div>

            <div class="mp-tips">
              <strong>⌨️ Atalhos:</strong>
              <ul>
                <li><code>Ctrl+S</code> salvar</li>
                <li><code>Ctrl+P</code> pré-visualizar</li>
                <li>Duplo-clique no placeholder = inserir</li>
              </ul>
            </div>
          </aside>

          <main class="mp-canvas">
            ${ESTADO.preview
              ? `<div class="mp-preview" id="preview"></div>`
              : `<textarea id="tmpl-text" class="mp-textarea" placeholder="Comece a escrever o modelo aqui...&#10;&#10;Arraste placeholders da lateral direita para campos que serão preenchidos automaticamente.">${escapeHtml(modelo.conteudo_html ?? '')}</textarea>`
            }
            <div class="mp-canvas-foot">
              ${ESTADO.preview
                ? `<span class="mp-foot-note">👁 <strong>Pré-visualização</strong> com dados de exemplo</span>`
                : `<span class="mp-foot-note">✏️ Edite livremente — placeholders aparecem como <code>{{nome}}</code></span>`
              }
              <span id="mp-status" class="mp-status"></span>
            </div>
          </main>
        </div>
      </div>`;

    if (ESTADO.preview) renderPreview(modelo.conteudo_html);
    renderPlaceholderList(modelo.conteudo_html);
    attachListeners(container, id, modelo);
  };

  renderUI();

  function renderPlaceholderList(conteudo) {
    const usados = new Set(detectarPlaceholders(conteudo));
    const list = container.querySelector('#ph-list');
    if (!list) return;

    const filtrados = PLACEHOLDERS.filter(p => {
      if (ESTADO.categoria !== 'all' && p.cat !== ESTADO.categoria) return false;
      if (ESTADO.busca) {
        const q = ESTADO.busca.toLowerCase();
        return p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q);
      }
      return true;
    });

    if (filtrados.length === 0) {
      list.innerHTML = `<div class="mp-ph-empty">Nenhum placeholder encontrado</div>`;
      return;
    }

    // Agrupa por categoria se "all"
    const groups = {};
    filtrados.forEach(p => {
      if (!groups[p.cat]) groups[p.cat] = [];
      groups[p.cat].push(p);
    });

    list.innerHTML = Object.entries(groups).map(([cat, items]) => `
      <div class="mp-ph-group">
        ${ESTADO.categoria === 'all' ? `<div class="mp-ph-group-title">${cat}</div>` : ''}
        ${items.map(p => `
          <div class="mp-ph-chip ${usados.has(p.key) ? 'usado' : ''}"
               draggable="true"
               data-key="${p.key}"
               title="Clique para inserir no cursor · Arraste para colocar em qualquer lugar"
               role="button"
               tabindex="0">
            <span class="mp-ph-icon">${p.icon}</span>
            <span class="mp-ph-info">
              <strong class="mp-ph-label">${escapeHtml(p.label)}</strong>
              <code class="mp-ph-key">{{${p.key}}}</code>
            </span>
            ${usados.has(p.key) ? '<span class="mp-ph-check" title="Já usado no modelo">✓</span>' : ''}
          </div>`).join('')}
      </div>`).join('');

    // Drag start
    list.querySelectorAll('.mp-ph-chip').forEach(chip => {
      chip.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', `{{${chip.dataset.key}}}`);
        e.dataTransfer.effectAllowed = 'copy';
        chip.classList.add('dragging');
      });
      chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
      // Click ou Enter pra inserir no cursor
      const inserir = () => insertAtCursor(`{{${chip.dataset.key}}}`);
      chip.addEventListener('click', inserir);
      chip.addEventListener('dblclick', inserir);
      chip.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inserir(); } });
    });
  }

  function insertAtCursor(tag) {
    const ta = container.querySelector('#tmpl-text');
    if (!ta) {
      // Está em modo preview — alterna e tenta de novo
      ESTADO.preview = false;
      renderUI();
      setTimeout(() => insertAtCursor(tag), 50);
      return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    ta.value = ta.value.slice(0, start) + tag + ta.value.slice(end);
    ta.setSelectionRange(start + tag.length, start + tag.length);
    ta.focus();
    modelo.conteudo_html = ta.value;
    renderPlaceholderList(modelo.conteudo_html);
    showStatus(`✓ Inserido ${tag}`);
  }

  function insertAtDropPosition(tag, x, y) {
    const ta = container.querySelector('#tmpl-text');
    if (!ta) return;
    // Calcula posição de drop dentro do textarea
    let pos = ta.value.length;
    try {
      // Padrão moderno
      if (document.caretPositionFromPoint) {
        const range = document.caretPositionFromPoint(x, y);
        if (range && range.offsetNode === ta) pos = range.offset;
      } else if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(x, y);
        if (range) pos = range.startOffset;
      }
    } catch {}
    ta.value = ta.value.slice(0, pos) + tag + ta.value.slice(pos);
    ta.setSelectionRange(pos + tag.length, pos + tag.length);
    ta.focus();
    modelo.conteudo_html = ta.value;
    renderPlaceholderList(modelo.conteudo_html);
    showStatus(`✓ Inserido ${tag}`);
  }

  function showStatus(msg) {
    const s = container.querySelector('#mp-status');
    if (!s) return;
    s.textContent = msg;
    s.classList.add('show');
    setTimeout(() => s.classList.remove('show'), 2000);
  }

  function renderPreview(html) {
    const pv = container.querySelector('#preview');
    if (!pv) return;
    // Sample data pra preview
    const sample = {
      cliente: PLACEHOLDERS.filter(p => p.cat === 'Cliente').reduce((a, p) => ({ ...a, [p.key.replace('cliente_', '')]: p.exemplo }), {}),
      processo: PLACEHOLDERS.filter(p => p.cat === 'Processo').reduce((a, p) => ({ ...a, [p.key.replace('processo_', '')]: p.exemplo }), {}),
      escritorio: PLACEHOLDERS.filter(p => p.cat === 'Escritório' && p.key.startsWith('escritorio_'))
        .reduce((a, p) => ({ ...a, [p.key.replace('escritorio_', '')]: p.exemplo }), {}),
      advogado: { nome: 'Dra. Kelly Viana' },
    };
    sample.escritorio.whatsapp_oficial = sample.escritorio.whatsapp;
    sample.cliente.estado_civil = 'casado';
    const preenchido = preencher(html || '', sample);
    // Highlight placeholders não preenchidos
    const final = preenchido.replace(/\{\{(\w+)\}\}/g, '<mark class="ph-faltando">{{$1}}</mark>');
    pv.innerHTML = `<div class="mp-preview-paper">${final.replace(/\n/g, '<br>')}</div>`;
  }
}

function attachListeners(container, id, modelo) {
  const ta = container.querySelector('#tmpl-text');

  // Drop no textarea
  if (ta) {
    ta.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      ta.classList.add('drag-target');
    });
    ta.addEventListener('dragleave', () => ta.classList.remove('drag-target'));
    ta.addEventListener('drop', (e) => {
      e.preventDefault();
      ta.classList.remove('drag-target');
      const tag = e.dataTransfer.getData('text/plain');
      if (!tag) return;
      // Insere na posição de drop
      let pos = ta.selectionStart;
      try {
        if (document.caretPositionFromPoint) {
          const range = document.caretPositionFromPoint(e.clientX, e.clientY);
          if (range && range.offsetNode === ta) pos = range.offset;
        } else if (document.caretRangeFromPoint) {
          const range = document.caretRangeFromPoint(e.clientX, e.clientY);
          if (range) pos = range.startOffset;
        }
      } catch {}
      ta.value = ta.value.slice(0, pos) + tag + ta.value.slice(pos);
      ta.setSelectionRange(pos + tag.length, pos + tag.length);
      ta.focus();
      modelo.conteudo_html = ta.value;
      // Re-render do sidebar pra marcar como usado
      const list = container.querySelector('#ph-list');
      const usados = new Set(detectarPlaceholders(ta.value));
      list.querySelectorAll('.mp-ph-chip').forEach(c => {
        if (usados.has(c.dataset.key)) c.classList.add('usado');
      });
      const s = container.querySelector('#mp-status');
      if (s) { s.textContent = `✓ Inserido ${tag}`; s.classList.add('show'); setTimeout(() => s.classList.remove('show'), 2000); }
    });

    // Atualiza conteúdo no objeto e contadores
    ta.addEventListener('input', () => {
      modelo.conteudo_html = ta.value;
    });
  }

  // Busca de placeholders
  let timer;
  const busca = container.querySelector('#ph-busca');
  if (busca) busca.oninput = (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { ESTADO.busca = e.target.value.trim(); reRenderSidebar(container, modelo); }, 200);
  };

  // Tabs de categoria
  container.querySelectorAll('.mp-cat-tab').forEach(b => b.onclick = () => {
    ESTADO.categoria = b.dataset.cat;
    reRenderSidebar(container, modelo);
  });

  // Botões
  container.querySelector('#btn-salvar')?.addEventListener('click', () => salvar(container, id, modelo));
  container.querySelector('#btn-preview-toggle')?.addEventListener('click', () => {
    ESTADO.preview = !ESTADO.preview;
    openSimpleEditor(container, id);
  });
  container.querySelector('#btn-renomear')?.addEventListener('click', () => renomear(container, id, modelo));

  // Atalhos teclado
  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      salvar(container, id, modelo);
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
      e.preventDefault();
      ESTADO.preview = !ESTADO.preview;
      openSimpleEditor(container, id);
    }
  };
  document.addEventListener('keydown', onKey);
  // cleanup quando re-render
  container._cleanupModelos?.();
  container._cleanupModelos = () => document.removeEventListener('keydown', onKey);
}

function reRenderSidebar(container, modelo) {
  // Re-render só a lista
  const list = container.querySelector('#ph-list');
  if (!list) return;
  const usados = new Set(detectarPlaceholders(modelo.conteudo_html ?? ''));
  const filtrados = PLACEHOLDERS.filter(p => {
    if (ESTADO.categoria !== 'all' && p.cat !== ESTADO.categoria) return false;
    if (ESTADO.busca) {
      const q = ESTADO.busca.toLowerCase();
      return p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q);
    }
    return true;
  });
  // Atualiza tabs ativos
  container.querySelectorAll('.mp-cat-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.cat === ESTADO.categoria);
  });
  if (filtrados.length === 0) {
    list.innerHTML = `<div class="mp-ph-empty">Nenhum placeholder encontrado</div>`;
    return;
  }
  const groups = {};
  filtrados.forEach(p => { if (!groups[p.cat]) groups[p.cat] = []; groups[p.cat].push(p); });
  list.innerHTML = Object.entries(groups).map(([cat, items]) => `
    <div class="mp-ph-group">
      ${ESTADO.categoria === 'all' ? `<div class="mp-ph-group-title">${cat}</div>` : ''}
      ${items.map(p => `
        <div class="mp-ph-chip ${usados.has(p.key) ? 'usado' : ''}"
             draggable="true" data-key="${p.key}" role="button" tabindex="0"
             title="Clique para inserir no cursor · Arraste para colocar em qualquer lugar">
          <span class="mp-ph-icon">${p.icon}</span>
          <span class="mp-ph-info">
            <strong class="mp-ph-label">${escapeHtml(p.label)}</strong>
            <code class="mp-ph-key">{{${p.key}}}</code>
          </span>
          ${usados.has(p.key) ? '<span class="mp-ph-check">✓</span>' : ''}
        </div>`).join('')}
    </div>`).join('');
  attachChipListeners(container, modelo);
}

function attachChipListeners(container, modelo) {
  container.querySelectorAll('.mp-ph-chip').forEach(chip => {
    chip.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', `{{${chip.dataset.key}}}`);
      e.dataTransfer.effectAllowed = 'copy';
      chip.classList.add('dragging');
    });
    chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
    const inserir = () => {
      const ta = container.querySelector('#tmpl-text');
      if (!ta) return;
      const tag = `{{${chip.dataset.key}}}`;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      ta.value = ta.value.slice(0, start) + tag + ta.value.slice(end);
      ta.setSelectionRange(start + tag.length, start + tag.length);
      ta.focus();
      modelo.conteudo_html = ta.value;
      chip.classList.add('usado');
      if (!chip.querySelector('.mp-ph-check')) {
        chip.insertAdjacentHTML('beforeend', '<span class="mp-ph-check">✓</span>');
      }
    };
    chip.addEventListener('click', inserir);
    chip.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inserir(); } });
  });
}

async function salvar(container, id, modelo) {
  const ta = container.querySelector('#tmpl-text');
  const conteudo = ta ? ta.value : modelo.conteudo_html;
  const btn = container.querySelector('#btn-salvar');
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando...'; }
  const { error } = await supabase.from('modelos_peticao').update({ conteudo_html: conteudo }).eq('id', id);
  if (btn) { btn.disabled = false; btn.textContent = '💾 Salvar'; }
  if (error) { toast(error.message, 'erro'); return; }
  toast('✓ Modelo salvo', 'sucesso');
  modelo.conteudo_html = conteudo;
}

async function renomear(container, id, modelo) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome *</label><input id="r-nome" value="${escapeAttr(modelo.nome)}" required autofocus></div>
    <div class="form-row"><label>Categoria</label>
      <input id="r-cat" value="${escapeAttr(modelo.categoria ?? '')}" list="cats" placeholder="Ex: Petição, Procuração, Contrato...">
      <datalist id="cats">
        <option value="Petição">
        <option value="Procuração">
        <option value="Contrato">
        <option value="Declaração">
        <option value="Notificação">
        <option value="Recurso">
      </datalist>
    </div>
    <div class="form-row"><label>Descrição</label><input id="r-desc" value="${escapeAttr(modelo.descricao ?? '')}" placeholder="Para que serve este modelo..."></div>`;
  const ok = await modal({
    titulo: 'Editar informações',
    conteudo: form,
    textoConfirm: 'Salvar',
    onConfirm: async (dlg) => {
      const nome = dlg.querySelector('#r-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const { error } = await supabase.from('modelos_peticao').update({
        nome,
        categoria: dlg.querySelector('#r-cat').value.trim() || null,
        descricao: dlg.querySelector('#r-desc').value.trim() || null,
      }).eq('id', id);
      if (error) { toast(error.message, 'erro'); return false; }
      return true;
    },
  });
  if (ok) openSimpleEditor(container, id);
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function escapeAttr(str) { return escapeHtml(str).replace(/'/g, '&#39;'); }
