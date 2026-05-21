export function parseHash(hash) {
  const clean = (hash || '').replace(/^#/, '');
  if (!clean) return { module: 'dashboard', params: {} };
  const [mod, id] = clean.split('/');
  if (mod === 'processos' && id) return { module: 'processos-detalhe', params: { id } };
  if (id) return { module: mod, params: { id } };
  return { module: mod, params: {} };
}
