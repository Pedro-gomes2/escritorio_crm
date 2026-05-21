import { requireAuth, signOut } from './auth.js';
import { parseHash } from './lib/router.js';
export { parseHash };

const MODULES = {
  dashboard: () => import('./modules/dashboard.js'),
  crm: () => import('./modules/crm.js'),
  clientes: () => import('./modules/clientes.js'),
  processos: () => import('./modules/processos.js'),
  'processos-detalhe': () => import('./modules/processo-detalhe.js'),
  prazos: () => import('./modules/prazos.js'),
  financeiro: () => import('./modules/financeiro.js'),
};

async function route() {
  const { module, params } = parseHash(location.hash);
  const loader = MODULES[module];
  const container = document.getElementById('view-container');
  if (!loader) { container.innerHTML = '<p>Página não encontrada.</p>'; return; }
  highlightSidebar(module);
  setBreadcrumb(module);
  try {
    const mod = await loader();
    await mod.render(container, params);
  } catch (e) {
    console.error(e);
    container.innerHTML = `<p style="color:var(--erro)">Erro carregando módulo: ${e.message}</p>`;
  }
}

function highlightSidebar(module) {
  document.querySelectorAll('.sidebar-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.module === module || (module === 'processos-detalhe' && el.dataset.module === 'processos'));
  });
}

function setBreadcrumb(module) {
  const map = { dashboard: 'Dashboard', crm: 'CRM de Leads', clientes: 'Clientes', processos: 'Processos', 'processos-detalhe': 'Detalhe do Processo', prazos: 'Prazos & Audiências', financeiro: 'Financeiro' };
  const el = document.getElementById('breadcrumb');
  if (el) el.textContent = map[module] ?? '';
}

function initTheme() {
  const saved = localStorage.getItem('tema') || 'light';
  document.documentElement.dataset.theme = saved;
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = saved === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
  const atual = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = atual;
  localStorage.setItem('tema', atual);
  document.getElementById('theme-toggle').textContent = atual === 'dark' ? '☀️' : '🌙';
}
function initSidebar() {
  const collapsed = localStorage.getItem('sidebar-collapsed') === '1';
  document.querySelector('.app-shell')?.classList.toggle('collapsed', collapsed);
}
function toggleSidebar() {
  const shell = document.querySelector('.app-shell');
  shell.classList.toggle('collapsed');
  localStorage.setItem('sidebar-collapsed', shell.classList.contains('collapsed') ? '1' : '0');
}

async function init() {
  if (!await requireAuth()) return;
  initTheme();
  initSidebar();
  document.getElementById('theme-toggle').onclick = toggleTheme;
  document.getElementById('sidebar-toggle').onclick = toggleSidebar;
  document.getElementById('logout-btn').onclick = signOut;
  window.addEventListener('hashchange', route);
  await route();
}

if (typeof document !== 'undefined' && document.getElementById('view-container')) {
  init();
}
