// lib/tags.js
// Helpers para gerenciar tags em leads/clientes.

import { supabase } from '../supabase-config.js';
import { modal, toast, el } from './ui.js';

/** Lista todas as tags ativas, ordenadas por posicao. */
export async function listarTags() {
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .eq('ativo', true)
    .order('posicao');
  if (error) { console.error(error); return []; }
  return data ?? [];
}

/** Lista as tags atualmente atribuídas a um lead. */
export async function tagsDoLead(leadId) {
  const { data } = await supabase
    .from('lead_tags')
    .select('tag_id, tags(*)')
    .eq('lead_id', leadId);
  return (data ?? []).map(x => x.tags).filter(Boolean);
}

/** Lista as tags atribuídas a um cliente. */
export async function tagsDoCliente(clienteId) {
  const { data } = await supabase
    .from('cliente_tags')
    .select('tag_id, tags(*)')
    .eq('cliente_id', clienteId);
  return (data ?? []).map(x => x.tags).filter(Boolean);
}

/** Adiciona/remove tag em lote */
export async function atribuirTag(tabela, refId, tagId, ativo) {
  const refCol = tabela === 'lead_tags' ? 'lead_id' : 'cliente_id';
  if (ativo) {
    const { error } = await supabase.from(tabela)
      .upsert({ [refCol]: refId, tag_id: tagId }, { onConflict: `${refCol},tag_id` });
    return !error;
  } else {
    const { error } = await supabase.from(tabela)
      .delete()
      .eq(refCol, refId)
      .eq('tag_id', tagId);
    return !error;
  }
}

/** Renderiza chips coloridos de tags */
export function renderChipsTags(tags) {
  if (!tags?.length) return '';
  return `<div class="tag-chips">${tags.map(t => `
    <span class="tag-chip" style="background:${t.cor}33;border-color:${t.cor};color:${t.cor};">
      ${escapeHtml(t.nome)}
    </span>`).join('')}</div>`;
}

/** Modal genérico de gerenciar tags em lead/cliente */
export async function abrirModalGerenciarTags(refId, tabela, onChange) {
  const [todasTags, atribuidas] = await Promise.all([
    listarTags(),
    tabela === 'lead_tags' ? tagsDoLead(refId) : tagsDoCliente(refId),
  ]);
  const ids = new Set(atribuidas.map(t => t.id));
  const form = el('div');
  form.innerHTML = `
    <p style="margin-bottom:12px;color:var(--texto-suave);font-size:13px;">
      Selecione as tags pra atribuir ou remover.
    </p>
    <div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${todasTags.map(t => `
        <label class="tag-toggle" style="border-color:${t.cor};${ids.has(t.id) ? `background:${t.cor}33;color:${t.cor};` : ''}">
          <input type="checkbox" data-tag="${t.id}" ${ids.has(t.id) ? 'checked' : ''} style="display:none;">
          ${escapeHtml(t.nome)}
        </label>
      `).join('')}
    </div>`;
  form.querySelectorAll('label').forEach(lb => {
    lb.onclick = (e) => {
      e.preventDefault();
      const ck = lb.querySelector('input');
      ck.checked = !ck.checked;
      const t = todasTags.find(x => x.id === ck.dataset.tag);
      if (ck.checked) { lb.style.background = `${t.cor}33`; lb.style.color = t.cor; }
      else { lb.style.background = ''; lb.style.color = ''; }
    };
  });
  await modal({
    titulo: 'Gerenciar tags',
    conteudo: form,
    textoConfirm: 'Salvar',
    onConfirm: async (b) => {
      const selecionadas = new Set();
      b.querySelectorAll('input[data-tag]').forEach(i => {
        if (i.checked) selecionadas.add(i.dataset.tag);
      });
      const adicionar = [...selecionadas].filter(id => !ids.has(id));
      const remover = [...ids].filter(id => !selecionadas.has(id));
      const ops = [
        ...adicionar.map(id => atribuirTag(tabela, refId, id, true)),
        ...remover.map(id => atribuirTag(tabela, refId, id, false)),
      ];
      await Promise.all(ops);
      toast('Tags atualizadas', 'sucesso');
      onChange?.();
      return true;
    },
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
