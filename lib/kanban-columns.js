// lib/kanban-columns.js
// Helpers genéricos para gerenciar colunas dinâmicas de kanbans (CRM Leads e Tarefas).
// Tabela alvo passada como string (ex: 'crm_colunas' ou 'tarefas_colunas').

import { supabase } from '../supabase-config.js';
import { modal, toast, el, confirmar } from './ui.js';

/** Lista colunas ordenadas por posição. */
export async function listarColunas(tabela) {
  const { data, error } = await supabase.from(tabela).select('*').order('posicao');
  if (error) { toast(error.message, 'erro'); return []; }
  return data ?? [];
}

/** Próxima posição disponível. */
async function proximaPosicao(tabela) {
  const { data } = await supabase.from(tabela).select('posicao').order('posicao', { ascending: false }).limit(1);
  return ((data?.[0]?.posicao ?? -1)) + 1;
}

/** Cria coluna nova. Retorna { ok, id }. */
export async function criarColuna(tabela, nome, cor) {
  const payload = { nome, cor, posicao: await proximaPosicao(tabela) };
  const { data, error } = await supabase.from(tabela).insert(payload).select().single();
  if (error) { toast(error.message, 'erro'); return { ok: false }; }
  return { ok: true, id: data.id };
}

/** Atualiza nome/cor da coluna. */
export async function atualizarColuna(tabela, id, payload) {
  const { error } = await supabase.from(tabela).update(payload).eq('id', id);
  if (error) { toast(error.message, 'erro'); return false; }
  return true;
}

/** Exclui coluna. Se tiver registros, exige migração antes. */
export async function excluirColuna({ tabelaColunas, tabelaItens, fkItem, colunaId, colunas }) {
  // Verifica se há itens na coluna
  const { count } = await supabase.from(tabelaItens).select('id', { count: 'exact', head: true }).eq(fkItem, colunaId);
  if (count && count > 0) {
    const outras = colunas.filter(c => c.id !== colunaId);
    if (outras.length === 0) {
      toast('Não é possível excluir a última coluna que ainda tem registros', 'erro');
      return false;
    }
    const novoDestino = await modalEscolherColuna({
      mensagem: `Há ${count} registro(s) nesta coluna. Para onde mover?`,
      opcoes: outras,
    });
    if (!novoDestino) return false;
    const { error: mErr } = await supabase.from(tabelaItens).update({ [fkItem]: novoDestino }).eq(fkItem, colunaId);
    if (mErr) { toast(mErr.message, 'erro'); return false; }
  } else {
    if (!await confirmar('Confirma excluir esta coluna?')) return false;
  }
  const { error } = await supabase.from(tabelaColunas).delete().eq('id', colunaId);
  if (error) { toast(error.message, 'erro'); return false; }
  toast('Coluna excluída', 'sucesso');
  return true;
}

/** Abre modal de edição/criação de coluna. */
export async function abrirModalColuna(tabela, coluna) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="c-nome" value="${(coluna?.nome ?? '').replace(/"/g,'&quot;')}" required></div>
    <div class="form-row"><label>Cor</label><input id="c-cor" type="color" value="${coluna?.cor ?? '#243447'}"></div>`;
  return await modal({
    titulo: coluna ? 'Editar coluna' : 'Nova coluna',
    conteudo: form,
    textoConfirm: coluna ? 'Salvar' : 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#c-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const cor = b.querySelector('#c-cor').value;
      if (coluna) return await atualizarColuna(tabela, coluna.id, { nome, cor });
      const { ok } = await criarColuna(tabela, nome, cor);
      return ok;
    },
  });
}

/** Modal de gerenciar (listar/editar/excluir). */
export async function abrirGerenciador({ tabelaColunas, tabelaItens, fkItem, onChange }) {
  const colunas = await listarColunas(tabelaColunas);
  const wrap = el('div');
  function rerender() {
    wrap.innerHTML = colunas.map(c => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border-bottom:1px solid var(--borda);">
        <span style="display:flex;align-items:center;gap:8px;">
          <span style="width:12px;height:12px;border-radius:3px;background:${c.cor};display:inline-block;"></span>
          ${escapeHtml(c.nome)}
        </span>
        <span style="display:flex;gap:4px;">
          <button class="btn-icon" data-edit="${c.id}" title="Editar">✏️</button>
          <button class="btn-icon" data-del="${c.id}" title="Excluir">🗑</button>
        </span>
      </div>`).join('') +
      `<div style="padding:12px 0;"><button class="btn-primary" data-add>+ Nova coluna</button></div>`;

    wrap.querySelectorAll('[data-edit]').forEach(b => b.onclick = async () => {
      const col = colunas.find(c => c.id === b.dataset.edit);
      const ok = await abrirModalColuna(tabelaColunas, col);
      if (ok) { Object.assign(col, await refetch(tabelaColunas, col.id)); rerender(); onChange?.(); }
    });
    wrap.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const ok = await excluirColuna({ tabelaColunas, tabelaItens, fkItem, colunaId: b.dataset.del, colunas });
      if (ok) {
        const idx = colunas.findIndex(c => c.id === b.dataset.del);
        if (idx >= 0) colunas.splice(idx, 1);
        rerender(); onChange?.();
      }
    });
    wrap.querySelector('[data-add]').onclick = async () => {
      const ok = await abrirModalColuna(tabelaColunas, null);
      if (ok) {
        const novas = await listarColunas(tabelaColunas);
        colunas.length = 0; colunas.push(...novas);
        rerender(); onChange?.();
      }
    };
  }
  rerender();
  await modal({
    titulo: 'Gerenciar colunas',
    conteudo: wrap,
    textoConfirm: 'Fechar',
    onConfirm: () => true,
  });
}

async function refetch(tabela, id) {
  const { data } = await supabase.from(tabela).select('*').eq('id', id).single();
  return data ?? {};
}

async function modalEscolherColuna({ mensagem, opcoes }) {
  return new Promise(async (resolve) => {
    const form = el('div');
    form.innerHTML = `
      <p style="margin-bottom:12px;">${escapeHtml(mensagem)}</p>
      <select id="sel-dest">${opcoes.map(o => `<option value="${o.id}">${escapeHtml(o.nome)}</option>`).join('')}</select>`;
    const ok = await modal({
      titulo: 'Mover registros',
      conteudo: form,
      textoConfirm: 'Mover e excluir',
      onConfirm: () => true,
    });
    resolve(ok ? form.querySelector('#sel-dest').value : null);
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
