// peticao.js — página standalone de geração de peça preenchida.
// URL: peticao.html?modelo=ID&cliente=ID&processo=ID
//      (processo é opcional; se não tiver, placeholders de processo ficam vazios)

import { supabase } from './supabase-config.js';
import { requireAuth } from './auth.js';
import { preencher, detectarPlaceholders, PLACEHOLDERS } from './lib/peticao.js';
import { uploadDocumento } from './lib/storage.js';
import { toast } from './lib/ui.js';

(async () => {
  if (!await requireAuth()) return;

  const params = new URLSearchParams(location.search);
  const modeloId = params.get('modelo');
  const clienteId = params.get('cliente');
  const processoId = params.get('processo');

  if (!modeloId) {
    document.getElementById('paper').innerHTML = '<p>Modelo não informado na URL.</p>';
    return;
  }

  const [{ data: modelo }, { data: cliente }, { data: processo }, { data: escritorio }] = await Promise.all([
    supabase.from('modelos_peticao').select('*').eq('id', modeloId).maybeSingle(),
    clienteId ? supabase.from('clientes').select('*').eq('id', clienteId).maybeSingle() : Promise.resolve({ data: null }),
    processoId ? supabase.from('processos').select('*').eq('id', processoId).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('escritorio').select('*').eq('id', 1).maybeSingle(),
  ]);

  if (!modelo) {
    document.getElementById('paper').innerHTML = '<p>Modelo não encontrado.</p>';
    return;
  }

  document.title = `${modelo.nome} — ${cliente?.nome ?? 'Sem cliente'}`;
  document.getElementById('titulo').textContent = modelo.nome;

  // Buscar nome do advogado responsável (usa primeiro membro 'advogado' ou 'admin')
  const { data: advogado } = await supabase.from('membros')
    .select('nome')
    .in('nivel_acesso', ['admin', 'advogado'])
    .eq('ativo', true)
    .order('created_at')
    .limit(1)
    .maybeSingle();

  const html = preencher(modelo.conteudo_html, {
    cliente, processo, escritorio, advogado,
  });

  document.getElementById('paper').innerHTML = html;

  // Avisa de placeholders não substituídos
  const pendentes = detectarPlaceholders(html);
  if (pendentes.length > 0) {
    const labels = pendentes.map(k => {
      const f = PLACEHOLDERS.find(p => p.key === k);
      return f ? f.label : k;
    });
    document.getElementById('warn-area').innerHTML = `
      <div class="peticao-warn">
        ⚠ ${pendentes.length} placeholder(s) sem dados: <strong>${labels.join(', ')}</strong>.
        Edite manualmente no documento gerado, ou complete o cadastro do cliente/processo e gere novamente.
      </div>`;
  }

  document.getElementById('btn-imprimir').onclick = () => window.print();

  document.getElementById('btn-voltar').onclick = () => {
    if (history.length > 1) history.back();
    else if (clienteId) location.href = `index.html#clientes/${clienteId}`;
    else location.href = 'index.html#modelos';
  };

  document.getElementById('btn-salvar-doc').onclick = async () => {
    if (!clienteId) { toast('Esta peça não tem cliente vinculado', 'erro'); return; }
    // Salva como HTML standalone (visualizável em qualquer navegador)
    const titulo = `${modelo.nome} - ${cliente?.nome ?? 'sem cliente'} - ${new Date().toISOString().slice(0,10)}`;
    const htmlCompleto = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title>
      <style>body{font-family:'Times New Roman',serif;max-width:21cm;margin:2cm auto;padding:0 2cm;font-size:12pt;line-height:1.5;}p{margin-bottom:12px;text-align:justify;}h1,h2,h3{font-family:'Times New Roman',serif;}h1{font-size:14pt;}h2{font-size:13pt;}h3{font-size:12pt;}</style>
      </head><body>${html}</body></html>`;
    const file = new File([htmlCompleto], `${titulo}.html`, { type: 'text/html' });
    const r = await uploadDocumento(file, {
      clienteId,
      processoId: processoId || null,
      tipo: modelo.categoria ?? 'Peça gerada',
      visivel: false,
    });
    if (r.ok) toast('Peça salva nos documentos do cliente', 'sucesso');
    else toast(r.error, 'erro');
  };
})();
