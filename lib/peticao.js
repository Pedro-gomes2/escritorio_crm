// lib/peticao.js
// Helpers para substituir placeholders em modelos de petição.

const MESES = ['janeiro','fevereiro','março','abril','maio','junho',
                'julho','agosto','setembro','outubro','novembro','dezembro'];

/**
 * Lista completa de placeholders disponíveis (pra UI mostrar pro user).
 */
export const PLACEHOLDERS = [
  { key: 'cliente_nome', label: 'Nome do cliente' },
  { key: 'cliente_cpf_cnpj', label: 'CPF/CNPJ do cliente' },
  { key: 'cliente_email', label: 'E-mail do cliente' },
  { key: 'cliente_telefone', label: 'Telefone do cliente' },
  { key: 'cliente_endereco', label: 'Endereço do cliente' },
  { key: 'processo_numero', label: 'Número do processo' },
  { key: 'processo_vara', label: 'Vara' },
  { key: 'processo_comarca', label: 'Comarca' },
  { key: 'processo_area', label: 'Área (cível/trabalhista/...)' },
  { key: 'processo_objeto', label: 'Objeto da causa' },
  { key: 'processo_status', label: 'Status do processo' },
  { key: 'escritorio_nome', label: 'Nome do escritório' },
  { key: 'escritorio_cnpj', label: 'CNPJ do escritório' },
  { key: 'escritorio_endereco', label: 'Endereço do escritório' },
  { key: 'escritorio_whatsapp', label: 'WhatsApp do escritório' },
  { key: 'advogado_nome', label: 'Nome do advogado responsável' },
  { key: 'data_atual', label: 'Data atual (dd/mm/yyyy)' },
  { key: 'data_extenso', label: 'Data por extenso (5 de janeiro de 2026)' },
  { key: 'cidade_data', label: 'Comarca, data por extenso (ex: São Paulo, 5 de janeiro de 2026)' },
];

/**
 * Substitui {{placeholders}} no HTML pelo conteúdo do contexto.
 * @param {string} html
 * @param {{cliente?: any, processo?: any, escritorio?: any, advogado?: any}} ctx
 */
export function preencher(html, ctx) {
  const valores = montarValores(ctx);
  return html.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => {
    if (key in valores) return escapeHtml(String(valores[key] ?? '_______'));
    return match; // mantém placeholder se não tem valor (chama atenção pra revisar)
  });
}

function montarValores({ cliente, processo, escritorio, advogado }) {
  const hoje = new Date();
  const dataExtenso = `${hoje.getDate()} de ${MESES[hoje.getMonth()]} de ${hoje.getFullYear()}`;
  return {
    cliente_nome: cliente?.nome,
    cliente_cpf_cnpj: cliente?.cpf_cnpj,
    cliente_email: cliente?.email,
    cliente_telefone: cliente?.telefone,
    cliente_endereco: cliente?.endereco,
    processo_numero: processo?.numero_processo,
    processo_vara: processo?.vara,
    processo_comarca: processo?.comarca,
    processo_area: processo?.area,
    processo_objeto: processo?.objeto,
    processo_status: processo?.status,
    escritorio_nome: escritorio?.nome,
    escritorio_cnpj: escritorio?.cnpj,
    escritorio_endereco: escritorio?.endereco,
    escritorio_whatsapp: escritorio?.whatsapp_oficial,
    advogado_nome: advogado?.nome,
    data_atual: hoje.toLocaleDateString('pt-BR'),
    data_extenso: dataExtenso,
    cidade_data: processo?.comarca ? `${processo.comarca}, ${dataExtenso}` : dataExtenso,
  };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}

/**
 * Retorna lista de placeholders detectados no HTML — útil pra alertar
 * o user de quais campos vai precisar preencher.
 */
export function detectarPlaceholders(html) {
  const set = new Set();
  let m;
  const re = /\{\{\s*(\w+)\s*\}\}/g;
  while ((m = re.exec(html)) !== null) set.add(m[1]);
  return Array.from(set);
}
