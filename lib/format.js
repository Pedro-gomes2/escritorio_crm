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
