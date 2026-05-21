# CRM Jurídico — Kelly Viana Advocacia

> Sistema de gestão jurídica + CRM single-tenant para escritório de advocacia.
> Front-end vanilla (sem framework), Supabase como BaaS, dark mode nativo, portal externo do cliente.

```
┌────────────────────────────────────────────────────────────┐
│  Painel do advogado (autenticado)                          │
│  ├── Dashboard          ├── Tarefas (Kanban customizável)  │
│  ├── Calendário         ├── CRM Leads (chat WhatsApp)      │
│  ├── Clientes 360°      ├── Processos · Prazos             │
│  ├── Financeiro         └── Configurações                  │
└────────────────────────────────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────────┐
        │  Supabase (Postgres + Auth + RLS)   │
        └─────────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────────┐
        │  cliente.html?id=TOKEN              │
        │  Portal público read-only           │
        └─────────────────────────────────────┘
```

---

## ✨ Funcionalidades

- **Dashboard** com 4 métricas e painel de alertas urgentes (prazos fatais + audiências em 48h).
- **CRM de Leads** estilo Kanban com **colunas dinâmicas customizáveis**, drag&drop, chat WhatsApp ao vivo integrado.
- **Tarefas (Kanban Trello)** com colunas customizáveis, prazos com destaque visual, atribuição de responsável, prioridade.
- **Calendário mensal** interligado com prazos, audiências e tarefas — cores por tipo, clique no dia para detalhes.
- **Clientes 360°** com 6 abas (dados, processos, prazos, financeiro, documentos gerais, link de consulta externa).
- **Drill-down por processo** com 3 abas internas (documentos, prazos & audiências, andamentos).
- **Portal externo do cliente** público (`cliente.html?id=<token>`) — visualização somente-leitura do que o advogado liberar.
- **Configurações** — dados do escritório, número WhatsApp oficial, gestão de equipe (membros com cargo, OAB, avatar).
- **Sino de notificações** (48h) auto-refresh, busca global de cliente (`Ctrl+K`).
- **Dark mode high-tech** (default) — cinza grafite + azul petróleo + acentos dourados, vermelho-neon para urgência. Light mode opcional.

---

## 🚀 Setup (5 min)

```bash
# 1. Clonar
git clone <repo> && cd Escritorio_crm

# 2. (Opcional) instalar deps de teste e o servidor estático
npm install
```

3. **Criar projeto no Supabase** em [supabase.com](https://supabase.com).

4. **Rodar SQLs no SQL Editor do Supabase, em ordem:**
   ```
   sql/schema.sql              ← schema base
   sql/migration_v0.2.sql      ← tarefas + escritório + equipe
   sql/migration_v0.3.sql      ← chat WhatsApp + kanban dinâmico
   ```

5. **Criar o usuário advogado** em Authentication → Users (email + senha).

6. **Preencher `supabase-config.js`** com `SUPABASE_URL` e `SUPABASE_ANON_KEY` (Project Settings → API).

7. **Servir os arquivos** (qualquer servidor estático — não pode abrir via `file://`):
   ```bash
   npm run serve
   # → http://localhost:5173/login.html
   ```

8. (Opcional) **Setup do WhatsApp Cloud API** — ver [docs/integrations/whatsapp-cloud-api-setup.md](docs/integrations/whatsapp-cloud-api-setup.md).

---

## 📁 Estrutura do projeto

```
.
├── index.html              Shell do painel
├── login.html              Tela de login
├── cliente.html            Portal externo público
├── app.js                  Router por hash + bell + busca global
├── auth.js                 Sessão Supabase
├── supabase-config.js      Init do client (PREENCHER)
├── cliente-view.js         Lógica do portal externo
├── style.css               Tema completo (dark + light)
│
├── lib/
│   ├── ui.js               toast, modal, loading, call wrapper
│   ├── format.js           money, datas, telefone, wa.me
│   ├── router.js           parseHash (testável)
│   ├── kanban-columns.js   helpers de colunas dinâmicas (CRM + Tarefas)
│   └── realtime.js         helpers Supabase Realtime
│
├── modules/
│   ├── dashboard.js
│   ├── crm.js              Kanban Leads dinâmico + chat WhatsApp
│   ├── clientes.js         Lista + perfil 360° + delete cascade
│   ├── processos.js
│   ├── processo-detalhe.js Drill-down (docs/prazos/andamentos)
│   ├── tarefas.js          Kanban Trello (tarefas internas)
│   ├── calendario.js       Grid mensal interligado
│   ├── prazos.js
│   ├── financeiro.js
│   └── configuracoes.js    Escritório / WhatsApp / Equipe
│
├── sql/
│   ├── schema.sql                schema base
│   ├── migration_v0.2.sql        tarefas, equipe, escritório
│   └── migration_v0.3.sql        chat, kanban dinâmico
│
├── supabase/functions/     Edge Functions (Deno)
│   ├── whatsapp-in/        webhook receiver (Meta Cloud API)
│   └── whatsapp-send/      envia mensagens via Graph API
│
├── tests/
│   ├── format.test.js
│   └── router.test.js
│
└── docs/
    ├── superpowers/specs/  spec do projeto
    ├── superpowers/plans/  planos de implementação
    └── integrations/       guias de integração (WhatsApp, etc.)
```

---

## 🧭 Rotas (hash routing)

| Hash                       | Módulo                  |
|----------------------------|-------------------------|
| `#dashboard`               | `modules/dashboard.js`  |
| `#crm`                     | `modules/crm.js`        |
| `#tarefas`                 | `modules/tarefas.js`    |
| `#calendario`              | `modules/calendario.js` |
| `#clientes`                | `modules/clientes.js` (lista) |
| `#clientes/:id`            | `modules/clientes.js` (perfil 360°) |
| `#processos`               | `modules/processos.js`  |
| `#processos/:id`           | `modules/processo-detalhe.js` |
| `#prazos`                  | `modules/prazos.js`     |
| `#financeiro`              | `modules/financeiro.js` |
| `#config`                  | `modules/configuracoes.js` |

---

## 🗄️ Modelo de dados (resumido)

```
clientes (1) ──< processos (N) ──< prazos_audiencias
   │              │            └──< andamentos
   │              └──< documentos
   ├──< documentos (gerais, sem processo_id)
   ├──< financeiro
   └──< leads_crm (lead convertido)

leads_crm ──< crm_mensagens     (chat WhatsApp)
leads_crm.coluna_id ──> crm_colunas   (kanban dinâmico)

tarefas ──> tarefas_colunas
tarefas ──> membros (responsavel)
tarefas ──> processos / clientes (opcional)

escritorio (singleton)
membros
```

Diagrama completo + RLS + RPCs em [docs/superpowers/specs/2026-05-21-crm-juridico-design.md](docs/superpowers/specs/2026-05-21-crm-juridico-design.md).

---

## 🔐 Segurança

| Camada | Implementação |
|---|---|
| Auth do painel | Supabase Auth (email + senha) |
| RLS | `authenticated`: acesso total · `anon`: zero, exceto via 5 RPCs `security definer` |
| Portal cliente | Token UUID em `clientes.token_consulta`, único por cliente, regenerável |
| Chat WhatsApp | Token Meta nunca no front — fica em Edge Function secrets |
| Webhook | Validação HMAC SHA256 com `META_APP_SECRET` |
| Delete cliente | Modal "type-to-confirm" (digita o nome) + cascade no banco |

**Anon key** é pública por design (RLS protege). Não confundir com `service_role` key — essa **nunca** vai pro front-end.

---

## 🧪 Testes

```bash
npm test
# 9 testes (format + router) — utilitários puros via node:test
```

Cobertura atual: utilitários (`money`, `data`, `telefone`, `whatsappLink`, `parseHash`).

E2E com Playwright planejado para v0.4 (ver Roadmap).

---

## 🛣️ Roadmap

- [x] **v0.1** — Schema, auth, CRM Leads (kanban fixo), Clientes 360°, Processos, Prazos, Financeiro, Portal externo
- [x] **v0.2** — Dark mode default + Tarefas (Kanban Trello) + Calendário interligado + Configurações + Sino + busca global
- [x] **v0.3** — Chat WhatsApp ao vivo (Cloud API + Realtime) + Kanban CRM dinâmico + delete cliente cascade
- [ ] **v0.4** — Audit log (LGPD), 2FA, paginação real, error boundary global, testes E2E Playwright
- [ ] **v0.5** — Upload nativo via Supabase Storage, exportar CSV, atalhos de teclado, modo semana/dia do calendário
- [ ] **v1.0** — DataJud (consulta processual automática), Asaas/PIX, sync Google Calendar, ZapSign

---

## 📜 Licença

Proprietário — Kelly Viana Advocacia. Uso restrito.
