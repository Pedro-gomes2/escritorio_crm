import { supabase } from '../supabase-config.js';
import { money, data as fmtData } from '../lib/format.js';
import { skeleton } from '../lib/ui.js';

function saudacao() {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function dataExtenso() {
  return new Date().toLocaleDateString('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function delta(atual, anterior) {
  if (!anterior || anterior === 0) return atual > 0 ? { pct: 100, dir: 'up' } : { pct: 0, dir: 'flat' };
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  return { pct: Math.abs(pct), dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

function deltaBadge(d, inverse = false) {
  if (d.dir === 'flat') return `<span class="dash-delta flat">— 0%</span>`;
  const good = inverse ? d.dir === 'down' : d.dir === 'up';
  const cls = good ? 'good' : 'bad';
  const arrow = d.dir === 'up' ? '▲' : '▼';
  return `<span class="dash-delta ${cls}">${arrow} ${d.pct}%</span>`;
}

function relTime(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'agora';
  if (diff < 3600) return `há ${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return `há ${Math.floor(diff / 86400)}d`;
  return fmtData(iso);
}

export async function render(container) {
  skeleton(container, 'cards', 4);

  const agora = new Date();
  const agoraISO = agora.toISOString();
  const inicioHoje = new Date(); inicioHoje.setHours(0, 0, 0, 0);
  const fimHoje = new Date(); fimHoje.setHours(23, 59, 59, 999);
  const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
  const inicioMesAnt = new Date(inicioMes); inicioMesAnt.setMonth(inicioMesAnt.getMonth() - 1);
  const fimMesAnt = new Date(inicioMes); fimMesAnt.setSeconds(fimMesAnt.getSeconds() - 1);
  const fimSemana = new Date(); fimSemana.setDate(fimSemana.getDate() + 7);
  const em48h = new Date(); em48h.setHours(em48h.getHours() + 48);
  const ha30d = new Date(); ha30d.setDate(ha30d.getDate() - 30);
  const ha60d = new Date(); ha60d.setDate(ha60d.getDate() - 60);

  const [
    procAtivos, procAnt,
    prazosSemana, prazosHoje,
    leads, leadsMes, leadsMesAnt,
    faturadoMes, faturadoAnt,
    alertas, audienciasHoje,
    msgsHoje, ultimosLeads,
  ] = await Promise.all([
    supabase.from('processos').select('id', { count: 'exact', head: true }).eq('status', 'ativo'),
    supabase.from('processos').select('id', { count: 'exact', head: true }).eq('status', 'ativo').lt('created_at', inicioMes.toISOString()),
    supabase.from('prazos_audiencias').select('id', { count: 'exact', head: true }).eq('concluido', false).gte('data_hora', agoraISO).lte('data_hora', fimSemana.toISOString()),
    supabase.from('prazos_audiencias').select('id, tipo, descricao, data_hora, fatal, processo_id, processos(numero_processo, clientes(nome))').eq('concluido', false).gte('data_hora', inicioHoje.toISOString()).lte('data_hora', fimHoje.toISOString()).order('data_hora'),
    supabase.from('leads_crm').select('id', { count: 'exact', head: true }),
    supabase.from('leads_crm').select('id', { count: 'exact', head: true }).gte('created_at', inicioMes.toISOString()),
    supabase.from('leads_crm').select('id', { count: 'exact', head: true }).gte('created_at', inicioMesAnt.toISOString()).lte('created_at', fimMesAnt.toISOString()),
    supabase.from('financeiro').select('valor').eq('pago', true).gte('data_pagamento', inicioMes.toISOString().slice(0, 10)),
    supabase.from('financeiro').select('valor').eq('pago', true).gte('data_pagamento', inicioMesAnt.toISOString().slice(0, 10)).lte('data_pagamento', fimMesAnt.toISOString().slice(0, 10)),
    supabase.from('prazos_audiencias').select('id, tipo, descricao, data_hora, fatal, processo_id, processos!inner(numero_processo, clientes!inner(nome))').eq('concluido', false).or(`fatal.eq.true,data_hora.lte.${em48h.toISOString()}`).order('data_hora', { ascending: true }).limit(8),
    supabase.from('prazos_audiencias').select('id', { count: 'exact', head: true }).eq('tipo', 'audiencia').eq('concluido', false).gte('data_hora', inicioHoje.toISOString()).lte('data_hora', fimHoje.toISOString()),
    supabase.from('crm_mensagens').select('id', { count: 'exact', head: true }).eq('direcao', 'recebida').gte('created_at', inicioHoje.toISOString()),
    supabase.from('leads_crm').select('id, nome, wa_phone, origem, created_at').order('created_at', { ascending: false }).limit(5),
  ]);

  const totalFat = (faturadoMes.data ?? []).reduce((s, r) => s + Number(r.valor || 0), 0);
  const totalFatAnt = (faturadoAnt.data ?? []).reduce((s, r) => s + Number(r.valor || 0), 0);

  const deltaProc = delta(procAtivos.count ?? 0, procAnt.count ?? 0);
  const deltaLeads = delta(leadsMes.count ?? 0, leadsMesAnt.count ?? 0);
  const deltaFat = delta(totalFat, totalFatAnt);

  // pega nome do usuário
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membro } = user
    ? await supabase.from('membros_escritorio').select('nome').eq('user_id', user.id).maybeSingle()
    : { data: null };
  const nome = (membro?.nome || user?.email?.split('@')[0] || 'advogado').split(' ')[0];

  container.innerHTML = `
    <div class="dash-hero">
      <div>
        <div class="dash-greeting">${saudacao()}, <strong>${nome}</strong> 👋</div>
        <div class="dash-date">${dataExtenso()}</div>
      </div>
      <div class="dash-quick-actions">
        <a class="btn-secondary" href="#crm" aria-label="Ir para CRM Leads">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          CRM
        </a>
        <a class="btn-secondary" href="#clientes" aria-label="Ir para Clientes">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
          Cliente
        </a>
        <a class="btn-primary" href="#processos" aria-label="Ir para Processos">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Novo processo
        </a>
      </div>
    </div>

    <div class="dash-metrics">
      <a class="dash-card metric-card" href="#processos" aria-label="Ver processos ativos">
        <div class="metric-card-top">
          <span class="metric-card-label">Processos ativos</span>
          <span class="metric-card-icon" style="background:rgba(59,130,246,0.15);color:#3b82f6;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          </span>
        </div>
        <div class="metric-card-value">${procAtivos.count ?? 0}</div>
        <div class="metric-card-foot">${deltaBadge(deltaProc)} <span>vs mês anterior</span></div>
      </a>

      <a class="dash-card metric-card" href="#prazos" aria-label="Ver prazos da semana">
        <div class="metric-card-top">
          <span class="metric-card-label">Prazos esta semana</span>
          <span class="metric-card-icon" style="background:rgba(255,138,0,0.15);color:#ff8a00;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </span>
        </div>
        <div class="metric-card-value">${prazosSemana.count ?? 0}</div>
        <div class="metric-card-foot"><span style="color:var(--texto-suave)">${audienciasHoje.count ?? 0} audiência(s) hoje</span></div>
      </a>

      <a class="dash-card metric-card" href="#crm" aria-label="Ver leads no CRM">
        <div class="metric-card-top">
          <span class="metric-card-label">Leads no mês</span>
          <span class="metric-card-icon" style="background:rgba(201,169,97,0.15);color:var(--gold-500);">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
          </span>
        </div>
        <div class="metric-card-value">${leadsMes.count ?? 0}</div>
        <div class="metric-card-foot">${deltaBadge(deltaLeads)} <span>vs mês anterior</span></div>
      </a>

      <a class="dash-card metric-card" href="#financeiro" aria-label="Ver financeiro">
        <div class="metric-card-top">
          <span class="metric-card-label">Faturado no mês</span>
          <span class="metric-card-icon" style="background:rgba(0,217,126,0.15);color:#00d97e;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          </span>
        </div>
        <div class="metric-card-value">${money(totalFat)}</div>
        <div class="metric-card-foot">${deltaBadge(deltaFat)} <span>vs mês anterior</span></div>
      </a>
    </div>

    <div class="dash-grid">
      <section class="dash-card dash-section">
        <div class="dash-section-head">
          <h2>⚠ Alertas urgentes</h2>
          <span class="dash-pill ${(alertas.data ?? []).length > 0 ? 'pill-warn' : 'pill-ok'}">
            ${(alertas.data ?? []).length} ${(alertas.data ?? []).length === 1 ? 'item' : 'itens'}
          </span>
        </div>
        ${(alertas.data ?? []).length === 0
          ? `<div class="dash-empty">
              <div class="dash-empty-icon">✓</div>
              <div>Tudo em dia. Nenhum alerta urgente.</div>
            </div>`
          : `<ul class="dash-alert-list">
              ${alertas.data.map(a => `
                <li class="dash-alert-item ${a.fatal ? 'fatal' : ''}" onclick="location.hash='#processos/${a.processo_id}'">
                  <div class="dash-alert-icon ${a.fatal ? 'fatal' : ''}">${a.fatal ? '🔴' : '⏰'}</div>
                  <div class="dash-alert-body">
                    <div class="dash-alert-title">${a.fatal ? '<span class="badge badge-fatal">FATAL</span> ' : ''}${a.descricao || a.tipo}</div>
                    <div class="dash-alert-meta">
                      ${fmtData(a.data_hora)} · ${a.processos?.clientes?.nome ?? '—'} · ${a.processos?.numero_processo ?? '—'}
                    </div>
                  </div>
                  <div class="dash-alert-arrow">›</div>
                </li>
              `).join('')}
            </ul>`}
      </section>

      <section class="dash-card dash-section">
        <div class="dash-section-head">
          <h2>📅 Agenda de hoje</h2>
          <a href="#calendario" class="dash-link">Ver tudo →</a>
        </div>
        ${(prazosHoje.data ?? []).length === 0
          ? `<div class="dash-empty">
              <div class="dash-empty-icon">🌤</div>
              <div>Sem compromissos hoje. Aproveite!</div>
            </div>`
          : `<ul class="dash-agenda">
              ${prazosHoje.data.map(p => {
                const hora = new Date(p.data_hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                return `<li class="dash-agenda-item" onclick="location.hash='#processos/${p.processo_id}'">
                  <div class="dash-agenda-time">${hora}</div>
                  <div class="dash-agenda-body">
                    <div class="dash-agenda-title">${p.descricao || p.tipo}</div>
                    <div class="dash-agenda-meta">${p.processos?.clientes?.nome ?? '—'}</div>
                  </div>
                </li>`;
              }).join('')}
            </ul>`}
      </section>

      <section class="dash-card dash-section">
        <div class="dash-section-head">
          <h2>💬 Últimos leads</h2>
          <a href="#crm" class="dash-link">Ver CRM →</a>
        </div>
        ${(ultimosLeads.data ?? []).length === 0
          ? `<div class="dash-empty"><div class="dash-empty-icon">📭</div><div>Nenhum lead ainda.</div></div>`
          : `<ul class="dash-lead-list">
              ${ultimosLeads.data.map(l => `
                <li class="dash-lead-item" onclick="location.hash='#crm'">
                  <div class="dash-lead-avatar">${(l.nome || '?').charAt(0).toUpperCase()}</div>
                  <div class="dash-lead-body">
                    <div class="dash-lead-name">${l.nome || 'Sem nome'}</div>
                    <div class="dash-lead-meta">${l.origem || 'manual'} · ${relTime(l.created_at)}</div>
                  </div>
                  ${l.wa_phone ? `<span class="dash-lead-wa" title="WhatsApp">💬</span>` : ''}
                </li>
              `).join('')}
            </ul>`}
      </section>

      <section class="dash-card dash-section dash-stat">
        <div class="dash-section-head">
          <h2>📊 Hoje</h2>
        </div>
        <div class="dash-stat-row">
          <div class="dash-stat-item">
            <div class="dash-stat-value">${msgsHoje.count ?? 0}</div>
            <div class="dash-stat-label">Mensagens recebidas</div>
          </div>
          <div class="dash-stat-item">
            <div class="dash-stat-value">${audienciasHoje.count ?? 0}</div>
            <div class="dash-stat-label">Audiências</div>
          </div>
          <div class="dash-stat-item">
            <div class="dash-stat-value">${(prazosHoje.data ?? []).length}</div>
            <div class="dash-stat-label">Compromissos</div>
          </div>
        </div>
        <a href="#crm-dashboard" class="btn-secondary" style="margin-top:16px;width:100%;justify-content:center;">
          Ver dashboard completo do CRM →
        </a>
      </section>
    </div>
  `;
}
