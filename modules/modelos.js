// modules/modelos.js
// CRUD de modelos de petição/contrato/procuração com placeholders {{xxx}}.

import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar, skeleton } from '../lib/ui.js';
import { openSimpleEditor } from '../src/ui/simpleTemplateEditor.js';
import { PLACEHOLDERS, detectarPlaceholders } from '../lib/peticao.js';

export async function render(container, params = {}) {
  if (params.id) return renderEditor(container, params.id);
  return renderLista(container);
}

const CAT_META = {
  'Petição': { icon: '📜', cor: '#c9a961' },
  'Procuração': { icon: '✍️', cor: '#3b82f6' },
  'Contrato': { icon: '📋', cor: '#00d97e' },
  'Declaração': { icon: '📝', cor: '#a855f7' },
  'Notificação': { icon: '📧', cor: '#ff8a00' },
  'Recurso': { icon: '⚖️', cor: '#ef4444' },
};

async function renderLista(container) {
  container.innerHTML = '';
  skeleton(container, 'cards', 3);
  const ms = await call(supabase.from('modelos_peticao').select('*').order('categoria', { nullsFirst: false }).order('nome'));
  if (!ms) return;

  // Agrupa por categoria
  const grupos = {};
  ms.forEach(m => {
    const cat = m.categoria || 'Sem categoria';
    if (!grupos[cat]) grupos[cat] = [];
    grupos[cat].push(m);
  });

  container.innerHTML = `
    <div class="modelos-hero">
      <div>
        <h1 style="margin:0;">Modelos de peças</h1>
        <p style="color:var(--texto-suave);margin-top:4px;font-size:var(--text-sm);">
          ${ms.length} modelo${ms.length === 1 ? '' : 's'} · Use <strong style="color:var(--gold-500);">{{placeholders}}</strong> para campos preenchidos automaticamente
        </p>
      </div>
      <button class="btn-primary" id="btn-novo">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        Novo modelo
      </button>
    </div>

    ${ms.length === 0
      ? `<div class="tab-empty">
          <div style="font-size:48px;opacity:0.4;">📜</div>
          <div style="margin-top:12px;color:var(--texto-suave);font-weight:500;">Nenhum modelo cadastrado ainda</div>
          <button class="btn-primary" id="btn-empty-novo" style="margin-top:16px;">+ Criar primeiro modelo</button>
        </div>`
      : Object.entries(grupos).map(([cat, items]) => {
        const meta = CAT_META[cat] ?? { icon: '📁', cor: 'var(--texto-suave)' };
        return `<section class="modelos-grupo">
          <h2 class="modelos-grupo-title" style="color:${meta.cor};">
            <span>${meta.icon}</span> ${esc(cat)}
            <span class="modelos-grupo-count">${items.length}</span>
          </h2>
          <div class="modelos-grid">
            ${items.map((m, idx) => {
              const ph = detectarPlaceholders(m.conteudo_html);
              return `<div class="modelo-card" data-go="#modelos/${m.id}" style="animation-delay:${idx * 40}ms;border-left-color:${meta.cor};">
                <div class="modelo-card-top">
                  <div class="modelo-card-icon" style="background:${meta.cor}22;color:${meta.cor};">${meta.icon}</div>
                  <div class="modelo-card-actions" onclick="event.stopPropagation()">
                    <button class="btn-icon" data-dup="${m.id}" aria-label="Duplicar modelo" title="Duplicar">📋</button>
                    <button class="btn-icon" data-del="${m.id}" aria-label="Excluir modelo" title="Excluir">🗑</button>
                  </div>
                </div>
                <h3 class="modelo-card-nome">${esc(m.nome)}</h3>
                ${m.descricao ? `<p class="modelo-card-desc">${esc(m.descricao)}</p>` : '<p class="modelo-card-desc" style="opacity:0.5;font-style:italic;">Sem descrição</p>'}
                <div class="modelo-card-foot">
                  <span class="modelo-card-ph"><strong>${ph.length}</strong> placeholder${ph.length === 1 ? '' : 's'}</span>
                  <span class="modelo-card-arrow">→</span>
                </div>
              </div>`;
            }).join('')}
          </div>
        </section>`;
      }).join('')}`;

  container.querySelectorAll('[data-go]').forEach(tr => tr.onclick = (e) => {
    if (e.target.closest('button')) return;
    location.hash = tr.dataset.go;
  });
  container.querySelectorAll('[data-dup]').forEach(b => b.onclick = async (e) => {
    e.stopPropagation();
    const m = ms.find(x => x.id === b.dataset.dup);
    const { error } = await supabase.from('modelos_peticao').insert({
      nome: `${m.nome} (cópia)`, descricao: m.descricao, categoria: m.categoria,
      conteudo_html: m.conteudo_html,
    });
    if (error) toast(error.message, 'erro'); else { toast('✓ Modelo duplicado', 'sucesso'); renderLista(container); }
  });
  container.querySelectorAll('[data-del]').forEach(b => b.onclick = async (e) => {
    e.stopPropagation();
    if (!await confirmar('Excluir este modelo?')) return;
    const { error } = await supabase.from('modelos_peticao').delete().eq('id', b.dataset.del);
    if (error) toast(error.message, 'erro'); else { toast('Modelo excluído', 'sucesso'); renderLista(container); }
  });
  container.querySelector('#btn-novo')?.addEventListener('click', () => abrirNovoModal(() => renderLista(container)));
  container.querySelector('#btn-empty-novo')?.addEventListener('click', () => abrirNovoModal(() => renderLista(container)));
}

const STARTERS = {
  branco: { label: '📄 Em branco', conteudo: '' },
  procuracao: {
    label: '✍️ Procuração',
    conteudo: `PROCURAÇÃO

OUTORGANTE: {{cliente_nome}}, {{cliente_nacionalidade}}, {{cliente_estado_civil}}, {{cliente_profissao}}, inscrito(a) no CPF sob o nº {{cliente_cpf_cnpj}}, RG nº {{cliente_rg}}, residente e domiciliado(a) na {{cliente_endereco}}.

OUTORGADO: {{advogado_nome}}, advogado(a) inscrito(a) na OAB, com escritório profissional em {{escritorio_endereco}}.

PODERES: pelo presente instrumento, o(a) outorgante nomeia e constitui seu bastante procurador(a) o(a) outorgado(a), conferindo-lhe os poderes da cláusula ad judicia et extra, para representá-lo(a) perante quaisquer juízos, instâncias ou tribunais.

{{cidade_data}}.


_____________________________________
{{cliente_nome}}`,
  },
  contrato: {
    label: '📋 Contrato de honorários',
    conteudo: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS

CONTRATANTE: {{cliente_nome}}, {{cliente_nacionalidade}}, {{cliente_estado_civil}}, {{cliente_profissao}}, CPF {{cliente_cpf_cnpj}}, residente em {{cliente_endereco}}.

CONTRATADO(A): {{escritorio_nome}}, CNPJ {{escritorio_cnpj}}, com endereço em {{escritorio_endereco}}.

OBJETO: O presente contrato tem por objeto a prestação de serviços advocatícios relativos a {{processo_objeto}}.

HONORÁRIOS: [DEFINIR VALORES]

PRAZO: [DEFINIR PRAZO]

{{cidade_data}}.


_______________________      _______________________
Contratante                   Contratado`,
  },
  peticao: {
    label: '📜 Petição inicial',
    conteudo: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DA {{processo_vara}} DA COMARCA DE {{processo_comarca}}.


{{cliente_nome}}, {{cliente_nacionalidade}}, {{cliente_estado_civil}}, {{cliente_profissao}}, inscrito(a) no CPF sob o nº {{cliente_cpf_cnpj}}, residente e domiciliado(a) em {{cliente_endereco}}, vem, respeitosamente, por intermédio de seu(sua) advogado(a) que esta subscreve, à presença de Vossa Excelência, propor a presente

AÇÃO [TIPO DE AÇÃO]

em face de [PARTE CONTRÁRIA], pelos fatos e fundamentos a seguir expostos:

I — DOS FATOS
[Descreva os fatos]

II — DO DIREITO
[Fundamente juridicamente]

III — DOS PEDIDOS
Diante do exposto, requer:
a) [pedido];
b) [pedido];

Dá-se à causa o valor de R$ [VALOR].

{{cidade_data}}.


_____________________________________
{{advogado_nome}}`,
  },
  declaracao: {
    label: '📝 Declaração',
    conteudo: `DECLARAÇÃO

Eu, {{cliente_nome}}, {{cliente_nacionalidade}}, {{cliente_estado_civil}}, {{cliente_profissao}}, portador(a) do CPF nº {{cliente_cpf_cnpj}} e RG nº {{cliente_rg}}, residente e domiciliado(a) em {{cliente_endereco}}, DECLARO, para os devidos fins, que:

[CONTEÚDO DA DECLARAÇÃO]

Por ser expressão da verdade, firmo a presente declaração.

{{cidade_data}}.


_____________________________________
{{cliente_nome}}
CPF: {{cliente_cpf_cnpj}}`,
  },
};

async function abrirNovoModal(reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row">
      <label>Comece a partir de</label>
      <div class="starters-grid">
        ${Object.entries(STARTERS).map(([k, s], i) => `
          <button type="button" class="starter-card ${i === 0 ? 'selected' : ''}" data-starter="${k}">
            <div class="starter-label">${s.label}</div>
          </button>`).join('')}
      </div>
    </div>
    <div class="form-row"><label>Nome do modelo *</label><input id="m-nome" required placeholder="Ex: Procuração padrão para causas trabalhistas" autofocus></div>
    <div class="dados-row-2">
      <div class="form-row"><label>Categoria</label>
        <input id="m-cat" placeholder="Petição, Procuração..." list="cat-list">
        <datalist id="cat-list">
          <option value="Petição">
          <option value="Procuração">
          <option value="Contrato">
          <option value="Declaração">
          <option value="Notificação">
          <option value="Recurso">
        </datalist>
      </div>
      <div class="form-row"><label>Descrição (opcional)</label><input id="m-desc" placeholder="Quando usar este modelo..."></div>
    </div>`;

  // Lógica de seleção dos starters
  let starterAtual = 'branco';
  form.querySelectorAll('.starter-card').forEach(b => {
    b.onclick = () => {
      form.querySelectorAll('.starter-card').forEach(x => x.classList.remove('selected'));
      b.classList.add('selected');
      starterAtual = b.dataset.starter;
      // Sugere categoria automática
      const catInput = form.querySelector('#m-cat');
      const sugestoes = { procuracao: 'Procuração', contrato: 'Contrato', peticao: 'Petição', declaracao: 'Declaração' };
      if (sugestoes[starterAtual] && !catInput.value) catInput.value = sugestoes[starterAtual];
    };
  });

  const ok = await modal({
    titulo: '+ Novo modelo de peça',
    conteudo: form,
    textoConfirm: 'Criar e editar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#m-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const { data, error } = await supabase.from('modelos_peticao').insert({
        nome,
        categoria: b.querySelector('#m-cat').value.trim() || null,
        descricao: b.querySelector('#m-desc').value.trim() || null,
        conteudo_html: STARTERS[starterAtual]?.conteudo ?? '',
      }).select().single();
      if (error) { toast(error.message, 'erro'); return false; }
      location.hash = `#modelos/${data.id}`;
      return true;
    },
  });
  if (ok) reload();
}

async function renderEditor(container, id) {
  // Use the new simple template editor UI
  openSimpleEditor(container, id);
}

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escAttr(s) { return esc(s).replace(/'/g, '&#39;'); }
