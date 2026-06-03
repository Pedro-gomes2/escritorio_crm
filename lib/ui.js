// lib/ui.js

let toastContainer = null;
function ensureToastContainer() {
  if (toastContainer) return toastContainer;
  toastContainer = document.createElement('div');
  toastContainer.className = 'toast-container';
  document.body.appendChild(toastContainer);
  return toastContainer;
}

export function toast(msg, tipo = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.textContent = msg;
  ensureToastContainer().appendChild(el);
  requestAnimationFrame(() => el.classList.add('toast-show'));
  setTimeout(() => {
    el.classList.remove('toast-show');
    setTimeout(() => el.remove(), 300);
  }, 4000);
}

export function loading(container) {
  if (!container) return;
  container.innerHTML = '<div class="spinner-wrap" role="status" aria-live="polite" aria-label="Carregando"><div class="spinner"></div></div>';
}

export function clearLoading(container) {
  if (!container) return;
  const s = container.querySelector('.spinner-wrap');
  if (s) s.remove();
}

/**
 * Skeleton loader pra listas/cards (UI fica menos travada visualmente que spinner).
 * @param {HTMLElement} container
 * @param {'list'|'cards'|'table'} variant
 * @param {number} count
 */
export function skeleton(container, variant = 'list', count = 5) {
  if (!container) return;
  const items = Array.from({ length: count }, () => {
    if (variant === 'cards') {
      return `<div class="skeleton skeleton-card"></div>`;
    }
    if (variant === 'table') {
      return `<div style="display:grid;grid-template-columns:1fr 1fr 1fr 60px;gap:8px;align-items:center;padding:8px 0;">
        <div class="skeleton skeleton-text"></div>
        <div class="skeleton skeleton-text medium"></div>
        <div class="skeleton skeleton-text short"></div>
        <div class="skeleton skeleton-text short"></div>
      </div>`;
    }
    // list (default)
    return `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;">
      <div class="skeleton skeleton-circle"></div>
      <div style="flex:1;">
        <div class="skeleton skeleton-text medium"></div>
        <div class="skeleton skeleton-text short"></div>
      </div>
    </div>`;
  }).join('');
  container.innerHTML = `<div class="skeleton-list" role="status" aria-live="polite" aria-label="Carregando...">${items}</div>`;
}

export function modal({ titulo, conteudo, onConfirm, textoConfirm = 'Salvar', textoCancel = 'Cancelar' }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true">
        <header class="modal-header"><h2>${titulo}</h2><button class="modal-close" aria-label="Fechar">&times;</button></header>
        <div class="modal-body"></div>
        <footer class="modal-footer">
          ${textoCancel ? `<button class="btn-secondary" data-action="cancel">${textoCancel}</button>` : ''}
          <button class="btn-primary" data-action="confirm">${textoConfirm}</button>
        </footer>
      </div>`;
    const body = overlay.querySelector('.modal-body');
    if (typeof conteudo === 'string') body.innerHTML = conteudo;
    else body.appendChild(conteudo);
    document.body.appendChild(overlay);
    const close = (result) => { overlay.remove(); resolve(result); };
    overlay.querySelector('.modal-close').onclick = () => close(null);
    overlay.querySelector('[data-action="cancel"]')?.addEventListener('click', () => close(null));
    overlay.querySelector('[data-action="confirm"]').onclick = async () => {
      const out = onConfirm ? await onConfirm(body) : true;
      if (out !== false) close(out ?? true);
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
  });
}

export function confirmar(msg) {
  return modal({
    titulo: 'Confirmar',
    conteudo: `<p>${msg}</p>`,
    textoConfirm: 'Sim',
    textoCancel: 'Não',
  });
}

/**
 * Modal de confirmação destrutiva — exige que o usuário digite uma string
 * exata para liberar o botão de confirmação. Usado para deletar cliente etc.
 */
export function modalConfirmDigitando({ titulo, mensagem, paraDigitar, textoConfirm = 'Excluir definitivamente' }) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <p style="margin-bottom:12px;color:var(--texto)">${mensagem}</p>
    <p style="margin-bottom:6px;color:var(--texto-suave);font-size:13px;">Para confirmar, digite <code style="color:var(--urgent);font-weight:600;">${paraDigitar}</code> abaixo:</p>
    <input id="confirm-typed" autocomplete="off" placeholder="Digite aqui" />`;
  return modal({
    titulo,
    conteudo: wrap,
    textoConfirm,
    textoCancel: 'Cancelar',
    onConfirm: async (b) => {
      const v = b.querySelector('#confirm-typed').value.trim();
      if (v !== paraDigitar) {
        toast(`Você precisa digitar exatamente: ${paraDigitar}`, 'erro');
        return false;
      }
      return true;
    },
  });
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

export async function call(promise, container) {
  if (container) loading(container);
  const { data, error } = await promise;
  if (container) clearLoading(container);
  if (error) {
    console.error(error);
    toast(error.message ?? 'Erro inesperado', 'erro');
    return null;
  }
  return data;
}
