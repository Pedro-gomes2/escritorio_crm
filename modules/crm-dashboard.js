// modules/crm-dashboard.js
// Dashboard de métricas do CRM Leads.

import { supabase } from '../supabase-config.js';
import { call } from '../lib/ui.js';
import { money } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = `
    <header style="margin-bottom:20px;">
      <h1>📊 Dashboard CRM Leads</h1>
      <p style="color:var(--texto-suave);font-size:13px;">Métricas dos últimos 30 dias</p>
    </header>
    <div id="dash-content"><div class="spinner-wrap"><div class="spinner"></div></div></div>`;
  const content = container.querySelector('#dash-content');
  await renderConteudo(content);
}

async function renderConteudo(content) {
  const agora = new Date();
  const ha30dias = new Date(agora.getTime() - 30 * 24 * 3600 * 1000).toISOString();
  const hoje0h = new Date(); hoje0h.setHours(0,0,0,0);
  const semana0h = new Date(); semana0h.setDate(semana0h.getDate() - 7); semana0h.setHours(0,0,0,0);

  const [
    totaisResp,
    porColunaResp,
    porOrigemResp,
    porTagResp,
    leadsConvertidosResp,
    msgHojeResp,
    membrosLeadsResp,
  ] = await Promise.all([
    // Totais
    Promise.all([
      supabase.from('leads_crm').select('id', { count: 'exact', head: true }).gte('created_at', ha30dias),
      supabase.from('leads_crm').select('id', { count: 'exact', head: true }).gte('created_at', hoje0h.toISOString()),
      supabase.from('leads_crm').select('id', { count: 'exact', head: true }).gte('created_at', semana0h.toISOString()),
      supabase.from('leads_crm').select('id', { count: 'exact', head: true }),
    ]),
    // Distribuição por coluna do kanban
    supabase.from('leads_crm').select('coluna_id, crm_colunas(nome, cor)').gte('created_at', ha30dias),
    // Distribuição por origem
    supabase.from('leads_crm').select('origem').gte('created_at', ha30dias),
    // Tags mais usadas
    supabase.from('lead_tags').select('tag_id, tags(nome, cor)'),
    // Conversão: leads que viraram clientes
    supabase.from('leads_crm').select('id', { count: 'exact', head: true })
      .not('cliente_id', 'is', null)
      .gte('created_at', ha30dias),
    // Mensagens recebidas hoje
    supabase.from('crm_mensagens').select('id', { count: 'exact', head: true })
      .eq('direcao', 'recebida')
      .gte('created_at', hoje0h.toISOString()),
    // Leads por responsável
    supabase.from('leads_crm').select('responsavel_id, membros(nome, cor)')
      .not('responsavel_id', 'is', null)
      .gte('created_at', ha30dias),
  ]);

  const [t30d, tHoje, tSemana, tTotal] = totaisResp.map(r => r.count ?? 0);
  const taxaConv = t30d > 0 ? Math.round((leadsConvertidosResp.count ?? 0) / t30d * 100) : 0;

  // Agrupa por coluna
  const porColuna = {};
  (porColunaResp.data ?? []).forEach(l => {
    const key = l.crm_colunas?.nome ?? '(sem)';
    if (!porColuna[key]) porColuna[key] = { count: 0, cor: l.crm_colunas?.cor ?? '#999' };
    porColuna[key].count++;
  });

  // Agrupa por origem
  const porOrigem = {};
  (porOrigemResp.data ?? []).forEach(l => {
    const key = l.origem ?? 'manual';
    porOrigem[key] = (porOrigem[key] ?? 0) + 1;
  });

  // Tags
  const porTag = {};
  (porTagResp.data ?? []).forEach(t => {
    const key = t.tags?.nome ?? '(deletada)';
    if (!porTag[key]) porTag[key] = { count: 0, cor: t.tags?.cor ?? '#999' };
    porTag[key].count++;
  });

  // Responsáveis
  const porResp = {};
  (membrosLeadsResp.data ?? []).forEach(l => {
    const key = l.membros?.nome ?? '(sem nome)';
    if (!porResp[key]) porResp[key] = { count: 0, cor: l.membros?.cor ?? '#999' };
    porResp[key].count++;
  });

  content.innerHTML = `
    <div class="metrics">
      <div class="metric"><div class="metric-label">Leads (30 dias)</div><div class="metric-value">${t30d}</div></div>
      <div class="metric"><div class="metric-label">Esta semana</div><div class="metric-value">${tSemana}</div></div>
      <div class="metric"><div class="metric-label">Hoje</div><div class="metric-value">${tHoje}</div></div>
      <div class="metric" style="border-left-color:var(--ok)"><div class="metric-label">Taxa conversão</div><div class="metric-value">${taxaConv}%</div></div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:16px;margin-bottom:16px;">
      <div class="metric" style="border-left-color:var(--info)"><div class="metric-label">Msg recebidas hoje</div><div class="metric-value">${msgHojeResp.count ?? 0}</div></div>
      <div class="metric" style="border-left-color:var(--gold-500)"><div class="metric-label">Total leads ever</div><div class="metric-value">${tTotal}</div></div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;color:var(--gold-500);">📊 Por etapa (kanban)</h3>
        ${renderBarras(porColuna, t30d, k => porColuna[k].cor)}
      </div>
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;color:var(--gold-500);">🌐 Por origem</h3>
        ${renderBarras(Object.fromEntries(Object.entries(porOrigem).map(([k,v]) => [k,{count:v,cor:'#3b82f6'}])), t30d, () => '#3b82f6')}
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;color:var(--gold-500);">🏷 Tags usadas</h3>
        ${Object.keys(porTag).length === 0 ? '<p style="color:var(--texto-suave)">Nenhum lead tagueado ainda.</p>' : renderBarras(porTag, Object.values(porTag).reduce((a,b)=>a+b.count,0), k => porTag[k].cor)}
      </div>
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:15px;color:var(--gold-500);">👥 Por responsável</h3>
        ${Object.keys(porResp).length === 0 ? '<p style="color:var(--texto-suave)">Nenhum lead atribuído ainda.</p>' : renderBarras(porResp, Object.values(porResp).reduce((a,b)=>a+b.count,0), k => porResp[k].cor)}
      </div>
    </div>`;
}

function renderBarras(dados, total, corFn) {
  const entries = Object.entries(dados).sort((a, b) => b[1].count - a[1].count);
  if (entries.length === 0) return '<p style="color:var(--texto-suave)">Sem dados.</p>';
  return entries.map(([nome, info]) => {
    const pct = total > 0 ? Math.round(info.count / total * 100) : 0;
    const cor = corFn(nome);
    return `<div style="margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
        <span>${escapeHtml(nome)}</span>
        <span style="color:var(--texto-suave);">${info.count} (${pct}%)</span>
      </div>
      <div style="background:var(--surface-2);height:8px;border-radius:4px;overflow:hidden;">
        <div style="width:${pct}%;height:100%;background:${cor};transition:width 0.3s;"></div>
      </div>
    </div>`;
  }).join('');
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
