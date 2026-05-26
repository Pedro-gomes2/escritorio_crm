const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function money(n) {
  return brl.format(n ?? 0);
}

export function data(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (x) => String(x).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function telefone(s) {
  const d = String(s ?? '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return s ?? '';
}

export function whatsappLink(tel, msg = '') {
  const d = String(tel ?? '').replace(/\D/g, '');
  const numero = d.startsWith('55') ? d : '55' + d;
  return `https://wa.me/${numero}?text=${encodeURIComponent(msg)}`;
}

/**
 * Gera URL pra adicionar evento ao Google Calendar (qualquer conta logada).
 * Abre uma página de criação com os campos pré-preenchidos.
 *
 * @param {{titulo: string, inicio: string|Date, fim?: string|Date, descricao?: string, local?: string}} opts
 * @returns {string} URL pra abrir em nova aba
 */
export function googleCalendarUrl({ titulo, inicio, fim, descricao, local }) {
  const fmt = (d) => {
    const dt = new Date(d);
    return dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  };
  const fimReal = fim ?? new Date(new Date(inicio).getTime() + 60 * 60 * 1000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: titulo ?? '',
    dates: `${fmt(inicio)}/${fmt(fimReal)}`,
    details: descricao ?? '',
  });
  if (local) params.set('location', local);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
