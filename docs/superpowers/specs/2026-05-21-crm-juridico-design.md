# Spec — Sistema de Gestão Jurídica e CRM (Kelly Viana)

**Data:** 2026-05-21
**Autor:** Joao + Claude
**Status:** Aprovado para implementação

---

## Context

A banca de advocacia precisa centralizar em um sistema único: captação de leads (CRM), gestão de clientes e processos, controle de prazos/audiências, financeiro, e oferecer um portal externo de consulta para que o cliente acompanhe o andamento do próprio caso sem precisar ligar.

Hoje não há sistema. O objetivo é entregar um front-end estático modular (HTML/CSS/JS vanilla) + back-end Supabase (BaaS) que cubra esse fluxo de ponta a ponta, com identidade visual sofisticada inspirada em kellyviana.com.br, dark mode, e arquitetura limpa para evoluir.

---

## Decisões travadas

| Decisão | Escolha |
|---|---|
| Autenticação do painel | Supabase Auth (email + senha) |
| Tenancy | Single-tenant, todos os advogados autenticados acessam tudo |
| Token cliente externo | UUID em `clientes.token_consulta`, acessado via RPCs `security definer` |
| Roteamento | Hash routing (SPA vanilla, sem framework) |
| Credenciais Supabase | Placeholders em `supabase-config.js` (usuário preenche) |
| Drill-down | 2 níveis: Cliente → Processo → Documentos/Prazos/Andamentos |
| WhatsApp | Link `wa.me` aberto no WhatsApp do advogado logado (sem QR code) |

---

## Estrutura de arquivos

```
Escritorio_crm/
├── index.html              # Shell do painel
├── login.html              # Tela de login
├── cliente.html            # Portal externo público
├── style.css               # Tema corporativo + dark mode
├── supabase-config.js      # Init do client Supabase
├── auth.js                 # Sessão, guard, logout
├── app.js                  # Router por hash + dispatcher
├── cliente-view.js         # Lógica do portal externo
├── modules/
│   ├── dashboard.js
│   ├── crm.js              # Kanban de leads
│   ├── clientes.js         # Lista + perfil 360°
│   ├── processos.js        # Listagem
│   ├── processo-detalhe.js # Drill-down nível 2
│   ├── prazos.js
│   └── financeiro.js
├── lib/
│   ├── ui.js               # toast, modal, loading, confirm
│   └── format.js           # money, datas, telefone, whatsappLink
├── sql/
│   └── schema.sql          # Script completo para rodar no Supabase
└── docs/superpowers/specs/2026-05-21-crm-juridico-design.md
```

---

## Modelo de dados

### Tabelas

Todas têm `id uuid PK default gen_random_uuid()`, `created_at timestamptz default now()`, `updated_at timestamptz default now()` (trigger).

**`clientes`**
- `nome text not null`
- `cpf_cnpj text unique`
- `email text`
- `telefone text`
- `endereco text`
- `observacoes text`
- `token_consulta uuid unique default gen_random_uuid()` — link público

**`leads_crm`**
- `nome text not null`
- `telefone text`
- `assunto text`
- `etapa text not null check (etapa in ('novo_contato','reuniao_agendada','proposta_enviada','aguardando_documentacao','contrato_fechado'))`
- `posicao int default 0` — ordenação dentro da coluna
- `cliente_id uuid references clientes(id) on delete set null` — quando convertido

**`processos`**
- `cliente_id uuid not null references clientes(id) on delete cascade`
- `numero_processo text`
- `vara text`
- `comarca text`
- `area text` — cível, trabalhista, criminal, etc.
- `status text default 'ativo' check (status in ('ativo','arquivado','suspenso'))`
- `objeto text`
- `visivel_cliente bool default false`

**`prazos_audiencias`**
- `processo_id uuid not null references processos(id) on delete cascade`
- `tipo text check (tipo in ('prazo','audiencia'))`
- `descricao text`
- `data_hora timestamptz not null`
- `fatal bool default false`
- `concluido bool default false`
- `visivel_cliente bool default false`

**`documentos`**
- `cliente_id uuid not null references clientes(id) on delete cascade`
- `processo_id uuid references processos(id) on delete set null` — null = documento "geral" do cliente
- `nome text not null`
- `url text not null`
- `tipo text`
- `visivel_cliente bool default false`

**`andamentos`**
- `processo_id uuid not null references processos(id) on delete cascade`
- `data date not null`
- `descricao text not null`
- `visivel_cliente bool default false`

**`financeiro`**
- `cliente_id uuid not null references clientes(id) on delete cascade`
- `descricao text`
- `valor numeric(12,2) not null`
- `vencimento date`
- `pago bool default false`
- `data_pagamento date`
- `forma_pagamento text`

### Índices
- `clientes(token_consulta)`
- `processos(cliente_id)`, `prazos_audiencias(processo_id, data_hora)`, `documentos(processo_id)`, `andamentos(processo_id, data desc)`
- `leads_crm(etapa, posicao)`
- `financeiro(cliente_id, vencimento)`

### RLS (Row Level Security)

**Habilitar RLS em todas as tabelas.**

**Para `authenticated`** (advogados logados): policy `USING (true) WITH CHECK (true)` em ALL para todas as tabelas. Acesso total.

**Para `anon`** (cliente externo): SEM policies diretas. Acesso só através de 4 funções `security definer`:
- `get_cliente_publico(p_token uuid)` → retorna dados básicos do cliente
- `get_processos_publicos(p_token uuid)` → processos do cliente com `visivel_cliente=true`
- `get_prazos_publicos(p_token uuid, p_processo_id uuid default null)` → prazos visíveis (opcionalmente filtrados por processo)
- `get_documentos_publicos(p_token uuid, p_processo_id uuid default null)` → documentos visíveis
- `get_andamentos_publicos(p_token uuid, p_processo_id uuid)` → andamentos visíveis do processo

Cada função valida internamente que o token existe e filtra por `visivel_cliente = true`. Concede `EXECUTE` ao role `anon` somente nessas funções.

---

## Módulos JavaScript

### Contrato comum
Todo módulo em `modules/` exporta:
```js
export async function render(container, params) { ... }
```
`params` vem do parser de hash do `app.js`.

### Rotas (hash routing)

| Hash | Módulo | Params |
|---|---|---|
| `#dashboard` | dashboard | — |
| `#crm` | crm | — |
| `#clientes` | clientes (lista) | — |
| `#clientes/:id` | clientes (perfil) | `{id}` |
| `#processos` | processos (lista) | — |
| `#processos/:id` | processo-detalhe | `{id}` |
| `#prazos` | prazos | — |
| `#financeiro` | financeiro | — |

### app.js
- Parser `parseHash()` → `{module, params}`.
- `route()` faz `import()` dinâmico e chama `render`.
- Listener `hashchange` + handler de click na sidebar.
- Toggle de tema (data-theme em `<html>`) e collapse de sidebar — ambos persistidos em `localStorage`.

### auth.js
- `signIn(email, senha)`, `signOut()`, `getSession()`.
- `requireAuth()` no boot do `index.html`: sem sessão → `location.href='login.html'`.
- `onAuthStateChange` desloga se token expira.

### modules/dashboard.js
4 cards de métrica (queries em `Promise.all`):
1. `count(*)` em `processos` onde `status='ativo'`.
2. `count(*)` em `prazos_audiencias` onde `data_hora between now() and now()+7d` e `concluido=false`.
3. `count(*)` em `leads_crm` onde `etapa != 'contrato_fechado'`.
4. `sum(valor)` em `financeiro` no mês corrente onde `pago=true`.

Painel "Alertas urgentes": prazos com `fatal=true` não concluídos OU audiências nas próximas 48h. Linha em vermelho.

### modules/crm.js — Kanban
- 5 colunas (uma por etapa).
- Card: nome, telefone, assunto, botão WhatsApp (verde), botão editar, botão "converter em cliente".
- Drag & drop HTML5 nativo. Ao soltar: `update leads_crm set etapa, posicao`. Optimistic UI com rollback em erro.
- Botão "+ Novo lead" → modal.
- "Converter em cliente": `insert clientes` → `update lead.cliente_id` → move para `contrato_fechado`.

### modules/clientes.js
- **Sem params** → lista paginada com busca por nome/CPF.
- **Com `params.id`** → perfil 360° com 6 abas:
  - Dados (form de edição)
  - Processos (lista clicável → navega para `#processos/:id`)
  - Prazos (agregado de todos os processos do cliente)
  - Financeiro
  - Documentos gerais (apenas `processo_id IS NULL`)
  - Acesso Externo (URL completa com token + botão copiar + botão regenerar token)

### modules/processos.js
Lista geral de processos com filtros (cliente, status, área, busca por número). Cada linha clica → `#processos/:id`.

### modules/processo-detalhe.js
- Header: número, vara, comarca, área, status, objeto. Botão "voltar ao cliente".
- 3 abas:
  - **Documentos** (filtrados por `processo_id`)
  - **Prazos & Audiências** (do processo)
  - **Andamentos** (timeline com data + descrição; form para adicionar novo registro)
- Cada item tem toggle `visivel_cliente`.

### modules/prazos.js
Lista geral ordenada por data. Filtros: hoje / semana / mês / vencidos. Toggle de `concluido` e `fatal` inline.

### modules/financeiro.js
Lista com totais no topo (a receber / recebido / vencido). Marca pago/pendente inline.

### lib/ui.js
```js
toast(msg, tipo)         // tipo: 'sucesso' | 'erro' | 'info'
modal({titulo, conteudo, onConfirm})
loading(container)       // mostra spinner; chama clearLoading ao terminar
confirm(msg)             // retorna Promise<bool>
```

### lib/format.js
```js
money(n)                 // 'R$ 1.234,56'
data(ts)                 // '21/05/2026 14:30'
telefone(s)              // '(11) 98765-4321'
whatsappLink(tel, msg)   // 'https://wa.me/55...?text=...'
```

### Wrapper padrão de chamadas Supabase
```js
async function call(promise, container) {
  loading(container);
  const { data, error } = await promise;
  clearLoading(container);
  if (error) { toast(error.message, 'erro'); return null; }
  return data;
}
```

---

## Portal externo (cliente.html + cliente-view.js)

**Acesso:** `cliente.html?id=<token_consulta>`. Sem login.

**Fluxo:**
1. Lê `id` da query string.
2. Chama `get_cliente_publico(token)`. Se erro/vazio → tela "Link inválido".
3. Renderiza header com nome + CPF, depois 3 seções: Processos / Próximos Prazos / Documentos gerais.
4. Cada processo é clicável → mesma página com `?id=TOKEN&processo=PID` mostrando detalhe (documentos do processo + prazos + andamentos), tudo filtrado por `visivel_cliente=true`.
5. Somente leitura. Light mode apenas. Sem sidebar.

---

## UI / Tema

**Paleta (CSS vars em `:root` e `[data-theme="dark"]`):**
- Light: `--navy-900: #0a1a3a`, `--gold-500: #c9a961`, `--bege-100: #f5f0e6`, `--branco: #ffffff`, texto `#1a1a2e`.
- Dark: `--navy-900: #050d1f`, `--gold-500: #d4b878`, cards `#0f1d3d`, texto `#e8e8f0`.
- Acentos: `--erro #c0392b`, `--sucesso #27ae60`, `--whatsapp #25d366`.

**Tipografia:**
- Headings: `'Playfair Display', Georgia, serif` (clássico jurídico)
- Corpo: `'Inter', system-ui, sans-serif`
- Google Fonts no `<head>`.

**Shell:**
- Sidebar 240px expandida / 64px collapsed. Item ativo: borda esquerda dourada 3px.
- Topbar 56px: breadcrumb + toggle de tema (sol/lua) + avatar com dropdown logout.
- `#view-container` ocupa restante.

**Componentes:**
- Botão primário: fundo `--gold-500`, texto `--navy-900`.
- Card: `border-radius: 8px`, sombra suave, fundo `--branco`.
- Modal: overlay azul-translúcido.
- Toast: canto superior direito, slide-in 4s.

**Ícones:** SVG inline (sem dep externa). 6 ícones na sidebar.

**Responsivo:**
- Painel: desktop-first. Mobile: sidebar vira drawer.
- Portal externo: 100% responsivo desde o início.

---

## Tratamento de loading e erro

- Todo `render` exibe spinner enquanto carrega.
- Todo erro de Supabase vira `toast(error.message, 'erro')`.
- Optimistic UI no Kanban com rollback automático.
- Sessão expirada → redireciona para login com `?expired=1`.

---

## Verificação (como testar end-to-end)

1. **SQL:** rodar `sql/schema.sql` no editor do Supabase. Conferir que as 7 tabelas existem e que as 5 funções `security definer` estão criadas com `EXECUTE` para `anon`.
2. **Auth:** criar usuário no Supabase Auth (Dashboard → Authentication → Users). Logar em `login.html`, conferir redirecionamento para `index.html`.
3. **CRM:** criar 2 leads, arrastar entre colunas, conferir persistência após reload. Clicar no botão WhatsApp e confirmar que abre `wa.me/55...` em nova aba.
4. **Cliente:** cadastrar um cliente. Abrir perfil. Adicionar processo. Entrar no processo, adicionar documento + prazo + andamento. Marcar todos com `visivel_cliente=true`.
5. **Portal externo:** copiar o link da aba "Acesso Externo", abrir em janela anônima. Confirmar que vê o cliente, processos visíveis, e drill-down funciona. Marcar um item com `visivel_cliente=false` e confirmar que some no portal.
6. **Dark mode:** togglar e checar contraste em todas as telas.
7. **Sessão:** logout e tentar acessar `index.html` direto → redireciona para login.

---

## Fora do escopo (v1)

- Notificações por email/WhatsApp automáticas (só links manuais).
- Upload de arquivos para Supabase Storage (v1 usa só URLs externas; campo `url` aceita link de Drive/etc).
- Edição em massa.
- Relatórios em PDF.
- Auditoria/log de alterações.
- App mobile nativo.
- Multi-usuário com permissões diferentes (todos os autenticados têm o mesmo poder na v1).
