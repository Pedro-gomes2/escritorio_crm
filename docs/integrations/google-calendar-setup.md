# Google Calendar — Setup do Service Account

Sincronizar prazos e tarefas do CRM com Google Calendar via Service Account (sem OAuth do usuário; o sistema age como uma "conta de serviço").

## Por que Service Account em vez de OAuth?

- **OAuth**: cada usuário precisa logar no Google e renovar token de tempos em tempos. Complica.
- **Service Account**: o Supabase Edge Function tem credenciais permanentes pra um Google "robô". Esse robô tem acesso a um calendar específico que você compartilha com ele. Zero login, zero refresh.

## Etapa 1 — Criar projeto no Google Cloud

1. Acesse [console.cloud.google.com](https://console.cloud.google.com)
2. No topo, "**Selecionar projeto**" → "**Novo projeto**":
   - Nome: `Kelly Viana CRM`
   - **Criar**
3. Aguarda criação e seleciona esse projeto.

## Etapa 2 — Habilitar Google Calendar API

1. Menu lateral → **APIs e Serviços** → **Biblioteca**
2. Busca por "**Google Calendar API**" → clica
3. Botão **Ativar**

## Etapa 3 — Criar Service Account

1. Menu lateral → **APIs e Serviços** → **Credenciais**
2. **+ Criar Credenciais** → **Conta de serviço**
3. Preenche:
   - Nome: `crm-calendar-sync`
   - ID da conta de serviço (auto-gerado): `crm-calendar-sync`
   - Descrição: "Sync de prazos do CRM com Calendar"
4. **Criar e continuar** → **Concluir** (pode pular as permissões opcionais)

## Etapa 4 — Gerar chave JSON da Service Account

1. Em **Credenciais**, clica no email da conta de serviço recém-criada (algo como `crm-calendar-sync@kelly-viana-crm.iam.gserviceaccount.com`)
2. Aba **Chaves** → **Adicionar chave** → **Criar nova chave**
3. Tipo: **JSON** → **Criar**
4. Vai baixar um arquivo `.json`. **Guarda esse arquivo com cuidado** (vale como senha do robô).

Dentro desse JSON tem 2 campos importantes:
```json
{
  "client_email": "crm-calendar-sync@xxxxx.iam.gserviceaccount.com",
  "private_key": "-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
}
```

Anota esses dois — vão virar secrets do Supabase.

## Etapa 5 — Criar um calendar dedicado e compartilhar com o robô

> Importante: Service Accounts **não conseguem** acessar o "primary" calendar de um humano. Precisamos criar um calendar novo e compartilhar com o robô.

1. Abre [calendar.google.com](https://calendar.google.com) (logado com sua conta pessoal/escritório)
2. No menu lateral esquerdo, **"+ Outras agendas"** → **"Criar nova agenda"**
3. Preenche:
   - Nome: `CRM — Prazos e Audiências`
   - Descrição: opcional
   - Fuso horário: São Paulo
   - **Criar agenda**
4. Aguarda criação. Aparece na lista de "Minhas agendas" à esquerda.
5. Passa o mouse no nome da agenda → 3 pontinhos → **Configurações e compartilhamento**
6. Role até **"Compartilhar com pessoas e grupos específicos"**
7. **Adicionar pessoas** → cola o `client_email` da Service Account (o `@iam.gserviceaccount.com`)
8. Permissão: **Fazer alterações nos eventos**
9. **Enviar**

Volta às configurações da agenda. Lá embaixo tem **"Integrar agenda"** — copia o **ID da agenda** (parece um email longo, ex: `abc123def456@group.calendar.google.com`).

## Etapa 6 — Configurar secrets no Supabase

Abre PowerShell na pasta do projeto:

```bash
# Login no Supabase CLI (se ainda não logou)
supabase login

# Conectar ao projeto
supabase link --project-ref SEU_PROJECT_REF

# Setar secrets
supabase secrets set \
  GOOGLE_SA_EMAIL="crm-calendar-sync@SEU-PROJETO.iam.gserviceaccount.com" \
  GOOGLE_CALENDAR_ID="abc123def456@group.calendar.google.com"

# A private key precisa de tratamento especial (multilinha):
# Cola o valor exato do campo private_key do JSON, mantendo \n
supabase secrets set GOOGLE_SA_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
```

> **Atenção PowerShell vs Bash**: no PowerShell, escape de `\n` é diferente. Mais simples: copia o `private_key` do JSON pra um arquivo de texto, e usa:
> ```
> supabase secrets set GOOGLE_SA_PRIVATE_KEY="$(Get-Content -Raw chave.txt)"
> ```

## Etapa 7 — Deploy da Edge Function

```bash
supabase functions deploy calendar-sync
```

## Etapa 8 — Testar

No SQL Editor do Supabase, cria um prazo de teste:

```sql
-- Pega um processo qualquer
select id from processos limit 1;
-- Cola o id retornado abaixo:
insert into prazos_audiencias (processo_id, tipo, descricao, data_hora, fatal, concluido)
values ('UUID_DO_PROCESSO', 'audiencia', 'Teste sync Calendar', now() + interval '2 days', false, false)
returning id;
```

Pega o `id` retornado, e chama a função via curl (ou no painel, ao salvar um novo prazo, deve disparar automaticamente):

```bash
curl -X POST "https://SEU_PROJETO.supabase.co/functions/v1/calendar-sync" \
  -H "Authorization: Bearer SUA_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"tipo":"prazo","id":"UUID_DO_PRAZO","acao":"create"}'
```

Resposta esperada: `{"ok":true,"acao":"create","eventId":"xxx"}`.

Abre o Google Calendar — o evento deve aparecer no calendar "CRM — Prazos e Audiências".

## Quando algo der errado

| Erro | Causa |
|---|---|
| `Service Account não configurado` | Esqueceu de setar algum dos 3 secrets |
| `OAuth: 401 unauthorized_client` | `GOOGLE_SA_EMAIL` errado ou Calendar API não habilitada |
| `Google insert: 404 Not found` | `GOOGLE_CALENDAR_ID` errado, ou esqueceu de compartilhar o calendar com o SA |
| `Google insert: 403 forbidden` | Calendar compartilhado mas só com "ver" — precisa "fazer alterações" |
| Eventos não aparecem mas resposta é ok | Olhou o calendar errado. Confere se está vendo o calendar "CRM — Prazos e Audiências" e não o pessoal |

## Como funciona no dia-a-dia

- Quando você cria/edita um **prazo** ou uma **tarefa com `prazo_final`** no painel, o front chama `calendar-sync` em fire-and-forget.
- O evento aparece (ou atualiza) no calendar dedicado em ~1-2 segundos.
- Apagar prazo/tarefa também apaga o evento.
- `google_event_id` fica salvo na linha — pra updates futuros encontrarem o evento certo.
- Erros são silenciosos na UI mas registrados em `calendar_sync_log` pra debug.

## Como desligar a sync sem desinstalar

No DevTools do navegador, console:
```js
localStorage.setItem('google_calendar_sync', 'false');
```

Pra religar:
```js
localStorage.setItem('google_calendar_sync', 'true');
```
