import { supabase } from '../supabase-config.js';
import { money, data as fmtData } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';

  const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0,0,0,0);
  const fimSemana = new Date(); fimSemana.setDate(fimSemana.getDate() + 7);
  const em48h = new Date(); em48h.setHours(em48h.getHours() + 48);
  const agora = new Date().toISOString();

  const [procAtivos, prazosSemana, leads, faturado, alertas] = await Promise.all([
    supabase.from('processos').select('id', { count: 'exact', head: true }).eq('status', 'ativo'),
    supabase.from('prazos_audiencias').select('id', { count: 'exact', head: true }).eq('concluido', false).gte('data_hora', agora).lte('data_hora', fimSemana.toISOString()),
    supabase.from('leads_crm').select('id', { count: 'exact', head: true }).neq('etapa', 'contrato_fechado'),
    supabase.from('financeiro').select('valor').eq('pago', true).gte('data_pagamento', inicioMes.toISOString().slice(0,10)),
    supabase.from('prazos_audiencias').select('id, tipo, descricao, data_hora, fatal, processo_id, processos!inner(numero_processo, clientes!inner(nome))').eq('concluido', false).or(`fatal.eq.true,data_hora.lte.${em48h.toISOString()}`).order('data_hora', { ascending: true }).limit(20),
  ]);

  const total = (faturado.data ?? []).reduce((s, r) => s + Number(r.valor), 0);

  container.innerHTML = `
    <h1 style="margin-bottom:20px;">Dashboard</h1>
    <div class="metrics">
      <div class="metric"><div class="metric-label">Processos ativos</div><div class="metric-value">${procAtivos.count ?? 0}</div></div>
      <div class="metric"><div class="metric-label">Prazos esta semana</div><div class="metric-value">${prazosSemana.count ?? 0}</div></div>
      <div class="metric"><div class="metric-label">Leads na esteira</div><div class="metric-value">${leads.count ?? 0}</div></div>
      <div class="metric"><div class="metric-label">Faturado no mês</div><div class="metric-value">${money(total)}</div></div>
    </div>
    <div class="card">
      <h2 style="margin-bottom:12px;">⚠ Alertas urgentes</h2>
      ${(alertas.data ?? []).length === 0 ? '<p style="color:var(--texto-suave)">Nenhum alerta no momento.</p>' :
        '<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Quando</th><th>Cliente</th><th>Processo</th></tr></thead><tbody>' +
        alertas.data.map(a => `<tr onclick="location.hash='#processos/${a.processo_id}'">
          <td>${a.fatal ? '<span class="badge badge-fatal">FATAL</span>' : a.tipo}</td>
          <td>${a.descricao ?? ''}</td>
          <td>${fmtData(a.data_hora)}</td>
          <td>${a.processos?.clientes?.nome ?? ''}</td>
          <td>${a.processos?.numero_processo ?? ''}</td>
        </tr>`).join('') + '</tbody></table>'}
    </div>
  `;
}
