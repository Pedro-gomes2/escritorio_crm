import { supabase } from './supabase-config.js';
import { data as fmtData, googleCalendarUrl } from './lib/format.js';
import { linkDocumento } from './lib/storage.js';

const params = new URLSearchParams(location.search);
const token = params.get('id');
const processoSel = params.get('processo');
const root = document.getElementById('root');

if (!token) {
  root.innerHTML = `<div class="cliente-section"><h2>Link inválido</h2><p>Solicite o link correto ao seu advogado.</p></div>`;
} else {
  init();
}

async function init() {
  const { data: cliRows, error: e1 } = await supabase.rpc('get_cliente_publico', { p_token: token });
  if (e1 || !cliRows || cliRows.length === 0) {
    root.innerHTML = `<div class="cliente-section"><h2>Link inválido ou expirado</h2><p>Solicite um novo link ao seu advogado.</p></div>`;
    return;
  }
  const cli = cliRows[0];
  if (processoSel) return renderProcesso(cli, processoSel);
  return renderResumo(cli);
}

async function renderResumo(cli) {
  const [{ data: procs }, { data: prazos }, { data: docs }] = await Promise.all([
    supabase.rpc('get_processos_publicos', { p_token: token }),
    supabase.rpc('get_prazos_publicos', { p_token: token, p_processo_id: null }),
    supabase.rpc('get_documentos_publicos', { p_token: token, p_processo_id: null }),
  ]);
  root.innerHTML = `
    <div class="cliente-header">
      <h1>${escapeHtml(cli.nome)}</h1>
      <div class="cliente-cpf">${escapeHtml(cli.cpf_cnpj ?? '')}</div>
    </div>
    <div class="cliente-section">
      <h2>Seus processos</h2>
      ${(procs ?? []).length === 0 ? '<p class="cliente-empty">Nenhum processo disponível no momento.</p>'
        : (procs).map(p => `<div class="cliente-item" onclick="location.search='?id=${token}&processo=${p.id}'">
            <strong>${escapeHtml(p.numero_processo ?? 'Sem número')}</strong>
            <div style="font-size:13px;color:var(--texto-suave);margin-top:4px;">${escapeHtml(p.vara ?? '')} · ${escapeHtml(p.area ?? '')} · ${escapeHtml(p.status)}</div>
          </div>`).join('')}
    </div>
    <div class="cliente-section">
      <h2>Próximos prazos</h2>
      ${(prazos ?? []).length === 0 ? '<p class="cliente-empty">Nenhum prazo público.</p>'
        : prazos.map(p => {
            const gUrl = googleCalendarUrl({
              titulo: `${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}: ${p.descricao ?? ''}`,
              inicio: p.data_hora,
              descricao: p.descricao ?? '',
            });
            return `<div class="cliente-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
              <div>
                <strong>${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}</strong> — ${escapeHtml(p.descricao ?? '')}
                <div style="font-size:13px;color:var(--texto-suave);">${fmtData(p.data_hora)}</div>
              </div>
              <a href="${gUrl}" target="_blank" rel="noopener" style="font-size:12px;background:#c9a961;color:#0a1a3a;padding:6px 10px;border-radius:6px;text-decoration:none;font-weight:600;white-space:nowrap;">📅 Salvar</a>
            </div>`;
          }).join('')}
    </div>
    <div class="cliente-section">
      <h2>Documentos gerais</h2>
      ${(docs ?? []).length === 0 ? '<p class="cliente-empty">Nenhum documento público.</p>'
        : docs.map(d => `<div class="cliente-item">
            <a href="${linkDocumento(d) ?? '#'}" target="_blank" rel="noopener"><strong>${escapeHtml(d.nome)}</strong></a>
            <div style="font-size:13px;color:var(--texto-suave);">${escapeHtml(d.tipo ?? '')}</div>
          </div>`).join('')}
    </div>`;
}

async function renderProcesso(cli, procId) {
  const [{ data: procs }, { data: docs }, { data: prazos }, { data: ands }] = await Promise.all([
    supabase.rpc('get_processos_publicos', { p_token: token }),
    supabase.rpc('get_documentos_publicos', { p_token: token, p_processo_id: procId }),
    supabase.rpc('get_prazos_publicos', { p_token: token, p_processo_id: procId }),
    supabase.rpc('get_andamentos_publicos', { p_token: token, p_processo_id: procId }),
  ]);
  const proc = (procs ?? []).find(p => p.id === procId);
  if (!proc) {
    root.innerHTML = `<div class="cliente-section"><h2>Processo não disponível</h2><p><a href="?id=${token}">Voltar</a></p></div>`;
    return;
  }
  root.innerHTML = `
    <div class="cliente-header">
      <a href="?id=${token}" style="color:var(--gold-300);font-size:13px;">← Voltar</a>
      <h1 style="margin-top:8px;">${escapeHtml(proc.numero_processo ?? 'Processo')}</h1>
      <div class="cliente-cpf">${escapeHtml(proc.vara ?? '')} · ${escapeHtml(proc.comarca ?? '')} · ${escapeHtml(proc.area ?? '')}</div>
    </div>
    <div class="cliente-section">
      <h2>Documentos do processo</h2>
      ${(docs ?? []).length === 0 ? '<p class="cliente-empty">Nenhum documento.</p>'
        : docs.map(d => `<div class="cliente-item">
            <a href="${linkDocumento(d) ?? '#'}" target="_blank" rel="noopener"><strong>${escapeHtml(d.nome)}</strong></a>
            <div style="font-size:13px;color:var(--texto-suave);">${escapeHtml(d.tipo ?? '')}</div>
          </div>`).join('')}
    </div>
    <div class="cliente-section">
      <h2>Prazos e audiências</h2>
      ${(prazos ?? []).length === 0 ? '<p class="cliente-empty">Nenhum prazo.</p>'
        : prazos.map(p => {
            const gUrl = googleCalendarUrl({
              titulo: `${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}: ${p.descricao ?? ''}`,
              inicio: p.data_hora,
              descricao: p.descricao ?? '',
            });
            return `<div class="cliente-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
              <div>
                <strong>${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}</strong> — ${escapeHtml(p.descricao ?? '')}
                <div style="font-size:13px;color:var(--texto-suave);">${fmtData(p.data_hora)}</div>
              </div>
              <a href="${gUrl}" target="_blank" rel="noopener" style="font-size:12px;background:#c9a961;color:#0a1a3a;padding:6px 10px;border-radius:6px;text-decoration:none;font-weight:600;white-space:nowrap;">📅 Salvar</a>
            </div>`;
          }).join('')}
    </div>
    <div class="cliente-section">
      <h2>Histórico de andamentos</h2>
      ${(ands ?? []).length === 0 ? '<p class="cliente-empty">Nenhum andamento publicado.</p>'
        : ands.map(a => `<div class="cliente-item">
            <strong>${a.data}</strong>
            <p style="margin-top:4px;">${escapeHtml(a.descricao)}</p>
          </div>`).join('')}
    </div>`;
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
