import { supabase } from '../supabase-config.js';
import { call, modal, el } from '../lib/ui.js';
import { data as fmtData } from '../lib/format.js';

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const DOWS = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

let cursor = new Date();
cursor.setDate(1);

export async function render(container) {
  await draw(container);
}

async function draw(container) {
  container.innerHTML = `
    <div class="cal-header">
      <h1>Calendário</h1>
      <div class="cal-nav">
        <button class="btn-secondary" id="cal-prev">‹</button>
        <span class="cal-mes" id="cal-mes"></span>
        <button class="btn-secondary" id="cal-next">›</button>
        <button class="btn-secondary" id="cal-hoje" style="margin-left:8px;">Hoje</button>
      </div>
    </div>
    <div class="cal-grid" id="cal-grid"><div class="spinner-wrap"><div class="spinner"></div></div></div>
    <div class="cal-legenda">
      <div class="cal-legenda-item"><span class="cal-legenda-dot" style="background:var(--urgent)"></span> Audiência</div>
      <div class="cal-legenda-item"><span class="cal-legenda-dot" style="background:var(--warn)"></span> Prazo</div>
      <div class="cal-legenda-item"><span class="cal-legenda-dot" style="background:var(--info)"></span> Tarefa</div>
      <div class="cal-legenda-item"><span class="cal-legenda-dot" style="background:var(--urgent);animation:pulse 1.5s infinite;"></span> Prazo fatal</div>
    </div>`;

  container.querySelector('#cal-prev').onclick = () => { cursor.setMonth(cursor.getMonth() - 1); draw(container); };
  container.querySelector('#cal-next').onclick = () => { cursor.setMonth(cursor.getMonth() + 1); draw(container); };
  container.querySelector('#cal-hoje').onclick = () => { cursor = new Date(); cursor.setDate(1); draw(container); };

  container.querySelector('#cal-mes').textContent = `${MESES[cursor.getMonth()]} ${cursor.getFullYear()}`;

  const inicio = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const fim = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const inicioGrid = new Date(inicio); inicioGrid.setDate(inicio.getDate() - inicio.getDay());
  const fimGrid = new Date(fim); fimGrid.setDate(fim.getDate() + (6 - fim.getDay()));

  const [prazos, tarefas] = await Promise.all([
    call(supabase.from('prazos_audiencias')
      .select('id, tipo, descricao, data_hora, fatal, processo_id, processos(numero_processo, clientes(nome))')
      .gte('data_hora', inicioGrid.toISOString())
      .lte('data_hora', fimGrid.toISOString())),
    call(supabase.from('tarefas')
      .select('id, titulo, prazo_final, prioridade, processo_id, cliente_id, clientes(nome), processos(numero_processo)')
      .not('prazo_final', 'is', null)
      .gte('prazo_final', inicioGrid.toISOString())
      .lte('prazo_final', fimGrid.toISOString())),
  ]);

  // Mapear por dia (YYYY-MM-DD)
  const eventos = new Map();
  const addEv = (key, ev) => {
    if (!eventos.has(key)) eventos.set(key, []);
    eventos.get(key).push(ev);
  };
  (prazos ?? []).forEach(p => {
    const k = new Date(p.data_hora).toISOString().slice(0,10);
    addEv(k, {
      tipo: p.tipo === 'audiencia' ? 'audiencia' : (p.fatal ? 'prazo-fatal' : 'prazo'),
      label: p.descricao ?? p.tipo,
      dataHora: p.data_hora,
      meta: `${p.processos?.clientes?.nome ?? ''} · ${p.processos?.numero_processo ?? ''}`,
      href: `#processos/${p.processo_id}`,
    });
  });
  (tarefas ?? []).forEach(t => {
    const k = new Date(t.prazo_final).toISOString().slice(0,10);
    addEv(k, {
      tipo: 'tarefa',
      label: t.titulo,
      dataHora: t.prazo_final,
      meta: t.clientes?.nome ?? '',
      href: '#tarefas',
    });
  });

  const grid = container.querySelector('#cal-grid');
  grid.innerHTML = '';
  DOWS.forEach(d => {
    const dh = el('div', { class: 'cal-dow' });
    dh.textContent = d;
    grid.appendChild(dh);
  });

  const hojeKey = new Date().toISOString().slice(0,10);
  const d = new Date(inicioGrid);
  while (d <= fimGrid) {
    const key = d.toISOString().slice(0,10);
    const outside = d.getMonth() !== cursor.getMonth();
    const today = key === hojeKey;
    const day = el('div', { class: `cal-day${outside ? ' outside' : ''}${today ? ' today' : ''}`, dataset: { key } });
    day.innerHTML = `<div class="cal-day-num">${d.getDate()}</div>`;
    const evs = eventos.get(key) ?? [];
    evs.slice(0, 3).forEach(ev => {
      const b = document.createElement('div');
      b.className = `cal-badge ${ev.tipo}`;
      b.textContent = ev.label;
      day.appendChild(b);
    });
    if (evs.length > 3) {
      const ov = document.createElement('div');
      ov.className = 'cal-overflow';
      ov.textContent = `+${evs.length - 3} mais`;
      day.appendChild(ov);
    }
    if (evs.length > 0) {
      day.onclick = () => mostrarDia(key, evs);
    }
    grid.appendChild(day);
    d.setDate(d.getDate() + 1);
  }
}

async function mostrarDia(dataKey, evs) {
  const [ano, mes, dia] = dataKey.split('-');
  const body = el('div');
  body.innerHTML = evs.map(ev => `
    <div class="bell-item" onclick="location.hash='${ev.href}';document.querySelector('.modal-overlay').remove();">
      <div class="bell-item-titulo">
        <span class="cal-legenda-dot" style="background:${corDoTipo(ev.tipo)}"></span>
        ${escapeHtml(ev.label)}
      </div>
      <div class="bell-item-meta">${fmtData(ev.dataHora)} · ${escapeHtml(ev.meta)}</div>
    </div>`).join('');
  await modal({
    titulo: `Eventos de ${dia}/${mes}/${ano}`,
    conteudo: body,
    textoConfirm: 'Fechar',
    onConfirm: () => true,
  });
}

function corDoTipo(t) {
  return { audiencia: 'var(--urgent)', prazo: 'var(--warn)', 'prazo-fatal': 'var(--urgent)', tarefa: 'var(--info)' }[t] ?? 'var(--gold-500)';
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
