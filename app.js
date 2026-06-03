import { requireAuth, signOut } from './auth.js';
import { parseHash } from './lib/router.js';
import { supabase } from './supabase-config.js';
import { toast } from './lib/ui.js';
import { data as fmtData } from './lib/format.js';
import { subscribeChanges } from './lib/realtime.js';
export { parseHash };

let bellPulseTimeout = null;
function pulseBell() {
  const btn = document.getElementById('bell-btn');
  if (!btn) return;
  btn.classList.add('bell-pulse');
  clearTimeout(bellPulseTimeout);
  bellPulseTimeout = setTimeout(() => btn.classList.remove('bell-pulse'), 3000);
}

// URL do webhook de envio (mesma do crm.js)
const RESPONDER_WEBHOOK_URL = 'https://pedrogomes22.app.n8n.cloud/webhook/responder-whatsapp';

async function tentarAutoResposta(msg) {
  try {
    const { data: cfg } = await supabase.from('escritorio').select('*').eq('id', 1).maybeSingle();
    if (!cfg?.auto_resposta_ativa || !cfg?.auto_resposta_msg) return;
    // Checa se está fora do horário
    const { data: dentroResp } = await supabase.rpc('dentro_horario_comercial');
    if (dentroResp === true) return; // dentro do horário → não responde auto
    // Pega o lead pra checar última auto-resposta
    const { data: lead } = await supabase.from('leads_crm')
      .select('id, wa_phone, ultima_auto_resposta_at')
      .eq('id', msg.lead_id)
      .maybeSingle();
    if (!lead?.wa_phone) return;
    if (lead.ultima_auto_resposta_at) {
      const ultima = new Date(lead.ultima_auto_resposta_at).getTime();
      // Não responde mais que 1x a cada 4h
      if (Date.now() - ultima < 4 * 3600 * 1000) return;
    }
    // Dispara webhook responder
    await fetch(RESPONDER_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: lead.id, wa_phone: lead.wa_phone, texto: cfg.auto_resposta_msg }),
    });
    await supabase.from('leads_crm').update({ ultima_auto_resposta_at: new Date().toISOString() }).eq('id', lead.id);
  } catch (e) {
    console.warn('[auto-resposta] falhou:', e);
  }
}

const MODULES = {
  dashboard: () => import('./modules/dashboard.js'),
  crm: () => import('./modules/crm.js'),
  clientes: () => import('./modules/clientes.js'),
  processos: () => import('./modules/processos.js'),
  'processos-detalhe': () => import('./modules/processo-detalhe.js'),
  prazos: () => import('./modules/prazos.js'),
  financeiro: () => import('./modules/financeiro.js'),
  tarefas: () => import('./modules/tarefas.js'),
  calendario: () => import('./modules/calendario.js'),
  config: () => import('./modules/configuracoes.js'),
  modelos: () => import('./modules/modelos.js'),
  'crm-dashboard': () => import('./modules/crm-dashboard.js'),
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
    container.innerHTML = `<p style="color:var(--urgent)">Erro carregando módulo: ${e.message}</p>`;
  }
}

function highlightSidebar(module) {
  document.querySelectorAll('.sidebar-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.module === module || (module === 'processos-detalhe' && el.dataset.module === 'processos'));
  });
}

function setBreadcrumb(module) {
  const map = {
    dashboard: 'Dashboard', crm: 'CRM Leads', clientes: 'Clientes',
    processos: 'Processos', 'processos-detalhe': 'Detalhe do Processo',
    prazos: 'Prazos & Audiências', financeiro: 'Financeiro',
    tarefas: 'Tarefas (Kanban)', calendario: 'Calendário',
    config: 'Configurações', modelos: 'Modelos de peças',
    'crm-dashboard': '📊 Dashboard CRM',
  };
  const el = document.getElementById('breadcrumb');
  if (el) el.textContent = map[module] ?? '';
}

function initTheme() {
  const saved = localStorage.getItem('tema') || 'dark';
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

// ===== Bell (notificações) =====
let bellDropdownOpen = false;

async function loadBellAlerts() {
  const agora = new Date();
  const em24h = new Date(agora.getTime() + 24 * 3600 * 1000);
  const em48h = new Date(agora.getTime() + 48 * 3600 * 1000);

  const [prazosResp, tarefasResp, leadsResp] = await Promise.all([
    supabase.from('prazos_audiencias')
      .select('id, tipo, descricao, data_hora, fatal, processo_id, processos!inner(numero_processo, clientes!inner(nome))')
      .eq('concluido', false)
      .lte('data_hora', em48h.toISOString())
      .order('data_hora'),
    supabase.from('tarefas')
      .select('id, titulo, prazo_final, prioridade, processo_id, cliente_id, clientes(nome)')
      .not('prazo_final', 'is', null)
      .lte('prazo_final', em48h.toISOString())
      .order('prazo_final'),
    supabase.from('leads_crm')
      .select('id, nome, wa_phone, mensagens_nao_lidas, ultima_mensagem_at, origem')
      .gt('mensagens_nao_lidas', 0)
      .order('ultima_mensagem_at', { ascending: false })
      .limit(15),
  ]);

  const items = [];
  (leadsResp.data ?? []).forEach(l => {
    items.push({
      tipo: '💬 WhatsApp',
      fatal: false,
      urgente: true,
      titulo: `${l.nome} (${l.mensagens_nao_lidas} nova${l.mensagens_nao_lidas > 1 ? 's' : ''})`,
      data: l.ultima_mensagem_at ?? new Date().toISOString(),
      meta: l.wa_phone ?? '',
      href: '#crm',
      categoria: 'msg',
    });
  });
  (prazosResp.data ?? []).forEach(p => {
    const t = new Date(p.data_hora);
    const urgente = t <= em24h;
    items.push({
      tipo: p.tipo === 'audiencia' ? 'Audiência' : 'Prazo',
      fatal: p.fatal,
      titulo: p.descricao ?? p.tipo,
      data: p.data_hora,
      meta: `${p.processos?.clientes?.nome ?? ''} · ${p.processos?.numero_processo ?? ''}`,
      urgente,
      href: `#processos/${p.processo_id}`,
    });
  });
  (tarefasResp.data ?? []).forEach(t => {
    const d = new Date(t.prazo_final);
    const urgente = d <= em24h;
    items.push({
      tipo: 'Tarefa',
      fatal: t.prioridade === 'urgente',
      titulo: t.titulo,
      data: t.prazo_final,
      meta: t.clientes?.nome ?? '',
      urgente,
      href: '#tarefas',
    });
  });
  // Mensagens primeiro, depois por data
  items.sort((a, b) => {
    if (a.categoria === 'msg' && b.categoria !== 'msg') return -1;
    if (b.categoria === 'msg' && a.categoria !== 'msg') return 1;
    return new Date(a.data) - new Date(b.data);
  });
  return items;
}

async function refreshBell() {
  try {
    const items = await loadBellAlerts();
    const badge = document.getElementById('bell-badge');
    if (items.length > 0) { badge.textContent = items.length; badge.style.display = 'inline-block'; }
    else badge.style.display = 'none';
    renderBellDropdown(items);
  } catch (e) {
    console.error(e);
  }
}

function renderBellDropdown(items) {
  let dd = document.getElementById('bell-dropdown');
  if (!dd) {
    dd = document.createElement('div');
    dd.id = 'bell-dropdown';
    dd.className = 'bell-dropdown';
    dd.style.display = 'none';
    document.body.appendChild(dd);
  }
  dd.innerHTML = `<h3>Próximas 48h</h3>` +
    (items.length === 0
      ? '<div class="bell-empty">Nada urgente. 🎉</div>'
      : items.map(it => `
        <div class="bell-item" onclick="location.hash='${it.href}';document.getElementById('bell-dropdown').style.display='none';">
          <div class="bell-item-titulo">
            ${it.fatal || it.urgente ? '<span class="badge badge-fatal">!</span>' : ''}
            <span>${it.tipo}: ${escapeHtml(it.titulo)}</span>
          </div>
          <div class="bell-item-meta">${fmtData(it.data)} · ${escapeHtml(it.meta)}</div>
        </div>`).join(''));
}

function toggleBell() {
  const dd = document.getElementById('bell-dropdown');
  if (!dd) return;
  bellDropdownOpen = !bellDropdownOpen;
  dd.style.display = bellDropdownOpen ? 'block' : 'none';
}

// ===== Topbar search (mini-CRM global) =====
let searchTimer;
async function setupGlobalSearch() {
  const input = document.getElementById('topbar-search');
  let dropdown;
  const close = () => { if (dropdown) { dropdown.remove(); dropdown = null; } };
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = input.value.trim();
    if (!q) { close(); return; }
    searchTimer = setTimeout(async () => {
      const { data } = await supabase.from('clientes')
        .select('id, nome, telefone, cpf_cnpj')
        .or(`nome.ilike.%${q}%,cpf_cnpj.ilike.%${q}%`)
        .limit(8);
      close();
      dropdown = document.createElement('div');
      dropdown.className = 'bell-dropdown';
      dropdown.style.right = '120px'; dropdown.style.width = '320px';
      dropdown.innerHTML = (data ?? []).length === 0
        ? '<div class="bell-empty">Nenhum cliente.</div>'
        : data.map(c => `<div class="bell-item" onclick="location.hash='#clientes/${c.id}';document.querySelector('.bell-dropdown[data-search]')?.remove();document.getElementById('topbar-search').value='';">
            <div class="bell-item-titulo">${escapeHtml(c.nome)}</div>
            <div class="bell-item-meta">${c.cpf_cnpj ?? ''} ${c.telefone ?? ''}</div>
          </div>`).join('');
      dropdown.dataset.search = '1';
      document.body.appendChild(dropdown);
    }, 220);
  });
  input.addEventListener('blur', () => setTimeout(close, 200));
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); input.focus(); }
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

async function init() {
  if (!await requireAuth()) return;
  initTheme();
  initSidebar();
  document.getElementById('theme-toggle').onclick = toggleTheme;
  document.getElementById('sidebar-toggle').onclick = toggleSidebar;
  document.getElementById('logout-btn').onclick = signOut;
  document.getElementById('bell-btn').onclick = toggleBell;
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#bell-btn') && !e.target.closest('#bell-dropdown')) {
      const dd = document.getElementById('bell-dropdown');
      if (dd) { dd.style.display = 'none'; bellDropdownOpen = false; }
    }
  });
  setupGlobalSearch();
  await refreshBell();
  setInterval(refreshBell, 60_000);
  // Realtime: nova mensagem WhatsApp → refresh sino + flash visual + auto-resposta
  subscribeChanges('crm_mensagens', undefined, async (msg) => {
    if (msg.direcao === 'recebida') {
      pulseBell();
      await refreshBell();
      await tentarAutoResposta(msg);
    }
  });
  window.addEventListener('hashchange', route);
  await route();
}

if (typeof document !== 'undefined' && document.getElementById('view-container')) {
  init();
}
