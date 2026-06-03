// lib/peticao.js
// Helpers para substituir placeholders em modelos de petição.

const MESES = ['janeiro','fevereiro','março','abril','maio','junho',
                'julho','agosto','setembro','outubro','novembro','dezembro'];

/**
 * Lista completa de placeholders disponíveis (pra UI mostrar pro user).
 */
export const PLACEHOLDERS = [
  // Cliente
  { key: 'cliente_nome', label: 'Nome', cat: 'Cliente', icon: '👤', exemplo: 'João da Silva' },
  { key: 'cliente_cpf_cnpj', label: 'CPF/CNPJ', cat: 'Cliente', icon: '🪪', exemplo: '123.456.789-00' },
  { key: 'cliente_email', label: 'E-mail', cat: 'Cliente', icon: '✉', exemplo: 'cliente@exemplo.com' },
  { key: 'cliente_telefone', label: 'Telefone', cat: 'Cliente', icon: '📞', exemplo: '(11) 9 9999-9999' },
  { key: 'cliente_endereco', label: 'Endereço', cat: 'Cliente', icon: '📍', exemplo: 'Rua das Flores, 123 - SP' },
  { key: 'cliente_profissao', label: 'Profissão', cat: 'Cliente', icon: '💼', exemplo: 'Engenheiro' },
  { key: 'cliente_estado_civil', label: 'Estado civil', cat: 'Cliente', icon: '💍', exemplo: 'Casado(a)' },
  { key: 'cliente_rg', label: 'RG', cat: 'Cliente', icon: '🪪', exemplo: '00.000.000-0' },
  { key: 'cliente_nacionalidade', label: 'Nacionalidade', cat: 'Cliente', icon: '🌎', exemplo: 'Brasileira' },
  // Processo
  { key: 'processo_numero', label: 'Número', cat: 'Processo', icon: '#️⃣', exemplo: '0000000-00.0000.0.00.0000' },
  { key: 'processo_vara', label: 'Vara', cat: 'Processo', icon: '🏛', exemplo: '1ª Vara do Trabalho' },
  { key: 'processo_comarca', label: 'Comarca', cat: 'Processo', icon: '📍', exemplo: 'São Paulo - SP' },
  { key: 'processo_area', label: 'Área', cat: 'Processo', icon: '⚖️', exemplo: 'Trabalhista' },
  { key: 'processo_objeto', label: 'Objeto da causa', cat: 'Processo', icon: '📋', exemplo: 'Rescisão indireta' },
  { key: 'processo_status', label: 'Status', cat: 'Processo', icon: '🟢', exemplo: 'ativo' },
  // Escritório
  { key: 'escritorio_nome', label: 'Nome', cat: 'Escritório', icon: '🏢', exemplo: 'Kelly Viana Advocacia' },
  { key: 'escritorio_cnpj', label: 'CNPJ', cat: 'Escritório', icon: '🪪', exemplo: '00.000.000/0001-00' },
  { key: 'escritorio_endereco', label: 'Endereço', cat: 'Escritório', icon: '📍', exemplo: 'Av. Paulista, 1000' },
  { key: 'escritorio_whatsapp', label: 'WhatsApp', cat: 'Escritório', icon: '💬', exemplo: '(11) 9 9999-9999' },
  { key: 'advogado_nome', label: 'Advogado responsável', cat: 'Escritório', icon: '👨‍⚖️', exemplo: 'Dra. Kelly Viana' },
  // Data
  { key: 'data_atual', label: 'Hoje (dd/mm/aaaa)', cat: 'Data', icon: '📅', exemplo: '03/06/2026' },
  { key: 'data_extenso', label: 'Hoje por extenso', cat: 'Data', icon: '📅', exemplo: '3 de junho de 2026' },
  { key: 'cidade_data', label: 'Comarca, data extenso', cat: 'Data', icon: '🗓', exemplo: 'São Paulo, 3 de junho de 2026' },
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
    cliente_profissao: cliente?.profissao,
    cliente_estado_civil: ({solteiro:'Solteiro(a)',casado:'Casado(a)',divorciado:'Divorciado(a)',viuvo:'Viúvo(a)',uniao_estavel:'União estável',separado:'Separado(a)'})[cliente?.estado_civil],
    cliente_rg: cliente?.rg,
    cliente_nacionalidade: cliente?.nacionalidade,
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
