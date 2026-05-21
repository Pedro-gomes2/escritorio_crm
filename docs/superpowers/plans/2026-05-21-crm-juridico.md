# CRM Jurídico Kelly Viana — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir um sistema completo de gestão jurídica + CRM single-tenant para um escritório de advocacia, com painel SPA vanilla (hash-routing) e portal externo para clientes, usando Supabase como BaaS.

**Architecture:** Front-end estático modular (HTML/CSS/JS vanilla, sem framework). Hash-routing client-side. Supabase Auth para o painel; portal externo público lê via RPCs `security definer` autorizadas para `anon`. Drill-down em 2 níveis (Cliente → Processo).

**Tech Stack:** HTML5 / CSS3 (custom properties, dark mode) / JavaScript ES Modules / Supabase JS SDK v2 (CDN) / PostgreSQL (Supabase) / `node --test` para testes de utilitários puros.

**Spec:** [docs/superpowers/specs/2026-05-21-crm-juridico-design.md](../specs/2026-05-21-crm-juridico-design.md)

**Testing strategy:** TDD nos utilitários puros (`lib/format.js`, parser de hash) via `node --test` (built-in, sem deps). Para módulos de UI (que dependem do Supabase e do DOM), cada task termina com uma checklist de verificação manual no browser. End-to-end final na última task.

---

## File Structure

```
Escritorio_crm/
├── index.html
├── login.html
├── cliente.html
├── style.css
├── supabase-config.js
├── auth.js
├── app.js
├── cliente-view.js
├── modules/
│   ├── dashboard.js
│   ├── crm.js
│   ├── clientes.js
│   ├── processos.js
│   ├── processo-detalhe.js
│   ├── prazos.js
│   └── financeiro.js
├── lib/
│   ├── ui.js
│   └── format.js
├── sql/
│   └── schema.sql
├── tests/
│   ├── format.test.js
│   └── router.test.js
├── package.json           # só pra rodar node --test (sem deps)
└── docs/superpowers/...
```

---

## Task 1: Scaffold do projeto + package.json

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `README.md`

- [ ] **Step 1: Criar `.gitignore`**

```
node_modules/
.env
.env.local
.DS_Store
*.log
```

- [ ] **Step 2: Criar `package.json`**

```json
{
  "name": "crm-juridico-kelly-viana",
  "version": "0.1.0",
  "type": "module",
  "private": true,
  "scripts": {
    "test": "node --test tests/",
    "serve": "npx http-server -p 5173 -c-1"
  }
}
```

- [ ] **Step 3: Criar `README.md`**

```markdown
# CRM Jurídico — Kelly Viana

Sistema de gestão jurídica + CRM para escritório de advocacia.

## Setup

1. Criar projeto no Supabase (https://supabase.com).
2. Copiar `sql/schema.sql` no SQL editor do Supabase e rodar.
3. Em Authentication → Users, criar o usuário do advogado.
4. Editar `supabase-config.js` com a URL e a anon key do projeto.
5. Servir os arquivos: `npm run serve` (ou qualquer servidor estático).
6. Abrir `http://localhost:5173/login.html`.

## Estrutura

Ver [docs/superpowers/specs/2026-05-21-crm-juridico-design.md](docs/superpowers/specs/2026-05-21-crm-juridico-design.md).

## Testes (utilitários puros)

```
npm test
```
```

- [ ] **Step 4: Commit**

```bash
git add .gitignore package.json README.md
git commit -m "chore: scaffold do projeto"
```

---

## Task 2: SQL schema + RPCs (Supabase)

**Files:**
- Create: `sql/schema.sql`

- [ ] **Step 1: Escrever `sql/schema.sql` completo**

```sql
-- ============================================================
-- CRM Jurídico — Schema completo
-- ============================================================

-- Extensões
create extension if not exists "pgcrypto";

-- Trigger helper para updated_at
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ============================================================
-- TABELAS
-- ============================================================

create table if not exists clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cpf_cnpj text unique,
  email text,
  telefone text,
  endereco text,
  observacoes text,
  token_consulta uuid unique not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_clientes_token on clientes(token_consulta);
create trigger trg_clientes_updated before update on clientes
  for each row execute function set_updated_at();

create table if not exists leads_crm (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text,
  assunto text,
  etapa text not null check (etapa in ('novo_contato','reuniao_agendada','proposta_enviada','aguardando_documentacao','contrato_fechado')),
  posicao int not null default 0,
  cliente_id uuid references clientes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_leads_etapa_pos on leads_crm(etapa, posicao);
create trigger trg_leads_updated before update on leads_crm
  for each row execute function set_updated_at();

create table if not exists processos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  numero_processo text,
  vara text,
  comarca text,
  area text,
  status text not null default 'ativo' check (status in ('ativo','arquivado','suspenso')),
  objeto text,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_processos_cliente on processos(cliente_id);
create trigger trg_processos_updated before update on processos
  for each row execute function set_updated_at();

create table if not exists prazos_audiencias (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references processos(id) on delete cascade,
  tipo text not null check (tipo in ('prazo','audiencia')),
  descricao text,
  data_hora timestamptz not null,
  fatal boolean not null default false,
  concluido boolean not null default false,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_prazos_proc_data on prazos_audiencias(processo_id, data_hora);
create trigger trg_prazos_updated before update on prazos_audiencias
  for each row execute function set_updated_at();

create table if not exists documentos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  processo_id uuid references processos(id) on delete set null,
  nome text not null,
  url text not null,
  tipo text,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_docs_processo on documentos(processo_id);
create index if not exists idx_docs_cliente on documentos(cliente_id);
create trigger trg_docs_updated before update on documentos
  for each row execute function set_updated_at();

create table if not exists andamentos (
  id uuid primary key default gen_random_uuid(),
  processo_id uuid not null references processos(id) on delete cascade,
  data date not null,
  descricao text not null,
  visivel_cliente boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_andamentos_proc on andamentos(processo_id, data desc);

create table if not exists financeiro (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  descricao text,
  valor numeric(12,2) not null,
  vencimento date,
  pago boolean not null default false,
  data_pagamento date,
  forma_pagamento text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_fin_cliente_venc on financeiro(cliente_id, vencimento);
create trigger trg_fin_updated before update on financeiro
  for each row execute function set_updated_at();

-- ============================================================
-- RLS
-- ============================================================

alter table clientes           enable row level security;
alter table leads_crm          enable row level security;
alter table processos          enable row level security;
alter table prazos_audiencias  enable row level security;
alter table documentos         enable row level security;
alter table andamentos         enable row level security;
alter table financeiro         enable row level security;

-- Authenticated tem acesso total (single-tenant)
do $$
declare t text;
begin
  for t in select unnest(array['clientes','leads_crm','processos','prazos_audiencias','documentos','andamentos','financeiro'])
  loop
    execute format('drop policy if exists "auth_all" on %I', t);
    execute format($p$create policy "auth_all" on %I for all to authenticated using (true) with check (true)$p$, t);
  end loop;
end $$;

-- anon: SEM policies. Acesso só via funções security definer abaixo.

-- ============================================================
-- RPCs públicas (cliente externo)
-- ============================================================

create or replace function get_cliente_publico(p_token uuid)
returns table (id uuid, nome text, cpf_cnpj text, email text, telefone text)
language sql security definer set search_path = public as $$
  select id, nome, cpf_cnpj, email, telefone
  from clientes
  where token_consulta = p_token
$$;

create or replace function get_processos_publicos(p_token uuid)
returns setof processos
language sql security definer set search_path = public as $$
  select p.* from processos p
  join clientes c on c.id = p.cliente_id
  where c.token_consulta = p_token and p.visivel_cliente = true
  order by p.created_at desc
$$;

create or replace function get_prazos_publicos(p_token uuid, p_processo_id uuid default null)
returns setof prazos_audiencias
language sql security definer set search_path = public as $$
  select pa.* from prazos_audiencias pa
  join processos p on p.id = pa.processo_id
  join clientes c on c.id = p.cliente_id
  where c.token_consulta = p_token
    and pa.visivel_cliente = true
    and (p_processo_id is null or pa.processo_id = p_processo_id)
  order by pa.data_hora asc
$$;

create or replace function get_documentos_publicos(p_token uuid, p_processo_id uuid default null)
returns setof documentos
language sql security definer set search_path = public as $$
  select d.* from documentos d
  join clientes c on c.id = d.cliente_id
  where c.token_consulta = p_token
    and d.visivel_cliente = true
    and (p_processo_id is null and d.processo_id is null
         or p_processo_id is not null and d.processo_id = p_processo_id)
  order by d.created_at desc
$$;

create or replace function get_andamentos_publicos(p_token uuid, p_processo_id uuid)
returns setof andamentos
language sql security definer set search_path = public as $$
  select a.* from andamentos a
  join processos p on p.id = a.processo_id
  join clientes c on c.id = p.cliente_id
  where c.token_consulta = p_token
    and a.processo_id = p_processo_id
    and a.visivel_cliente = true
  order by a.data desc
$$;

grant execute on function
  get_cliente_publico(uuid),
  get_processos_publicos(uuid),
  get_prazos_publicos(uuid, uuid),
  get_documentos_publicos(uuid, uuid),
  get_andamentos_publicos(uuid, uuid)
to anon;
```

- [ ] **Step 2: Verificação manual no Supabase**

1. Abrir SQL Editor no Supabase Dashboard.
2. Colar conteúdo de `sql/schema.sql` e rodar.
3. Conferir em "Table Editor" que as 7 tabelas existem.
4. Em "Database → Functions" conferir as 5 RPCs.
5. Em "Authentication → Policies" conferir que cada tabela tem policy `auth_all`.

- [ ] **Step 3: Commit**

```bash
git add sql/schema.sql
git commit -m "feat(sql): schema completo com RLS e RPCs publicas"
```

---

## Task 3: `supabase-config.js` (init do client)

**Files:**
- Create: `supabase-config.js`

- [ ] **Step 1: Escrever `supabase-config.js`**

```js
// supabase-config.js
// PREENCHA com os valores do seu projeto em Supabase Dashboard → Settings → API.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://SEU-PROJETO.supabase.co';
const SUPABASE_ANON_KEY = 'SUA-ANON-KEY-AQUI';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add supabase-config.js
git commit -m "feat: init do supabase client com placeholders"
```

---

## Task 4: `lib/format.js` com TDD (testes primeiro)

**Files:**
- Create: `tests/format.test.js`
- Create: `lib/format.js`

- [ ] **Step 1: Escrever os testes**

```js
// tests/format.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { money, data, telefone, whatsappLink } from '../lib/format.js';

test('money formata BRL', () => {
  assert.equal(money(1234.5), 'R$ 1.234,50');
  assert.equal(money(0), 'R$ 0,00');
  assert.equal(money(null), 'R$ 0,00');
});

test('data formata timestamptz', () => {
  const out = data('2026-05-21T14:30:00Z');
  assert.match(out, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
});

test('telefone formata (DD) NNNNN-NNNN', () => {
  assert.equal(telefone('11987654321'), '(11) 98765-4321');
  assert.equal(telefone('1133334444'), '(11) 3333-4444');
});

test('whatsappLink monta wa.me com 55', () => {
  const url = whatsappLink('11987654321', 'Olá João');
  assert.equal(url, 'https://wa.me/5511987654321?text=Ol%C3%A1%20Jo%C3%A3o');
});

test('whatsappLink preserva 55 já presente', () => {
  const url = whatsappLink('5511987654321', '');
  assert.equal(url, 'https://wa.me/5511987654321?text=');
});
```

- [ ] **Step 2: Rodar e ver os testes falharem**

```bash
npm test
```

Expected: 5 failed (módulo não existe).

- [ ] **Step 3: Implementar `lib/format.js`**

```js
// lib/format.js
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
```

- [ ] **Step 4: Rodar testes — todos verdes**

```bash
npm test
```

Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add tests/format.test.js lib/format.js
git commit -m "feat(lib): format utils com testes"
```

---

## Task 5: `lib/ui.js` (toast, modal, loading, confirm)

**Files:**
- Create: `lib/ui.js`

- [ ] **Step 1: Implementar `lib/ui.js`**

```js
// lib/ui.js

// --- Toast ---
let toastContainer = null;
function ensureToastContainer() {
  if (toastContainer) return toastContainer;
  toastContainer = document.createElement('div');
  toastContainer.className = 'toast-container';
  document.body.appendChild(toastContainer);
  return toastContainer;
}

export function toast(msg, tipo = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.textContent = msg;
  ensureToastContainer().appendChild(el);
  requestAnimationFrame(() => el.classList.add('toast-show'));
  setTimeout(() => {
    el.classList.remove('toast-show');
    setTimeout(() => el.remove(), 300);
  }, 4000);
}

// --- Loading ---
export function loading(container) {
  if (!container) return;
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
}

export function clearLoading(container) {
  if (!container) return;
  const s = container.querySelector('.spinner-wrap');
  if (s) s.remove();
}

// --- Modal ---
export function modal({ titulo, conteudo, onConfirm, textoConfirm = 'Salvar', textoCancel = 'Cancelar' }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-panel" role="dialog" aria-modal="true">
        <header class="modal-header"><h2>${titulo}</h2><button class="modal-close" aria-label="Fechar">×</button></header>
        <div class="modal-body"></div>
        <footer class="modal-footer">
          <button class="btn-secondary" data-action="cancel">${textoCancel}</button>
          <button class="btn-primary" data-action="confirm">${textoConfirm}</button>
        </footer>
      </div>`;
    const body = overlay.querySelector('.modal-body');
    if (typeof conteudo === 'string') body.innerHTML = conteudo;
    else body.appendChild(conteudo);
    document.body.appendChild(overlay);
    const close = (result) => { overlay.remove(); resolve(result); };
    overlay.querySelector('.modal-close').onclick = () => close(null);
    overlay.querySelector('[data-action="cancel"]').onclick = () => close(null);
    overlay.querySelector('[data-action="confirm"]').onclick = async () => {
      const out = onConfirm ? await onConfirm(body) : true;
      if (out !== false) close(out ?? true);
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
  });
}

// --- Confirm ---
export function confirmar(msg) {
  return modal({
    titulo: 'Confirmar',
    conteudo: `<p>${msg}</p>`,
    textoConfirm: 'Sim',
    textoCancel: 'Não',
  });
}

// --- Helpers ---
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

// --- Supabase call wrapper ---
export async function call(promise, container) {
  if (container) loading(container);
  const { data, error } = await promise;
  if (container) clearLoading(container);
  if (error) {
    console.error(error);
    toast(error.message ?? 'Erro inesperado', 'erro');
    return null;
  }
  return data;
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/ui.js
git commit -m "feat(lib): ui helpers (toast, modal, loading, call wrapper)"
```

---

## Task 6: `style.css` — tema + dark mode + componentes

**Files:**
- Create: `style.css`

- [ ] **Step 1: Escrever `style.css`**

```css
/* ========== Tokens ========== */
:root {
  --navy-900: #0a1a3a;
  --navy-700: #1a2f5c;
  --navy-500: #2d4373;
  --gold-500: #c9a961;
  --gold-300: #e0c98a;
  --bege-100: #f5f0e6;
  --branco: #ffffff;
  --bg: #fafaf7;
  --texto: #1a1a2e;
  --texto-suave: #5a5a6e;
  --erro: #c0392b;
  --sucesso: #27ae60;
  --whatsapp: #25d366;
  --borda: #e5e0d3;
  --sombra: 0 2px 8px rgba(10, 26, 58, 0.08);
  --serif: 'Playfair Display', Georgia, serif;
  --sans: 'Inter', system-ui, -apple-system, sans-serif;
}

[data-theme="dark"] {
  --navy-900: #050d1f;
  --navy-700: #0f1d3d;
  --navy-500: #1e2f54;
  --gold-500: #d4b878;
  --gold-300: #e8d4a0;
  --bege-100: #14213d;
  --branco: #0a1429;
  --bg: #050d1f;
  --texto: #e8e8f0;
  --texto-suave: #9999aa;
  --borda: #1e2f54;
  --sombra: 0 2px 12px rgba(0,0,0,0.5);
}

/* ========== Reset & base ========== */
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { height: 100%; }
body {
  font-family: var(--sans);
  color: var(--texto);
  background: var(--bg);
  font-size: 14px;
  line-height: 1.5;
}
h1, h2, h3, h4 { font-family: var(--serif); color: var(--texto); font-weight: 600; }
h1 { font-size: 28px; } h2 { font-size: 22px; } h3 { font-size: 18px; }
a { color: var(--gold-500); text-decoration: none; }
a:hover { color: var(--gold-300); }
button { font-family: inherit; cursor: pointer; border: none; }
input, select, textarea {
  font-family: inherit; font-size: 14px;
  padding: 8px 10px; border: 1px solid var(--borda);
  border-radius: 6px; background: var(--branco); color: var(--texto);
  width: 100%;
}
input:focus, select:focus, textarea:focus {
  outline: none; border-color: var(--gold-500);
  box-shadow: 0 0 0 3px rgba(201, 169, 97, 0.2);
}
label { display: block; font-size: 12px; color: var(--texto-suave); margin-bottom: 4px; font-weight: 500; }
.form-row { margin-bottom: 12px; }

/* ========== Shell layout ========== */
.app-shell { display: grid; grid-template-columns: 240px 1fr; height: 100vh; }
.app-shell.collapsed { grid-template-columns: 64px 1fr; }

.sidebar {
  background: var(--navy-900); color: var(--branco);
  display: flex; flex-direction: column;
  border-right: 1px solid var(--navy-700);
}
.sidebar-brand {
  padding: 20px 16px; font-family: var(--serif); font-size: 18px;
  color: var(--gold-500); border-bottom: 1px solid var(--navy-700);
  white-space: nowrap; overflow: hidden;
}
.collapsed .sidebar-brand { font-size: 0; }
.collapsed .sidebar-brand::before { content: 'KV'; font-size: 16px; }
.sidebar-nav { flex: 1; padding: 12px 0; }
.sidebar-item {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 16px; color: rgba(255,255,255,0.7);
  cursor: pointer; border-left: 3px solid transparent;
  text-decoration: none;
}
.sidebar-item:hover { background: var(--navy-700); color: var(--branco); }
.sidebar-item.active { background: var(--navy-700); color: var(--branco); border-left-color: var(--gold-500); }
.sidebar-item svg { width: 20px; height: 20px; flex-shrink: 0; }
.collapsed .sidebar-item span { display: none; }
.sidebar-toggle {
  padding: 12px 16px; background: transparent; color: var(--branco);
  text-align: left; border-top: 1px solid var(--navy-700);
}

.main { display: flex; flex-direction: column; overflow: hidden; }
.topbar {
  height: 56px; background: var(--branco); border-bottom: 1px solid var(--borda);
  display: flex; align-items: center; justify-content: space-between; padding: 0 20px;
}
.breadcrumb { color: var(--texto-suave); font-size: 13px; }
.topbar-actions { display: flex; gap: 12px; align-items: center; }
.theme-toggle, .logout-btn {
  background: transparent; color: var(--texto); padding: 6px 10px;
  border-radius: 6px; border: 1px solid var(--borda);
}
.theme-toggle:hover, .logout-btn:hover { background: var(--bege-100); }

#view-container { flex: 1; overflow: auto; padding: 24px; }

/* ========== Componentes ========== */
.btn-primary {
  background: var(--gold-500); color: var(--navy-900); font-weight: 600;
  padding: 8px 16px; border-radius: 6px; transition: background 0.15s;
}
.btn-primary:hover { background: var(--gold-300); }
.btn-secondary {
  background: transparent; color: var(--texto); border: 1px solid var(--borda);
  padding: 8px 16px; border-radius: 6px;
}
.btn-secondary:hover { background: var(--bege-100); }
.btn-danger { background: var(--erro); color: white; padding: 8px 16px; border-radius: 6px; }
.btn-wa { background: var(--whatsapp); color: white; padding: 6px 10px; border-radius: 6px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px; }
.btn-icon { background: transparent; padding: 4px; color: var(--texto-suave); }
.btn-icon:hover { color: var(--texto); }

.card {
  background: var(--branco); border: 1px solid var(--borda);
  border-radius: 8px; padding: 16px; box-shadow: var(--sombra);
}

.metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
.metric { background: var(--branco); padding: 18px; border-radius: 8px; border-left: 4px solid var(--gold-500); }
.metric-label { font-size: 12px; color: var(--texto-suave); text-transform: uppercase; letter-spacing: 0.5px; }
.metric-value { font-size: 28px; font-family: var(--serif); color: var(--navy-900); margin-top: 4px; }
[data-theme="dark"] .metric-value { color: var(--gold-300); }

table { width: 100%; border-collapse: collapse; background: var(--branco); border-radius: 8px; overflow: hidden; }
th { background: var(--navy-900); color: var(--branco); text-align: left; padding: 12px; font-weight: 500; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
td { padding: 12px; border-bottom: 1px solid var(--borda); }
tr:hover td { background: var(--bege-100); cursor: pointer; }

.tabs { display: flex; gap: 4px; border-bottom: 2px solid var(--borda); margin-bottom: 20px; }
.tab { padding: 10px 16px; background: transparent; color: var(--texto-suave); border-bottom: 2px solid transparent; margin-bottom: -2px; }
.tab.active { color: var(--gold-500); border-bottom-color: var(--gold-500); font-weight: 600; }

/* Kanban */
.kanban { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; height: calc(100vh - 160px); }
.kanban-col { background: var(--bege-100); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; overflow: hidden; }
[data-theme="dark"] .kanban-col { background: var(--navy-700); }
.kanban-col-head { font-family: var(--serif); font-size: 14px; color: var(--navy-900); margin-bottom: 12px; display: flex; justify-content: space-between; }
[data-theme="dark"] .kanban-col-head { color: var(--gold-300); }
.kanban-col-body { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.lead-card { background: var(--branco); padding: 12px; border-radius: 6px; border: 1px solid var(--borda); cursor: grab; box-shadow: var(--sombra); }
.lead-card:active { cursor: grabbing; }
.lead-card.dragging { opacity: 0.4; }
.lead-card-nome { font-weight: 600; margin-bottom: 4px; }
.lead-card-assunto { font-size: 12px; color: var(--texto-suave); margin-bottom: 8px; }
.lead-card-actions { display: flex; gap: 6px; }

/* Status badges */
.badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; }
.badge-ativo { background: rgba(39,174,96,0.15); color: var(--sucesso); }
.badge-arquivado { background: rgba(90,90,110,0.15); color: var(--texto-suave); }
.badge-suspenso { background: rgba(192,57,43,0.15); color: var(--erro); }
.badge-pago { background: rgba(39,174,96,0.15); color: var(--sucesso); }
.badge-pendente { background: rgba(192,57,43,0.15); color: var(--erro); }
.badge-fatal { background: var(--erro); color: white; animation: pulse 1.5s infinite; }
@keyframes pulse { 0%,100% {opacity:1;} 50% {opacity:0.6;} }

/* Toast */
.toast-container { position: fixed; top: 16px; right: 16px; z-index: 1000; display: flex; flex-direction: column; gap: 8px; }
.toast { padding: 12px 16px; background: var(--navy-900); color: white; border-radius: 6px; box-shadow: var(--sombra); transform: translateX(120%); transition: transform 0.3s; max-width: 360px; }
.toast.toast-show { transform: translateX(0); }
.toast-sucesso { background: var(--sucesso); }
.toast-erro { background: var(--erro); }

/* Modal */
.modal-overlay { position: fixed; inset: 0; background: rgba(10,26,58,0.6); display: flex; align-items: center; justify-content: center; z-index: 900; }
[data-theme="dark"] .modal-overlay { background: rgba(0,0,0,0.75); }
.modal-panel { background: var(--branco); border-radius: 10px; min-width: 480px; max-width: 90vw; max-height: 90vh; overflow: auto; box-shadow: var(--sombra); }
.modal-header { padding: 16px 20px; border-bottom: 1px solid var(--borda); display: flex; justify-content: space-between; align-items: center; }
.modal-close { background: transparent; font-size: 24px; color: var(--texto-suave); }
.modal-body { padding: 20px; }
.modal-footer { padding: 12px 20px; border-top: 1px solid var(--borda); display: flex; gap: 8px; justify-content: flex-end; }

/* Spinner */
.spinner-wrap { display: flex; justify-content: center; padding: 40px; }
.spinner { width: 32px; height: 32px; border: 3px solid var(--borda); border-top-color: var(--gold-500); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* Login */
.login-shell { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: var(--navy-900); }
.login-card { background: var(--branco); padding: 40px; border-radius: 10px; min-width: 380px; box-shadow: 0 10px 40px rgba(0,0,0,0.3); }
.login-brand { font-family: var(--serif); font-size: 24px; color: var(--gold-500); text-align: center; margin-bottom: 8px; }
.login-sub { text-align: center; color: var(--texto-suave); margin-bottom: 24px; font-size: 13px; }

/* Cliente externo */
.cliente-shell { max-width: 900px; margin: 0 auto; padding: 40px 20px; }
.cliente-header { background: var(--navy-900); color: var(--branco); padding: 32px; border-radius: 10px; border-top: 4px solid var(--gold-500); margin-bottom: 24px; }
.cliente-header h1 { color: var(--gold-300); }
.cliente-header .cliente-cpf { color: rgba(255,255,255,0.7); font-size: 13px; margin-top: 4px; }
.cliente-section { background: var(--branco); padding: 24px; border-radius: 10px; margin-bottom: 16px; box-shadow: var(--sombra); }
.cliente-section h2 { color: var(--navy-900); border-bottom: 2px solid var(--gold-500); padding-bottom: 8px; margin-bottom: 16px; font-size: 18px; }
.cliente-empty { color: var(--texto-suave); font-style: italic; }
.cliente-item { padding: 12px 0; border-bottom: 1px solid var(--borda); }
.cliente-item:last-child { border-bottom: none; }
.cliente-item:hover { background: var(--bege-100); cursor: pointer; padding-left: 8px; transition: padding 0.15s; }

/* Responsive */
@media (max-width: 768px) {
  .app-shell { grid-template-columns: 1fr; }
  .sidebar { display: none; }
  .metrics { grid-template-columns: repeat(2, 1fr); }
  .kanban { grid-template-columns: 1fr; height: auto; }
}
```

- [ ] **Step 2: Verificação manual**

Crie um `index.html` mínimo temporário com `<link rel="stylesheet" href="style.css">` e algumas classes (.card, .btn-primary, .metric) para conferir visualmente o tema claro e escuro.

- [ ] **Step 3: Commit**

```bash
git add style.css
git commit -m "feat(css): tema corporativo, dark mode e componentes"
```

---

## Task 7: `auth.js` + `login.html`

**Files:**
- Create: `auth.js`
- Create: `login.html`

- [ ] **Step 1: Escrever `auth.js`**

```js
// auth.js
import { supabase } from './supabase-config.js';

export async function signIn(email, senha) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  return { data, error };
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = 'login.html';
}

export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

export async function requireAuth() {
  const session = await getSession();
  if (!session) {
    window.location.href = 'login.html';
    return null;
  }
  return session;
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && !location.pathname.endsWith('login.html') && !location.pathname.endsWith('cliente.html')) {
    window.location.href = 'login.html';
  }
});
```

- [ ] **Step 2: Escrever `login.html`**

```html
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Login — Kelly Viana Advocacia</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Playfair+Display:wght@600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="login-shell">
    <form class="login-card" id="login-form">
      <div class="login-brand">Kelly Viana Advocacia</div>
      <div class="login-sub">Painel de gestão</div>
      <div class="form-row">
        <label for="email">E-mail</label>
        <input id="email" type="email" required autocomplete="email" />
      </div>
      <div class="form-row">
        <label for="senha">Senha</label>
        <input id="senha" type="password" required autocomplete="current-password" />
      </div>
      <button class="btn-primary" type="submit" style="width:100%;margin-top:8px;">Entrar</button>
      <p id="login-error" style="color:var(--erro);margin-top:12px;font-size:13px;text-align:center;"></p>
    </form>
  </div>
  <script type="module">
    import { signIn, getSession } from './auth.js';
    (async () => {
      const s = await getSession();
      if (s) location.href = 'index.html';
    })();
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const senha = document.getElementById('senha').value;
      const errBox = document.getElementById('login-error');
      errBox.textContent = '';
      const { error } = await signIn(email, senha);
      if (error) { errBox.textContent = error.message; return; }
      location.href = 'index.html';
    });
  </script>
</body>
</html>
```

- [ ] **Step 3: Verificação manual**

1. Editar `supabase-config.js` com URL+anon key reais.
2. Em Supabase Dashboard → Authentication → Users → criar um usuário (email + senha).
3. `npm run serve` e abrir `http://localhost:5173/login.html`.
4. Logar — deve redirecionar para `index.html` (que ainda não existe; 404 ok).
5. Voltar a `login.html` — deve auto-redirecionar para `index.html` (sessão persistida).

- [ ] **Step 4: Commit**

```bash
git add auth.js login.html
git commit -m "feat(auth): login com Supabase Auth"
```

---

## Task 8: `index.html` shell + `app.js` router

**Files:**
- Create: `index.html`
- Create: `app.js`
- Create: `tests/router.test.js`

- [ ] **Step 1: Escrever testes do parser de hash**

```js
// tests/router.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash } from '../app.js';

test('parseHash retorna dashboard como default', () => {
  assert.deepEqual(parseHash(''), { module: 'dashboard', params: {} });
  assert.deepEqual(parseHash('#'), { module: 'dashboard', params: {} });
});

test('parseHash extrai módulo sem params', () => {
  assert.deepEqual(parseHash('#crm'), { module: 'crm', params: {} });
});

test('parseHash extrai id', () => {
  assert.deepEqual(parseHash('#clientes/abc-123'), { module: 'clientes', params: { id: 'abc-123' } });
});

test('parseHash trata processos/:id', () => {
  assert.deepEqual(parseHash('#processos/xyz'), { module: 'processos-detalhe', params: { id: 'xyz' } });
});
```

- [ ] **Step 2: Rodar — falha (módulo não existe)**

```bash
npm test
```

- [ ] **Step 3: Escrever `app.js`**

```js
// app.js
import { requireAuth, signOut } from './auth.js';

const MODULES = {
  dashboard: () => import('./modules/dashboard.js'),
  crm: () => import('./modules/crm.js'),
  clientes: () => import('./modules/clientes.js'),
  processos: () => import('./modules/processos.js'),
  'processos-detalhe': () => import('./modules/processo-detalhe.js'),
  prazos: () => import('./modules/prazos.js'),
  financeiro: () => import('./modules/financeiro.js'),
};

export function parseHash(hash) {
  const clean = (hash || '').replace(/^#/, '');
  if (!clean) return { module: 'dashboard', params: {} };
  const [mod, id] = clean.split('/');
  // #clientes/:id → clientes; #processos/:id → processos-detalhe
  if (mod === 'processos' && id) return { module: 'processos-detalhe', params: { id } };
  if (id) return { module: mod, params: { id } };
  return { module: mod, params: {} };
}

async function route() {
  const { module, params } = parseHash(location.hash);
  const loader = MODULES[module];
  const container = document.getElementById('view-container');
  if (!loader) { container.innerHTML = '<p>Página não encontrada.</p>'; return; }
  highlightSidebar(module, params);
  setBreadcrumb(module, params);
  try {
    const mod = await loader();
    await mod.render(container, params);
  } catch (e) {
    console.error(e);
    container.innerHTML = `<p style="color:var(--erro)">Erro carregando módulo: ${e.message}</p>`;
  }
}

function highlightSidebar(module) {
  document.querySelectorAll('.sidebar-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.module === module || (module === 'processos-detalhe' && el.dataset.module === 'processos'));
  });
}

function setBreadcrumb(module, params) {
  const map = { dashboard: 'Dashboard', crm: 'CRM de Leads', clientes: 'Clientes', processos: 'Processos', 'processos-detalhe': 'Detalhe do Processo', prazos: 'Prazos & Audiências', financeiro: 'Financeiro' };
  document.getElementById('breadcrumb').textContent = map[module] ?? '';
}

function initTheme() {
  const saved = localStorage.getItem('tema') || 'light';
  document.documentElement.dataset.theme = saved;
  document.getElementById('theme-toggle').textContent = saved === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
  const atual = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = atual;
  localStorage.setItem('tema', atual);
  document.getElementById('theme-toggle').textContent = atual === 'dark' ? '☀️' : '🌙';
}
function initSidebar() {
  const collapsed = localStorage.getItem('sidebar-collapsed') === '1';
  document.querySelector('.app-shell').classList.toggle('collapsed', collapsed);
}
function toggleSidebar() {
  const shell = document.querySelector('.app-shell');
  shell.classList.toggle('collapsed');
  localStorage.setItem('sidebar-collapsed', shell.classList.contains('collapsed') ? '1' : '0');
}

async function init() {
  if (!await requireAuth()) return;
  initTheme();
  initSidebar();
  document.getElementById('theme-toggle').onclick = toggleTheme;
  document.getElementById('sidebar-toggle').onclick = toggleSidebar;
  document.getElementById('logout-btn').onclick = signOut;
  window.addEventListener('hashchange', route);
  await route();
}

// só roda no browser; em testes só importamos parseHash
if (typeof document !== 'undefined' && document.getElementById('view-container')) {
  init();
}
```

- [ ] **Step 4: Rodar testes — verde**

```bash
npm test
```

- [ ] **Step 5: Escrever `index.html`**

```html
<!doctype html>
<html lang="pt-BR" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Painel — Kelly Viana Advocacia</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Playfair+Display:wght@600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand">Kelly Viana</div>
      <nav class="sidebar-nav">
        <a class="sidebar-item" data-module="dashboard" href="#dashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>
          <span>Dashboard</span>
        </a>
        <a class="sidebar-item" data-module="crm" href="#crm">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="6" height="18"/><rect x="10" y="3" width="6" height="12"/><rect x="17" y="3" width="4" height="8"/></svg>
          <span>CRM Leads</span>
        </a>
        <a class="sidebar-item" data-module="clientes" href="#clientes">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          <span>Clientes</span>
        </a>
        <a class="sidebar-item" data-module="processos" href="#processos">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          <span>Processos</span>
        </a>
        <a class="sidebar-item" data-module="prazos" href="#prazos">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span>Prazos</span>
        </a>
        <a class="sidebar-item" data-module="financeiro" href="#financeiro">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <span>Financeiro</span>
        </a>
      </nav>
      <button class="sidebar-toggle" id="sidebar-toggle">⇔ Recolher</button>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="breadcrumb" id="breadcrumb">Dashboard</div>
        <div class="topbar-actions">
          <button class="theme-toggle" id="theme-toggle" title="Alternar tema">🌙</button>
          <button class="logout-btn" id="logout-btn" title="Sair">Sair</button>
        </div>
      </header>
      <main id="view-container"></main>
    </div>
  </div>
  <script type="module" src="app.js"></script>
</body>
</html>
```

- [ ] **Step 6: Verificação manual**

1. Abrir `index.html` (autenticado). Sidebar aparece, topbar funciona, recolher/expandir sidebar persiste, toggle de tema persiste.
2. Clicar em cada item — `#hash` muda, breadcrumb atualiza, item da sidebar fica `.active`. Container mostra "Erro carregando módulo: ..." (módulos ainda não existem — esperado).

- [ ] **Step 7: Commit**

```bash
git add index.html app.js tests/router.test.js
git commit -m "feat: shell do painel, router por hash e topbar"
```

---

## Task 9: `modules/dashboard.js`

**Files:**
- Create: `modules/dashboard.js`

- [ ] **Step 1: Implementar**

```js
// modules/dashboard.js
import { supabase } from '../supabase-config.js';
import { call } from '../lib/ui.js';
import { money, data as fmtData } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';

  const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0,0,0,0);
  const fimSemana = new Date(); fimSemana.setDate(fimSemana.getDate() + 7);
  const em48h = new Date(); em48h.setHours(em48h.getHours() + 48);
  const agora = new Date().toISOString();

  const [procAtivos, prazosSemana, leads, faturado, alertas] = await Promise.all([
    supabase.from('processos').select('id', { count: 'exact', head: true }).eq('status', 'ativo'),
    supabase.from('prazos_audiencias').select('id', { count: 'exact', head: true }).eq('concluido', false).gte('data_hora', agora).lte('data_hora', fimSemana.toISOString()),
    supabase.from('leads_crm').select('id', { count: 'exact', head: true }).neq('etapa', 'contrato_fechado'),
    supabase.from('financeiro').select('valor').eq('pago', true).gte('data_pagamento', inicioMes.toISOString().slice(0,10)),
    supabase.from('prazos_audiencias').select('id, tipo, descricao, data_hora, fatal, processo_id, processos!inner(numero_processo, clientes!inner(nome))').eq('concluido', false).or(`fatal.eq.true,data_hora.lte.${em48h.toISOString()}`).order('data_hora', { ascending: true }).limit(20),
  ]);

  const total = (faturado.data ?? []).reduce((s, r) => s + Number(r.valor), 0);

  container.innerHTML = `
    <h1 style="margin-bottom:20px;">Dashboard</h1>
    <div class="metrics">
      <div class="metric"><div class="metric-label">Processos ativos</div><div class="metric-value">${procAtivos.count ?? 0}</div></div>
      <div class="metric"><div class="metric-label">Prazos esta semana</div><div class="metric-value">${prazosSemana.count ?? 0}</div></div>
      <div class="metric"><div class="metric-label">Leads na esteira</div><div class="metric-value">${leads.count ?? 0}</div></div>
      <div class="metric"><div class="metric-label">Faturado no mês</div><div class="metric-value">${money(total)}</div></div>
    </div>
    <div class="card">
      <h2 style="margin-bottom:12px;">⚠ Alertas urgentes</h2>
      ${(alertas.data ?? []).length === 0 ? '<p style="color:var(--texto-suave)">Nenhum alerta no momento.</p>' :
        '<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Quando</th><th>Cliente</th><th>Processo</th></tr></thead><tbody>' +
        alertas.data.map(a => `<tr onclick="location.hash='#processos/${a.processo_id}'">
          <td>${a.fatal ? '<span class="badge badge-fatal">FATAL</span>' : a.tipo}</td>
          <td>${a.descricao ?? ''}</td>
          <td>${fmtData(a.data_hora)}</td>
          <td>${a.processos?.clientes?.nome ?? ''}</td>
          <td>${a.processos?.numero_processo ?? ''}</td>
        </tr>`).join('') + '</tbody></table>'}
    </div>
  `;
}
```

- [ ] **Step 2: Verificação manual**

Abrir `#dashboard`: 4 cards de métrica preenchidos com zeros ou números reais. Tabela de alertas vazia ou com itens.

- [ ] **Step 3: Commit**

```bash
git add modules/dashboard.js
git commit -m "feat(dashboard): metricas e alertas urgentes"
```

---

## Task 10: `modules/crm.js` (Kanban com drag-drop)

**Files:**
- Create: `modules/crm.js`

- [ ] **Step 1: Implementar**

```js
// modules/crm.js
import { supabase } from '../supabase-config.js';
import { call, modal, toast, el } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink } from '../lib/format.js';

const ETAPAS = [
  { key: 'novo_contato', label: 'Novo Contato' },
  { key: 'reuniao_agendada', label: 'Reunião Agendada' },
  { key: 'proposta_enviada', label: 'Proposta Enviada' },
  { key: 'aguardando_documentacao', label: 'Aguardando Documentação' },
  { key: 'contrato_fechado', label: 'Contrato Fechado' },
];

export async function render(container) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const leads = await call(
    supabase.from('leads_crm').select('*').order('etapa').order('posicao')
  );
  if (!leads) return;
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>CRM de Leads</h1>
      <button class="btn-primary" id="btn-novo-lead">+ Novo lead</button>
    </header>
    <div class="kanban" id="kanban"></div>`;
  const kanban = container.querySelector('#kanban');
  for (const etapa of ETAPAS) {
    const leadsEtapa = leads.filter(l => l.etapa === etapa.key);
    const col = el('div', { class: 'kanban-col', dataset: { etapa: etapa.key } });
    col.innerHTML = `<div class="kanban-col-head"><span>${etapa.label}</span><span>${leadsEtapa.length}</span></div>`;
    const body = el('div', { class: 'kanban-col-body' });
    leadsEtapa.forEach(lead => body.appendChild(makeCard(lead, container)));
    col.appendChild(body);
    attachDropZone(col, body);
    kanban.appendChild(col);
  }
  container.querySelector('#btn-novo-lead').onclick = () => openLeadModal(null, container);
}

function makeCard(lead, container) {
  const wa = lead.telefone
    ? `<a class="btn-wa" href="${whatsappLink(lead.telefone, `Olá ${lead.nome}, sobre ${lead.assunto ?? ''}`)}" target="_blank">WhatsApp</a>`
    : '';
  const card = el('div', { class: 'lead-card', draggable: 'true', dataset: { id: lead.id } });
  card.innerHTML = `
    <div class="lead-card-nome">${escapeHtml(lead.nome)}</div>
    <div class="lead-card-assunto">${escapeHtml(lead.assunto ?? '')}</div>
    <div class="lead-card-assunto">${fmtTel(lead.telefone)}</div>
    <div class="lead-card-actions">
      ${wa}
      <button class="btn-icon" data-action="editar" title="Editar">✏️</button>
      <button class="btn-icon" data-action="converter" title="Converter em cliente">→</button>
    </div>`;
  card.addEventListener('dragstart', (e) => {
    card.classList.add('dragging');
    e.dataTransfer.setData('text/plain', lead.id);
    e.dataTransfer.effectAllowed = 'move';
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.querySelector('[data-action="editar"]').onclick = () => openLeadModal(lead, container);
  card.querySelector('[data-action="converter"]').onclick = () => converterEmCliente(lead, container);
  return card;
}

function attachDropZone(col, body) {
  col.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
  col.addEventListener('drop', async (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    const card = document.querySelector(`.lead-card[data-id="${id}"]`);
    if (!card) return;
    const novaEtapa = col.dataset.etapa;
    body.appendChild(card);
    const posicao = Array.from(body.children).indexOf(card);
    const { error } = await supabase.from('leads_crm').update({ etapa: novaEtapa, posicao }).eq('id', id);
    if (error) { toast(error.message, 'erro'); render(document.getElementById('view-container')); }
  });
}

async function openLeadModal(lead, container) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome</label><input id="m-nome" value="${escapeAttr(lead?.nome ?? '')}" required></div>
    <div class="form-row"><label>Telefone</label><input id="m-tel" value="${escapeAttr(lead?.telefone ?? '')}"></div>
    <div class="form-row"><label>Assunto</label><textarea id="m-assunto" rows="3">${escapeHtml(lead?.assunto ?? '')}</textarea></div>
    <div class="form-row"><label>Etapa</label><select id="m-etapa">${ETAPAS.map(e => `<option value="${e.key}" ${e.key === (lead?.etapa ?? 'novo_contato') ? 'selected' : ''}>${e.label}</option>`).join('')}</select></div>`;
  const ok = await modal({
    titulo: lead ? 'Editar lead' : 'Novo lead',
    conteudo: form,
    onConfirm: async (body) => {
      const payload = {
        nome: body.querySelector('#m-nome').value.trim(),
        telefone: body.querySelector('#m-tel').value.trim() || null,
        assunto: body.querySelector('#m-assunto').value.trim() || null,
        etapa: body.querySelector('#m-etapa').value,
      };
      if (!payload.nome) { toast('Nome obrigatório', 'erro'); return false; }
      const q = lead
        ? supabase.from('leads_crm').update(payload).eq('id', lead.id)
        : supabase.from('leads_crm').insert(payload);
      const { error } = await q;
      if (error) { toast(error.message, 'erro'); return false; }
      toast(lead ? 'Lead atualizado' : 'Lead criado', 'sucesso');
      return true;
    },
  });
  if (ok) render(container);
}

async function converterEmCliente(lead, container) {
  const { data: cli, error } = await supabase.from('clientes').insert({
    nome: lead.nome, telefone: lead.telefone, observacoes: lead.assunto,
  }).select().single();
  if (error) { toast(error.message, 'erro'); return; }
  await supabase.from('leads_crm').update({ cliente_id: cli.id, etapa: 'contrato_fechado' }).eq('id', lead.id);
  toast('Convertido em cliente', 'sucesso');
  render(container);
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }
```

- [ ] **Step 2: Verificação manual**

1. Abrir `#crm` → 5 colunas vazias.
2. "+ Novo lead" → cadastrar 2 leads em "Novo Contato".
3. Arrastar um lead para outra coluna — persiste após reload.
4. Botão WhatsApp abre `wa.me/55...` em nova aba.
5. Botão "→" converte em cliente; lead some das outras colunas e aparece em "Contrato Fechado".

- [ ] **Step 3: Commit**

```bash
git add modules/crm.js
git commit -m "feat(crm): kanban de leads com drag-drop e whatsapp"
```

---

## Task 11: `modules/clientes.js` (lista + perfil 360° com 6 abas)

**Files:**
- Create: `modules/clientes.js`

- [ ] **Step 1: Implementar**

```js
// modules/clientes.js
import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { telefone as fmtTel, whatsappLink, money, data as fmtData } from '../lib/format.js';

export async function render(container, params = {}) {
  if (params.id) return renderPerfil(container, params.id);
  return renderLista(container);
}

async function renderLista(container) {
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>Clientes</h1>
      <button class="btn-primary" id="btn-novo">+ Novo cliente</button>
    </header>
    <div class="form-row"><input id="busca" placeholder="Buscar por nome ou CPF/CNPJ..."></div>
    <div id="tabela-wrap"><div class="spinner-wrap"><div class="spinner"></div></div></div>`;
  const wrap = container.querySelector('#tabela-wrap');
  const carregar = async (filtro = '') => {
    let q = supabase.from('clientes').select('id, nome, cpf_cnpj, telefone, email').order('nome');
    if (filtro) q = q.or(`nome.ilike.%${filtro}%,cpf_cnpj.ilike.%${filtro}%`);
    const lista = await call(q);
    if (!lista) return;
    wrap.innerHTML = lista.length === 0
      ? '<p style="color:var(--texto-suave)">Nenhum cliente.</p>'
      : `<table><thead><tr><th>Nome</th><th>CPF/CNPJ</th><th>Telefone</th><th>E-mail</th></tr></thead>
         <tbody>${lista.map(c => `<tr onclick="location.hash='#clientes/${c.id}'">
           <td>${escapeHtml(c.nome)}</td>
           <td>${escapeHtml(c.cpf_cnpj ?? '')}</td>
           <td>${fmtTel(c.telefone)}</td>
           <td>${escapeHtml(c.email ?? '')}</td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  let timer;
  container.querySelector('#busca').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => carregar(e.target.value.trim()), 250); };
  container.querySelector('#btn-novo').onclick = () => openClienteModal(null, () => renderLista(container));
}

async function renderPerfil(container, id) {
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const cli = await call(supabase.from('clientes').select('*').eq('id', id).single());
  if (!cli) return;
  container.innerHTML = `
    <header style="margin-bottom:16px;">
      <a href="#clientes" style="font-size:13px;">← Voltar para clientes</a>
      <h1 style="margin-top:8px;">${escapeHtml(cli.nome)}</h1>
      <p style="color:var(--texto-suave);font-size:13px;">${escapeHtml(cli.cpf_cnpj ?? '')} · ${fmtTel(cli.telefone)} · ${escapeHtml(cli.email ?? '')}</p>
    </header>
    <div class="tabs">
      <button class="tab active" data-tab="dados">Dados</button>
      <button class="tab" data-tab="processos">Processos</button>
      <button class="tab" data-tab="prazos">Prazos</button>
      <button class="tab" data-tab="financeiro">Financeiro</button>
      <button class="tab" data-tab="documentos">Documentos gerais</button>
      <button class="tab" data-tab="acesso">Acesso externo</button>
    </div>
    <div id="tab-body"></div>`;
  const body = container.querySelector('#tab-body');
  const renderers = {
    dados: () => tabDados(body, cli, () => renderPerfil(container, id)),
    processos: () => tabProcessos(body, cli),
    prazos: () => tabPrazos(body, cli),
    financeiro: () => tabFinanceiro(body, cli),
    documentos: () => tabDocumentos(body, cli),
    acesso: () => tabAcesso(body, cli, () => renderPerfil(container, id)),
  };
  container.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    container.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    renderers[t.dataset.tab]();
  });
  renderers.dados();
}

function tabDados(body, cli, reload) {
  body.innerHTML = `
    <div class="card">
      <div class="form-row"><label>Nome</label><input id="f-nome" value="${escapeAttr(cli.nome)}"></div>
      <div class="form-row"><label>CPF/CNPJ</label><input id="f-cpf" value="${escapeAttr(cli.cpf_cnpj ?? '')}"></div>
      <div class="form-row"><label>Telefone</label><input id="f-tel" value="${escapeAttr(cli.telefone ?? '')}"></div>
      <div class="form-row"><label>E-mail</label><input id="f-email" value="${escapeAttr(cli.email ?? '')}"></div>
      <div class="form-row"><label>Endereço</label><input id="f-end" value="${escapeAttr(cli.endereco ?? '')}"></div>
      <div class="form-row"><label>Observações</label><textarea id="f-obs" rows="4">${escapeHtml(cli.observacoes ?? '')}</textarea></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        ${cli.telefone ? `<a class="btn-wa" href="${whatsappLink(cli.telefone, `Olá ${cli.nome}`)}" target="_blank">WhatsApp</a>` : ''}
        <button class="btn-primary" id="btn-salvar">Salvar</button>
      </div>
    </div>`;
  body.querySelector('#btn-salvar').onclick = async () => {
    const payload = {
      nome: body.querySelector('#f-nome').value.trim(),
      cpf_cnpj: body.querySelector('#f-cpf').value.trim() || null,
      telefone: body.querySelector('#f-tel').value.trim() || null,
      email: body.querySelector('#f-email').value.trim() || null,
      endereco: body.querySelector('#f-end').value.trim() || null,
      observacoes: body.querySelector('#f-obs').value.trim() || null,
    };
    const { error } = await supabase.from('clientes').update(payload).eq('id', cli.id);
    if (error) toast(error.message, 'erro'); else { toast('Salvo', 'sucesso'); reload(); }
  };
}

async function tabProcessos(body, cli) {
  body.innerHTML = `
    <div style="margin-bottom:12px;display:flex;gap:8px;">
      <input id="filtro-proc" placeholder="Filtrar por número, vara, área..." style="flex:1;">
      <button class="btn-primary" id="btn-novo-proc">+ Novo processo</button>
    </div>
    <div id="lista-proc"></div>`;
  const lista = body.querySelector('#lista-proc');
  const carregar = async (filtro = '') => {
    const procs = await call(supabase.from('processos').select('*').eq('cliente_id', cli.id).order('created_at', { ascending: false }));
    if (!procs) return;
    const filtrados = filtro ? procs.filter(p => `${p.numero_processo} ${p.vara} ${p.area}`.toLowerCase().includes(filtro.toLowerCase())) : procs;
    lista.innerHTML = filtrados.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum processo.</p>'
      : `<table><thead><tr><th>Número</th><th>Vara</th><th>Área</th><th>Status</th></tr></thead>
         <tbody>${filtrados.map(p => `<tr onclick="location.hash='#processos/${p.id}'">
           <td>${escapeHtml(p.numero_processo ?? '')}</td><td>${escapeHtml(p.vara ?? '')}</td>
           <td>${escapeHtml(p.area ?? '')}</td><td><span class="badge badge-${p.status}">${p.status}</span></td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  body.querySelector('#filtro-proc').oninput = (e) => carregar(e.target.value);
  body.querySelector('#btn-novo-proc').onclick = () => openProcessoModal(null, cli.id, carregar);
}

async function tabPrazos(body, cli) {
  body.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const prazos = await call(supabase.from('prazos_audiencias').select('*, processos!inner(numero_processo, cliente_id)').eq('processos.cliente_id', cli.id).order('data_hora'));
  if (!prazos) return;
  body.innerHTML = prazos.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum prazo.</p>'
    : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Processo</th><th>Status</th></tr></thead>
       <tbody>${prazos.map(p => `<tr>
         <td>${p.fatal ? '<span class="badge badge-fatal">FATAL</span> ' : ''}${p.tipo}</td>
         <td>${escapeHtml(p.descricao ?? '')}</td>
         <td>${fmtData(p.data_hora)}</td>
         <td>${escapeHtml(p.processos?.numero_processo ?? '')}</td>
         <td>${p.concluido ? '<span class="badge badge-pago">Concluído</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
       </tr>`).join('')}</tbody></table>`;
}

async function tabFinanceiro(body, cli) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo-fin">+ Novo lançamento</button>
    </div>
    <div id="lista-fin"></div>`;
  const lista = body.querySelector('#lista-fin');
  const carregar = async () => {
    const fin = await call(supabase.from('financeiro').select('*').eq('cliente_id', cli.id).order('vencimento', { ascending: false }));
    if (!fin) return;
    const totalRec = fin.filter(f => f.pago).reduce((s,f) => s + Number(f.valor), 0);
    const totalPend = fin.filter(f => !f.pago).reduce((s,f) => s + Number(f.valor), 0);
    lista.innerHTML = `
      <div style="display:flex;gap:16px;margin-bottom:12px;">
        <div class="metric" style="flex:1;"><div class="metric-label">Recebido</div><div class="metric-value">${money(totalRec)}</div></div>
        <div class="metric" style="flex:1;"><div class="metric-label">A receber</div><div class="metric-value">${money(totalPend)}</div></div>
      </div>
      ${fin.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum lançamento.</p>'
        : `<table><thead><tr><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
           <tbody>${fin.map(f => `<tr>
             <td>${escapeHtml(f.descricao ?? '')}</td>
             <td>${money(f.valor)}</td>
             <td>${f.vencimento ?? ''}</td>
             <td>${f.pago ? '<span class="badge badge-pago">Pago</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
             <td><button class="btn-icon" data-toggle="${f.id}" data-pago="${f.pago}">${f.pago ? 'Marcar pendente' : 'Marcar pago'}</button></td>
           </tr>`).join('')}</tbody></table>`}`;
    lista.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
      const pago = b.dataset.pago !== 'true';
      const payload = pago ? { pago: true, data_pagamento: new Date().toISOString().slice(0,10) } : { pago: false, data_pagamento: null };
      const { error } = await supabase.from('financeiro').update(payload).eq('id', b.dataset.toggle);
      if (error) toast(error.message, 'erro'); else carregar();
    });
  };
  await carregar();
  body.querySelector('#btn-novo-fin').onclick = () => openFinModal(cli.id, carregar);
}

async function tabDocumentos(body, cli) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo-doc">+ Novo documento geral</button>
    </div>
    <div id="lista-doc"></div>`;
  const lista = body.querySelector('#lista-doc');
  const carregar = async () => {
    const docs = await call(supabase.from('documentos').select('*').eq('cliente_id', cli.id).is('processo_id', null).order('created_at', { ascending: false }));
    if (!docs) return;
    lista.innerHTML = docs.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum documento geral.</p>'
      : `<table><thead><tr><th>Nome</th><th>Tipo</th><th>Link</th><th>Visível</th></tr></thead>
         <tbody>${docs.map(d => `<tr>
           <td>${escapeHtml(d.nome)}</td><td>${escapeHtml(d.tipo ?? '')}</td>
           <td><a href="${d.url}" target="_blank">Abrir ↗</a></td>
           <td>${d.visivel_cliente ? '✅' : '—'}</td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  body.querySelector('#btn-novo-doc').onclick = () => openDocModal(cli.id, null, carregar);
}

function tabAcesso(body, cli, reload) {
  const link = `${location.origin}${location.pathname.replace(/index\.html?$/, '')}cliente.html?id=${cli.token_consulta}`;
  body.innerHTML = `
    <div class="card">
      <p style="margin-bottom:12px;">Link público de consulta para o cliente:</p>
      <div style="display:flex;gap:8px;">
        <input value="${link}" readonly id="f-link">
        <button class="btn-primary" id="btn-copiar">Copiar</button>
      </div>
      <p style="margin-top:16px;color:var(--texto-suave);font-size:13px;">Apenas itens marcados como "visível para cliente" aparecerão.</p>
      <button class="btn-secondary" id="btn-regen" style="margin-top:12px;">Regenerar token</button>
    </div>`;
  body.querySelector('#btn-copiar').onclick = () => {
    navigator.clipboard.writeText(link);
    toast('Link copiado', 'sucesso');
  };
  body.querySelector('#btn-regen').onclick = async () => {
    if (!await confirmar('Regenerar invalida o link atual. Continuar?')) return;
    const novo = crypto.randomUUID();
    const { error } = await supabase.from('clientes').update({ token_consulta: novo }).eq('id', cli.id);
    if (error) toast(error.message, 'erro'); else { toast('Token regenerado', 'sucesso'); reload(); }
  };
}

// --- Modais auxiliares ---
async function openClienteModal(_lead, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="c-nome" required></div>
    <div class="form-row"><label>CPF/CNPJ</label><input id="c-cpf"></div>
    <div class="form-row"><label>Telefone</label><input id="c-tel"></div>
    <div class="form-row"><label>E-mail</label><input id="c-email"></div>`;
  await modal({
    titulo: 'Novo cliente', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#c-nome').value.trim();
      if (!nome) { toast('Nome obrigatório', 'erro'); return false; }
      const { error } = await supabase.from('clientes').insert({
        nome,
        cpf_cnpj: b.querySelector('#c-cpf').value.trim() || null,
        telefone: b.querySelector('#c-tel').value.trim() || null,
        email: b.querySelector('#c-email').value.trim() || null,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Cliente criado', 'sucesso'); reload(); return true;
    },
  });
}

async function openProcessoModal(_proc, clienteId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Número do processo</label><input id="p-num"></div>
    <div class="form-row"><label>Vara</label><input id="p-vara"></div>
    <div class="form-row"><label>Comarca</label><input id="p-com"></div>
    <div class="form-row"><label>Área</label><input id="p-area" placeholder="cível, trabalhista, criminal..."></div>
    <div class="form-row"><label>Status</label><select id="p-status"><option value="ativo">Ativo</option><option value="arquivado">Arquivado</option><option value="suspenso">Suspenso</option></select></div>
    <div class="form-row"><label>Objeto</label><textarea id="p-obj" rows="3"></textarea></div>
    <div class="form-row"><label><input type="checkbox" id="p-vis"> Visível para o cliente</label></div>`;
  await modal({
    titulo: 'Novo processo', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const { error } = await supabase.from('processos').insert({
        cliente_id: clienteId,
        numero_processo: b.querySelector('#p-num').value.trim() || null,
        vara: b.querySelector('#p-vara').value.trim() || null,
        comarca: b.querySelector('#p-com').value.trim() || null,
        area: b.querySelector('#p-area').value.trim() || null,
        status: b.querySelector('#p-status').value,
        objeto: b.querySelector('#p-obj').value.trim() || null,
        visivel_cliente: b.querySelector('#p-vis').checked,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Processo criado', 'sucesso'); reload(); return true;
    },
  });
}

async function openFinModal(clienteId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Descrição</label><input id="ff-desc"></div>
    <div class="form-row"><label>Valor (R$)</label><input id="ff-val" type="number" step="0.01" required></div>
    <div class="form-row"><label>Vencimento</label><input id="ff-venc" type="date"></div>
    <div class="form-row"><label>Forma de pagamento</label><input id="ff-forma"></div>
    <div class="form-row"><label><input type="checkbox" id="ff-pago"> Já pago</label></div>`;
  await modal({
    titulo: 'Novo lançamento', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const valor = parseFloat(b.querySelector('#ff-val').value);
      if (!valor) { toast('Valor obrigatório', 'erro'); return false; }
      const pago = b.querySelector('#ff-pago').checked;
      const { error } = await supabase.from('financeiro').insert({
        cliente_id: clienteId, descricao: b.querySelector('#ff-desc').value.trim() || null,
        valor, vencimento: b.querySelector('#ff-venc').value || null,
        forma_pagamento: b.querySelector('#ff-forma').value.trim() || null,
        pago, data_pagamento: pago ? new Date().toISOString().slice(0,10) : null,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Lançamento criado', 'sucesso'); reload(); return true;
    },
  });
}

async function openDocModal(clienteId, processoId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Nome*</label><input id="d-nome" required></div>
    <div class="form-row"><label>URL*</label><input id="d-url" required placeholder="https://drive.google.com/..."></div>
    <div class="form-row"><label>Tipo</label><input id="d-tipo" placeholder="contrato, RG, petição..."></div>
    <div class="form-row"><label><input type="checkbox" id="d-vis"> Visível para o cliente</label></div>`;
  await modal({
    titulo: 'Novo documento', conteudo: form, textoConfirm: 'Adicionar',
    onConfirm: async (b) => {
      const nome = b.querySelector('#d-nome').value.trim();
      const url = b.querySelector('#d-url').value.trim();
      if (!nome || !url) { toast('Nome e URL obrigatórios', 'erro'); return false; }
      const { error } = await supabase.from('documentos').insert({
        cliente_id: clienteId, processo_id: processoId, nome, url,
        tipo: b.querySelector('#d-tipo').value.trim() || null,
        visivel_cliente: b.querySelector('#d-vis').checked,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      toast('Documento adicionado', 'sucesso'); reload(); return true;
    },
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function escapeAttr(s) { return escapeHtml(s).replace(/'/g, '&#39;'); }

export { openDocModal, openProcessoModal };
```

- [ ] **Step 2: Verificação manual**

1. `#clientes` lista clientes (vazio inicialmente). Criar 2 clientes via "+ Novo cliente".
2. Buscar funciona.
3. Clicar num cliente abre perfil. Trocar entre 6 abas — todas renderizam sem erro.
4. Aba Dados: editar nome, salvar, recarregar — persistiu.
5. Aba Processos: criar processo, ver na lista.
6. Aba Financeiro: criar lançamento, marcar pago.
7. Aba Acesso: copiar link funciona; regenerar muda o token.

- [ ] **Step 3: Commit**

```bash
git add modules/clientes.js
git commit -m "feat(clientes): lista + perfil 360 com 6 abas"
```

---

## Task 12: `modules/processos.js` (lista geral)

**Files:**
- Create: `modules/processos.js`

- [ ] **Step 1: Implementar**

```js
// modules/processos.js
import { supabase } from '../supabase-config.js';
import { call } from '../lib/ui.js';

export async function render(container) {
  container.innerHTML = `
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h1>Processos</h1>
    </header>
    <div style="display:grid;grid-template-columns:1fr 200px 200px;gap:8px;margin-bottom:12px;">
      <input id="f-busca" placeholder="Buscar por número, vara, área...">
      <select id="f-status"><option value="">Todos os status</option><option value="ativo">Ativo</option><option value="arquivado">Arquivado</option><option value="suspenso">Suspenso</option></select>
      <input id="f-area" placeholder="Área">
    </div>
    <div id="lista"></div>`;
  const lista = container.querySelector('#lista');
  const carregar = async () => {
    const busca = container.querySelector('#f-busca').value.trim();
    const status = container.querySelector('#f-status').value;
    const area = container.querySelector('#f-area').value.trim();
    let q = supabase.from('processos').select('*, clientes(nome)').order('created_at', { ascending: false });
    if (status) q = q.eq('status', status);
    if (area) q = q.ilike('area', `%${area}%`);
    const procs = await call(q);
    if (!procs) return;
    const filtrados = busca ? procs.filter(p => `${p.numero_processo} ${p.vara} ${p.area} ${p.clientes?.nome}`.toLowerCase().includes(busca.toLowerCase())) : procs;
    lista.innerHTML = filtrados.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum processo.</p>'
      : `<table><thead><tr><th>Número</th><th>Cliente</th><th>Vara</th><th>Área</th><th>Status</th></tr></thead>
         <tbody>${filtrados.map(p => `<tr onclick="location.hash='#processos/${p.id}'">
           <td>${escape(p.numero_processo ?? '')}</td>
           <td>${escape(p.clientes?.nome ?? '')}</td>
           <td>${escape(p.vara ?? '')}</td>
           <td>${escape(p.area ?? '')}</td>
           <td><span class="badge badge-${p.status}">${p.status}</span></td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  let timer;
  ['f-busca','f-status','f-area'].forEach(id => {
    container.querySelector('#'+id).oninput = container.querySelector('#'+id).onchange = () => {
      clearTimeout(timer); timer = setTimeout(carregar, 200);
    };
  });
}

function escape(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
```

- [ ] **Step 2: Verificação**

Abrir `#processos` → lista geral. Filtros funcionam. Click numa linha vai para `#processos/:id` (que carrega o detalhe na Task 13).

- [ ] **Step 3: Commit**

```bash
git add modules/processos.js
git commit -m "feat(processos): lista geral com filtros"
```

---

## Task 13: `modules/processo-detalhe.js` (drill-down nível 2)

**Files:**
- Create: `modules/processo-detalhe.js`

- [ ] **Step 1: Implementar**

```js
// modules/processo-detalhe.js
import { supabase } from '../supabase-config.js';
import { call, modal, toast, el, confirmar } from '../lib/ui.js';
import { data as fmtData } from '../lib/format.js';
import { openDocModal } from './clientes.js';

export async function render(container, params) {
  if (!params?.id) { container.innerHTML = '<p>Processo não informado.</p>'; return; }
  const id = params.id;
  container.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>';
  const proc = await call(supabase.from('processos').select('*, clientes(id, nome)').eq('id', id).single());
  if (!proc) return;
  container.innerHTML = `
    <header style="margin-bottom:16px;">
      <a href="#clientes/${proc.cliente_id}" style="font-size:13px;">← Voltar para ${escapeHtml(proc.clientes?.nome ?? 'cliente')}</a>
      <h1 style="margin-top:8px;">${escapeHtml(proc.numero_processo ?? 'Processo sem número')}</h1>
      <p style="color:var(--texto-suave);font-size:13px;">${escapeHtml(proc.vara ?? '')} · ${escapeHtml(proc.comarca ?? '')} · ${escapeHtml(proc.area ?? '')} · <span class="badge badge-${proc.status}">${proc.status}</span> ${proc.visivel_cliente ? '· 👁️ visível ao cliente' : ''}</p>
      <p style="margin-top:8px;">${escapeHtml(proc.objeto ?? '')}</p>
    </header>
    <div class="tabs">
      <button class="tab active" data-tab="documentos">Documentos</button>
      <button class="tab" data-tab="prazos">Prazos & Audiências</button>
      <button class="tab" data-tab="andamentos">Andamentos</button>
    </div>
    <div id="tab-body"></div>`;
  const body = container.querySelector('#tab-body');
  const tabs = {
    documentos: () => tabDocs(body, proc),
    prazos: () => tabPrazos(body, proc),
    andamentos: () => tabAndamentos(body, proc),
  };
  container.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    container.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    tabs[t.dataset.tab]();
  });
  tabs.documentos();
}

async function tabDocs(body, proc) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo-doc">+ Adicionar documento</button>
    </div><div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const docs = await call(supabase.from('documentos').select('*').eq('processo_id', proc.id).order('created_at', { ascending: false }));
    if (!docs) return;
    lista.innerHTML = docs.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum documento neste processo.</p>'
      : `<table><thead><tr><th>Nome</th><th>Tipo</th><th>Link</th><th>Visível</th><th></th></tr></thead>
         <tbody>${docs.map(d => `<tr>
           <td>${escapeHtml(d.nome)}</td><td>${escapeHtml(d.tipo ?? '')}</td>
           <td><a href="${d.url}" target="_blank">Abrir ↗</a></td>
           <td><input type="checkbox" data-toggle-vis="${d.id}" ${d.visivel_cliente ? 'checked' : ''}></td>
           <td><button class="btn-icon" data-del="${d.id}">🗑</button></td>
         </tr>`).join('')}</tbody></table>`;
    lista.querySelectorAll('[data-toggle-vis]').forEach(i => i.onchange = async () => {
      await supabase.from('documentos').update({ visivel_cliente: i.checked }).eq('id', i.dataset.toggleVis);
    });
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmar('Excluir documento?')) return;
      await supabase.from('documentos').delete().eq('id', b.dataset.del); carregar();
    });
  };
  await carregar();
  body.querySelector('#btn-novo-doc').onclick = () => openDocModal(proc.cliente_id, proc.id, carregar);
}

async function tabPrazos(body, proc) {
  body.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
      <button class="btn-primary" id="btn-novo">+ Adicionar prazo/audiência</button>
    </div><div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const prazos = await call(supabase.from('prazos_audiencias').select('*').eq('processo_id', proc.id).order('data_hora'));
    if (!prazos) return;
    lista.innerHTML = prazos.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum prazo.</p>'
      : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data/hora</th><th>Fatal</th><th>Concluído</th><th>Visível</th><th></th></tr></thead>
         <tbody>${prazos.map(p => `<tr>
           <td>${p.tipo}</td><td>${escapeHtml(p.descricao ?? '')}</td><td>${fmtData(p.data_hora)}</td>
           <td><input type="checkbox" data-fatal="${p.id}" ${p.fatal ? 'checked' : ''}></td>
           <td><input type="checkbox" data-conc="${p.id}" ${p.concluido ? 'checked' : ''}></td>
           <td><input type="checkbox" data-vis="${p.id}" ${p.visivel_cliente ? 'checked' : ''}></td>
           <td><button class="btn-icon" data-del="${p.id}">🗑</button></td>
         </tr>`).join('')}</tbody></table>`;
    const wire = (sel, campo) => lista.querySelectorAll(`[${sel}]`).forEach(i => i.onchange = async () => {
      await supabase.from('prazos_audiencias').update({ [campo]: i.checked }).eq('id', i.getAttribute(sel));
    });
    wire('data-fatal', 'fatal'); wire('data-conc', 'concluido'); wire('data-vis', 'visivel_cliente');
    lista.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!await confirmar('Excluir prazo?')) return;
      await supabase.from('prazos_audiencias').delete().eq('id', b.dataset.del); carregar();
    });
  };
  await carregar();
  body.querySelector('#btn-novo').onclick = () => openPrazoModal(proc.id, carregar);
}

async function openPrazoModal(processoId, reload) {
  const form = el('div');
  form.innerHTML = `
    <div class="form-row"><label>Tipo</label><select id="pr-tipo"><option value="prazo">Prazo</option><option value="audiencia">Audiência</option></select></div>
    <div class="form-row"><label>Descrição</label><input id="pr-desc"></div>
    <div class="form-row"><label>Data/hora*</label><input id="pr-data" type="datetime-local" required></div>
    <div class="form-row"><label><input type="checkbox" id="pr-fatal"> Prazo fatal</label></div>
    <div class="form-row"><label><input type="checkbox" id="pr-vis"> Visível para o cliente</label></div>`;
  await modal({
    titulo: 'Novo prazo/audiência', conteudo: form, textoConfirm: 'Criar',
    onConfirm: async (b) => {
      const dh = b.querySelector('#pr-data').value;
      if (!dh) { toast('Data/hora obrigatória', 'erro'); return false; }
      const { error } = await supabase.from('prazos_audiencias').insert({
        processo_id: processoId,
        tipo: b.querySelector('#pr-tipo').value,
        descricao: b.querySelector('#pr-desc').value.trim() || null,
        data_hora: new Date(dh).toISOString(),
        fatal: b.querySelector('#pr-fatal').checked,
        visivel_cliente: b.querySelector('#pr-vis').checked,
      });
      if (error) { toast(error.message, 'erro'); return false; }
      reload(); return true;
    },
  });
}

async function tabAndamentos(body, proc) {
  body.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h3 style="margin-bottom:8px;">Adicionar andamento</h3>
      <div class="form-row"><label>Data</label><input id="a-data" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
      <div class="form-row"><label>Descrição*</label><textarea id="a-desc" rows="3"></textarea></div>
      <div class="form-row"><label><input type="checkbox" id="a-vis"> Visível ao cliente</label></div>
      <button class="btn-primary" id="btn-add">Adicionar</button>
    </div>
    <div id="lista"></div>`;
  const lista = body.querySelector('#lista');
  const carregar = async () => {
    const ands = await call(supabase.from('andamentos').select('*').eq('processo_id', proc.id).order('data', { ascending: false }));
    if (!ands) return;
    lista.innerHTML = ands.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum andamento.</p>'
      : ands.map(a => `<div class="card" style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${a.data}</strong>
            <span style="font-size:12px;color:var(--texto-suave);">${a.visivel_cliente ? '👁️ visível' : 'interno'}</span>
          </div>
          <p style="margin-top:6px;">${escapeHtml(a.descricao)}</p>
        </div>`).join('');
  };
  await carregar();
  body.querySelector('#btn-add').onclick = async () => {
    const desc = body.querySelector('#a-desc').value.trim();
    if (!desc) { toast('Descrição obrigatória', 'erro'); return; }
    const { error } = await supabase.from('andamentos').insert({
      processo_id: proc.id,
      data: body.querySelector('#a-data').value,
      descricao: desc,
      visivel_cliente: body.querySelector('#a-vis').checked,
    });
    if (error) toast(error.message, 'erro'); else { toast('Andamento registrado', 'sucesso'); body.querySelector('#a-desc').value = ''; carregar(); }
  };
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
```

- [ ] **Step 2: Verificação**

1. Click num processo → abre detalhe.
2. Cada aba (Documentos / Prazos / Andamentos) renderiza.
3. Criar documento — aparece. Toggle visível persiste.
4. Criar prazo — aparece. Toggles fatal/concluído/visível persistem.
5. Registrar andamento → aparece na timeline.
6. Click "Voltar" → volta para perfil do cliente.

- [ ] **Step 3: Commit**

```bash
git add modules/processo-detalhe.js
git commit -m "feat(processo-detalhe): drill-down com documentos, prazos e andamentos"
```

---

## Task 14: `modules/prazos.js` (lista geral)

**Files:**
- Create: `modules/prazos.js`

- [ ] **Step 1: Implementar**

```js
// modules/prazos.js
import { supabase } from '../supabase-config.js';
import { call } from '../lib/ui.js';
import { data as fmtData } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = `
    <header style="margin-bottom:16px;"><h1>Prazos & Audiências</h1></header>
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <select id="filtro"><option value="todos">Todos</option><option value="hoje">Hoje</option><option value="semana">Esta semana</option><option value="mes">Este mês</option><option value="vencidos">Vencidos</option><option value="fatais">Fatais</option></select>
    </div>
    <div id="lista"></div>`;
  const lista = container.querySelector('#lista');
  const carregar = async () => {
    const filtro = container.querySelector('#filtro').value;
    let q = supabase.from('prazos_audiencias').select('*, processos!inner(numero_processo, clientes!inner(nome))').order('data_hora');
    const agora = new Date();
    const fim = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return d.toISOString(); };
    const inicioDia = new Date(); inicioDia.setHours(0,0,0,0);
    const fimDia = new Date(); fimDia.setHours(23,59,59,999);
    if (filtro === 'hoje') q = q.gte('data_hora', inicioDia.toISOString()).lte('data_hora', fimDia.toISOString());
    else if (filtro === 'semana') q = q.gte('data_hora', agora.toISOString()).lte('data_hora', fim(7));
    else if (filtro === 'mes') q = q.gte('data_hora', agora.toISOString()).lte('data_hora', fim(30));
    else if (filtro === 'vencidos') q = q.lt('data_hora', agora.toISOString()).eq('concluido', false);
    else if (filtro === 'fatais') q = q.eq('fatal', true).eq('concluido', false);
    const prazos = await call(q);
    if (!prazos) return;
    lista.innerHTML = prazos.length === 0 ? '<p style="color:var(--texto-suave)">Nenhum prazo.</p>'
      : `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Cliente</th><th>Processo</th><th>Status</th></tr></thead>
         <tbody>${prazos.map(p => `<tr onclick="location.hash='#processos/${p.processo_id}'">
           <td>${p.fatal ? '<span class="badge badge-fatal">FATAL</span> ' : ''}${p.tipo}</td>
           <td>${escapeHtml(p.descricao ?? '')}</td>
           <td>${fmtData(p.data_hora)}</td>
           <td>${escapeHtml(p.processos?.clientes?.nome ?? '')}</td>
           <td>${escapeHtml(p.processos?.numero_processo ?? '')}</td>
           <td>${p.concluido ? '<span class="badge badge-pago">Concluído</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
         </tr>`).join('')}</tbody></table>`;
  };
  await carregar();
  container.querySelector('#filtro').onchange = carregar;
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
```

- [ ] **Step 2: Verificação**

`#prazos` lista todos os prazos. Filtros (hoje/semana/mês/vencidos/fatais) funcionam. Click vai para o processo.

- [ ] **Step 3: Commit**

```bash
git add modules/prazos.js
git commit -m "feat(prazos): lista geral com filtros temporais"
```

---

## Task 15: `modules/financeiro.js` (lista geral)

**Files:**
- Create: `modules/financeiro.js`

- [ ] **Step 1: Implementar**

```js
// modules/financeiro.js
import { supabase } from '../supabase-config.js';
import { call, toast } from '../lib/ui.js';
import { money } from '../lib/format.js';

export async function render(container) {
  container.innerHTML = `
    <header style="margin-bottom:16px;"><h1>Financeiro</h1></header>
    <div id="metricas" style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:16px;"></div>
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <select id="filtro"><option value="todos">Todos</option><option value="pendente">Pendentes</option><option value="pago">Pagos</option><option value="vencidos">Vencidos</option></select>
    </div>
    <div id="lista"></div>`;
  const carregar = async () => {
    const filtro = container.querySelector('#filtro').value;
    const fin = await call(supabase.from('financeiro').select('*, clientes(nome)').order('vencimento', { ascending: false, nullsFirst: false }));
    if (!fin) return;
    const hoje = new Date().toISOString().slice(0,10);
    let filtrados = fin;
    if (filtro === 'pendente') filtrados = fin.filter(f => !f.pago);
    if (filtro === 'pago') filtrados = fin.filter(f => f.pago);
    if (filtro === 'vencidos') filtrados = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje);
    const totalRec = fin.filter(f => f.pago).reduce((s,f) => s + Number(f.valor), 0);
    const totalPend = fin.filter(f => !f.pago).reduce((s,f) => s + Number(f.valor), 0);
    const totalVenc = fin.filter(f => !f.pago && f.vencimento && f.vencimento < hoje).reduce((s,f) => s + Number(f.valor), 0);
    container.querySelector('#metricas').innerHTML = `
      <div class="metric"><div class="metric-label">Recebido</div><div class="metric-value">${money(totalRec)}</div></div>
      <div class="metric"><div class="metric-label">A receber</div><div class="metric-value">${money(totalPend)}</div></div>
      <div class="metric" style="border-left-color:var(--erro)"><div class="metric-label">Vencido</div><div class="metric-value">${money(totalVenc)}</div></div>`;
    container.querySelector('#lista').innerHTML = filtrados.length === 0 ? '<p style="color:var(--texto-suave)">Nada por aqui.</p>'
      : `<table><thead><tr><th>Cliente</th><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
         <tbody>${filtrados.map(f => `<tr>
           <td>${escapeHtml(f.clientes?.nome ?? '')}</td>
           <td>${escapeHtml(f.descricao ?? '')}</td>
           <td>${money(f.valor)}</td>
           <td>${f.vencimento ?? ''}</td>
           <td>${f.pago ? '<span class="badge badge-pago">Pago</span>' : '<span class="badge badge-pendente">Pendente</span>'}</td>
           <td><button class="btn-icon" data-toggle="${f.id}" data-pago="${f.pago}">${f.pago ? '↺' : '✓'}</button></td>
         </tr>`).join('')}</tbody></table>`;
    container.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
      const pago = b.dataset.pago !== 'true';
      const payload = pago ? { pago: true, data_pagamento: hoje } : { pago: false, data_pagamento: null };
      const { error } = await supabase.from('financeiro').update(payload).eq('id', b.dataset.toggle);
      if (error) toast(error.message, 'erro'); else carregar();
    });
  };
  await carregar();
  container.querySelector('#filtro').onchange = carregar;
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
```

- [ ] **Step 2: Verificação**

`#financeiro` mostra 3 cards (Recebido / A receber / Vencido) e tabela. Filtros funcionam. Toggle pago/pendente persiste.

- [ ] **Step 3: Commit**

```bash
git add modules/financeiro.js
git commit -m "feat(financeiro): lista geral com totais"
```

---

## Task 16: `cliente.html` + `cliente-view.js` (portal externo)

**Files:**
- Create: `cliente.html`
- Create: `cliente-view.js`

- [ ] **Step 1: Escrever `cliente.html`**

```html
<!doctype html>
<html lang="pt-BR" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Acompanhamento — Kelly Viana Advocacia</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Playfair+Display:wght@600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="cliente-shell" id="root">
    <div class="spinner-wrap"><div class="spinner"></div></div>
  </div>
  <script type="module" src="cliente-view.js"></script>
</body>
</html>
```

- [ ] **Step 2: Escrever `cliente-view.js`**

```js
// cliente-view.js
import { supabase } from './supabase-config.js';
import { data as fmtData } from './lib/format.js';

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
        : prazos.map(p => `<div class="cliente-item">
            <strong>${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}</strong> — ${escapeHtml(p.descricao ?? '')}
            <div style="font-size:13px;color:var(--texto-suave);">${fmtData(p.data_hora)}</div>
          </div>`).join('')}
    </div>
    <div class="cliente-section">
      <h2>Documentos gerais</h2>
      ${(docs ?? []).length === 0 ? '<p class="cliente-empty">Nenhum documento público.</p>'
        : docs.map(d => `<div class="cliente-item">
            <a href="${d.url}" target="_blank"><strong>${escapeHtml(d.nome)}</strong></a>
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
            <a href="${d.url}" target="_blank"><strong>${escapeHtml(d.nome)}</strong></a>
            <div style="font-size:13px;color:var(--texto-suave);">${escapeHtml(d.tipo ?? '')}</div>
          </div>`).join('')}
    </div>
    <div class="cliente-section">
      <h2>Prazos e audiências</h2>
      ${(prazos ?? []).length === 0 ? '<p class="cliente-empty">Nenhum prazo.</p>'
        : prazos.map(p => `<div class="cliente-item">
            <strong>${p.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}</strong> — ${escapeHtml(p.descricao ?? '')}
            <div style="font-size:13px;color:var(--texto-suave);">${fmtData(p.data_hora)}</div>
          </div>`).join('')}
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
```

- [ ] **Step 3: Verificação manual**

1. No painel, ir num cliente → aba "Acesso externo" → copiar o link.
2. Abrir em janela anônima → ver header dourado-marinho, processos visíveis, prazos visíveis, docs gerais visíveis.
3. Trocar `visivel_cliente` de um item no painel → recarregar portal externo → item aparece/some.
4. Click num processo → vê documentos/prazos/andamentos só daquele processo. Botão "voltar" funciona.
5. Mudar token na URL → "Link inválido ou expirado".

- [ ] **Step 4: Commit**

```bash
git add cliente.html cliente-view.js
git commit -m "feat: portal externo do cliente com drill-down"
```

---

## Task 17: Verificação end-to-end + ajustes finais

- [ ] **Step 1: Rodar testes**

```bash
npm test
```

Expected: todos verdes.

- [ ] **Step 2: Checklist E2E completo**

Servir com `npm run serve` e seguir:

1. **Login:** logar e deslogar. Sessão persiste ao reload.
2. **Dashboard:** 4 métricas + alertas urgentes carregam.
3. **CRM:** criar 3 leads em colunas diferentes, arrastar entre colunas, click WhatsApp abre link correto, converter um lead em cliente.
4. **Clientes:** lista 1 cliente recém-convertido, busca por nome funciona, abrir perfil, editar dados, salvar.
5. **Aba Processos do cliente:** criar 2 processos, filtrar.
6. **Detalhe do processo:** criar 1 documento, 1 prazo (fatal), 1 andamento. Marcar todos como visíveis.
7. **Prazos (menu lateral):** filtros (hoje/semana/fatais) mostram o prazo criado.
8. **Financeiro:** criar lançamento pendente e pago, totais batem.
9. **Acesso externo:** copiar link, abrir anônimo, validar drill-down. Trocar `visivel_cliente=false` no painel → item some no portal.
10. **Dark mode:** togglar e revisitar todas as telas.
11. **Sidebar collapse:** recolher, recarregar → persiste.
12. **Sessão expirada:** em DevTools → Application → Local Storage → apagar a chave do supabase. Reload → redireciona a `login.html`.

- [ ] **Step 3: Commit final + tag**

```bash
git add -A
git commit --allow-empty -m "test: verificacao E2E v0.1"
git tag v0.1.0
```

---

## Out of scope (não fazer agora)

- Upload nativo de arquivos para Supabase Storage (v1 só aceita URLs).
- Notificações automáticas por email/WhatsApp.
- Relatórios PDF.
- Auditoria/log de alterações.
- Edição em massa.
- App mobile nativo.
- Multi-usuário com permissões granulares.

---

## Self-review

**Cobertura da spec:**
- Auth Supabase → Task 7 ✓
- Schema completo + RLS + RPCs → Task 2 ✓
- Dashboard com métricas e alertas → Task 9 ✓
- CRM Kanban com drag-drop + WhatsApp → Task 10 ✓
- Clientes lista + 6 abas → Task 11 ✓
- Processos lista + detalhe drill-down → Tasks 12, 13 ✓
- Prazos + Financeiro standalone → Tasks 14, 15 ✓
- Portal externo com token + drill-down → Task 16 ✓
- Tema corporativo + dark mode + sidebar collapse → Tasks 6, 8 ✓
- E2E → Task 17 ✓

**Placeholders:** nenhum "TODO/TBD". Todo passo tem código completo.

**Consistência:** `openDocModal` exportado de `modules/clientes.js` e importado em `modules/processo-detalhe.js` — confere. `parseHash` exportado de `app.js` é usado tanto pelo router quanto pelo teste. `call()` wrapper consistente.
