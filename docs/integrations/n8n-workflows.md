# Receituário n8n — Workflows pro CRM Jurídico

Workflows passo-a-passo pra criar no editor visual do n8n. Cada um indica como conectar com o CRM.

## Pré-requisitos

- Conta n8n Cloud (você já tem em `pedrogomes22.app.n8n.cloud`)
- Migration `sql/migration_v0.7.sql` rodada no Supabase
- Tabela `automacoes` cadastrada no CRM

## Como criar um workflow

1. Em n8n Cloud → **+ Add workflow**
2. Nome descritivo (ex: "CRM - Notificar Audiência")
3. Adiciona o primeiro nó: **Webhook**
4. Configura → encadeia próximos nós com `+`
5. **Salva** e **Publica** (toggle "Active" no canto superior)
6. Copia a **Production URL** do webhook → cadastra no CRM

---

## Workflow #3 — Notificar audiência marcada (WhatsApp + Email cliente)

**Contexto CRM:** `processo`
**Botão dispara em:** detalhe do processo
**O que faz:** ao marcar audiência no CRM, manda WhatsApp + email pro cliente com data, vara, comarca

### Estrutura (4 nós)

```
[Webhook] → [Set: Format Mensagem] → [HTTP: WhatsApp Evolution] → [HTTP: Email Resend]
```

### Nó 1 — Webhook (trigger)

| Campo | Valor |
|---|---|
| HTTP Method | POST |
| Path | `audiencia-notify` (gera URL automática) |
| Authentication | None (ou Header Auth pra segurança extra) |
| Respond | Immediately |

### Nó 2 — Set ("Format Mensagem")

Cria 3 variáveis a partir do payload do CRM:

| Variable | Value (expressão) |
|---|---|
| `numero` | `={{ $json.cliente.telefone.replace(/\D/g, '') }}` |
| `mensagem` | `=Olá {{ $json.cliente.nome }}! Sua audiência foi marcada:\n\n📅 Vara: {{ $json.processo.vara }}\n🏛 Comarca: {{ $json.processo.comarca }}\n📋 Processo nº {{ $json.processo.numero_processo }}\n\nQualquer dúvida, estamos à disposição.` |
| `email_destino` | `={{ $json.cliente.email }}` |

### Nó 3 — HTTP Request ("Send WhatsApp")

| Campo | Valor |
|---|---|
| Method | POST |
| URL | `https://SUA_EVOLUTION_URL/message/sendText/SUA_INSTANCIA` |
| Headers | `apikey: SUA_API_KEY` |
| Body (JSON) | ` { "number": "55{{ $json.numero }}", "text": "{{ $json.mensagem }}" } ` |

> Substitua pelo seu Evolution (Oracle/Render quando subir, ou Z-API se for esse caminho).

### Nó 4 — HTTP Request ("Send Email") — opcional

Use Gmail, SendGrid, Resend, Brevo, etc. Exemplo com Resend (free 3k emails/mês):

| Campo | Valor |
|---|---|
| Method | POST |
| URL | `https://api.resend.com/emails` |
| Headers | `Authorization: Bearer SUA_RESEND_API_KEY`<br>`Content-Type: application/json` |
| Body | ` { "from": "advocacia@seudominio.com", "to": "{{ $json.email_destino }}", "subject": "Audiência marcada", "html": "<p>{{ $json.mensagem.replace(/\n/g, '<br>') }}</p>" } ` |

### Cadastrar no CRM

Configurações → Automações → + Nova:
- **Nome:** Notificar audiência
- **Webhook URL:** (cola Production URL do nó Webhook)
- **Contexto:** processo
- **Método:** POST
- **Ícone:** 📅

---

## Workflow #5 — Atualizar cliente sobre processo

**Contexto CRM:** `processo`
**O que faz:** manda WhatsApp pro cliente com o último andamento do processo + link do portal externo

### Estrutura (3 nós)

```
[Webhook] → [Postgres: Buscar último andamento] → [HTTP: WhatsApp]
```

### Nó 1 — Webhook

| Campo | Valor |
|---|---|
| Method | POST |
| Path | `processo-update` |

### Nó 2 — Postgres ("Buscar último andamento")

Configurar credencial **Postgres** apontando pro seu Supabase:
- Host: `db.gfaspbpuezdehibollrn.supabase.co`
- Database: `postgres`
- User: `postgres`
- Password: (sua senha do Supabase — Settings → Database → Connection string)
- Port: `5432`
- SSL: Allow

Query:
```sql
SELECT data, descricao
FROM andamentos
WHERE processo_id = '{{ $json.processo.id }}'
ORDER BY data DESC
LIMIT 1
```

### Nó 3 — HTTP Request ("Enviar WhatsApp")

Mesma estrutura do anterior. Body:
```json
{
  "number": "55{{ $('Webhook').item.json.cliente.telefone.replace(/\D/g, '') }}",
  "text": "Olá {{ $('Webhook').item.json.cliente.nome }}! 📋\n\nAtualização do seu processo {{ $('Webhook').item.json.processo.numero_processo }}:\n\n📌 {{ $json.descricao }}\n📅 {{ $json.data }}\n\nVeja mais em: https://seusite.com/cliente.html?id={{ $('Webhook').item.json.cliente.token_consulta }}"
}
```

### Cadastrar no CRM

- **Nome:** Atualizar cliente sobre processo
- **Contexto:** processo
- **Ícone:** 📋

---

## Workflow #6 — Lead novo via formulário externo (direção INVERSA)

**Direção:** n8n recebe form do site → cria lead no CRM (Supabase)
**Não cadastra no CRM** — esse roda independente, alimenta o CRM.

Recomendado usar com **Tally**, **Google Forms** ou **Typeform** no site do escritório.

### Estrutura (4 nós)

```
[Webhook] → [Set: Normalizar campos] → [Postgres: Insert lead] → [HTTP: Notificar advogado]
```

### Nó 1 — Webhook

| Campo | Valor |
|---|---|
| Method | POST |
| Path | `novo-lead` |

> Cole essa URL no Tally → Settings → Integrations → Webhook (ou similar).

### Nó 2 — Set ("Normalizar")

Diferente conforme o serviço de form. Pra Tally:

```javascript
nome: ={{ $json.data.fields.find(f => f.label === 'Nome')?.value }}
email: ={{ $json.data.fields.find(f => f.label === 'E-mail')?.value }}
telefone: ={{ $json.data.fields.find(f => f.label === 'Telefone')?.value }}
assunto: ={{ $json.data.fields.find(f => f.label === 'Assunto')?.value }}
```

### Nó 3 — Postgres ("Insert no CRM")

```sql
INSERT INTO leads_crm (nome, telefone, assunto, etapa)
VALUES (
  '{{ $json.nome }}',
  '{{ $json.telefone.replace(/\D/g, '') }}',
  '{{ $json.assunto }}',
  'novo_contato'
)
RETURNING id;
```

### Nó 4 — HTTP Request ("Notificar advogado") — opcional

Te avisa no seu WhatsApp pessoal que entrou lead novo:

```json
{
  "number": "55SEU_NUMERO",
  "text": "🆕 Lead novo!\n\n👤 {{ $('Webhook').item.json.data.fields.find(f => f.label === 'Nome')?.value }}\n📱 {{ $('Webhook').item.json.data.fields.find(f => f.label === 'Telefone')?.value }}\n💬 {{ $('Webhook').item.json.data.fields.find(f => f.label === 'Assunto')?.value }}\n\nVer no CRM: http://localhost:5173/#crm"
}
```

---

## Workflow #10 — DataJud (consulta automática de processos)

**Contexto CRM:** `processo`
**O que faz:** consulta API pública do CNJ → pega últimos andamentos do processo → grava em `andamentos`

### Sobre o DataJud

API pública do Conselho Nacional de Justiça. Endpoint:
```
POST https://api-publica.datajud.cnj.jus.br/api_publica_{tribunal}/_search
```

Onde `{tribunal}` é tipo `tjsp`, `tjrj`, `trf3`, etc. Precisa saber qual tribunal do processo.

[Documentação oficial](https://www.cnj.jus.br/sistemas/datajud/api-publica/)

### Estrutura (5 nós)

```
[Webhook] → [Set: Extrair tribunal] → [HTTP: DataJud] → [Function: Parse andamentos] → [Postgres: Insert]
```

### Nó 1 — Webhook

Path: `consultar-datajud`

### Nó 2 — Set ("Extrair tribunal")

```javascript
numero_limpo: ={{ $json.processo.numero_processo.replace(/\D/g, '') }}
tribunal: ={{ 
  const segmento = $json.processo.numero_processo.split('.')[3];
  return { '26': 'tjsp', '19': 'tjrj', '08': 'tjmg' }[segmento] || 'tjsp';
}}
```

(O segmento `.8.26.` indica TJ-SP, `.8.19.` TJ-RJ etc.)

### Nó 3 — HTTP Request ("Consulta DataJud")

| Campo | Valor |
|---|---|
| Method | POST |
| URL | `=https://api-publica.datajud.cnj.jus.br/api_publica_{{ $json.tribunal }}/_search` |
| Headers | `Authorization: APIKey CHAVE_PUBLICA_CNJ`<br>`Content-Type: application/json` |
| Body | `{ "query": { "match": { "numeroProcesso": "{{ $json.numero_limpo }}" } } }` |

> Chave pública do CNJ: `cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==` (livre acesso)

### Nó 4 — Function ("Parse andamentos")

```javascript
const hit = $input.first().json.hits.hits[0]?._source;
if (!hit) return [];
const movimentos = hit.movimentos || [];
return movimentos.slice(0, 5).map(m => ({
  json: {
    processo_id: $('Webhook').item.json.processo.id,
    data: m.dataHora.slice(0, 10),
    descricao: m.nome,
  }
}));
```

### Nó 5 — Postgres ("Insert andamentos")

Mode: **Insert** (não Update). Tabela `andamentos`. Mapping:
- `processo_id` ← `{{ $json.processo_id }}`
- `data` ← `{{ $json.data }}`
- `descricao` ← `{{ $json.descricao }}`
- `visivel_cliente` ← `false`

> Pode haver duplicatas — pra evitar, adicione `ON CONFLICT DO NOTHING` no SQL diretamente em vez do nó Postgres genérico.

### Cadastrar no CRM

- **Nome:** Consultar DataJud
- **Contexto:** processo
- **Ícone:** 🤖

---

## Workflow #15 — Bot Gemini WhatsApp (esse você já tem!)

Não precisa cadastrar no CRM. Esse é **autonomamente acionado** pelo Evolution sempre que chega mensagem no WhatsApp.

**Conexão atual:** Evolution → webhook do workflow → Gemini → resposta WhatsApp via Evolution.

Apenas confirma que:
1. ✅ Workflow está **publicado** (toggle Active no n8n)
2. ✅ Evolution tem `WEBHOOK_GLOBAL_URL` apontando pra Production URL desse workflow (ou pra `/messages-upsert`)
3. ✅ Evolution está rodando 24/7 (Oracle/Z-API/Render)

Quando o Evolution estiver de pé, basta ligar o webhook.

---

## Dicas gerais

### Como ver os dados que chegam
Em qualquer nó depois do Webhook, click em **"Listen for test event"** no Webhook → dispara uma vez no CRM → o n8n captura o payload real e mostra a estrutura. Aí você sabe exatamente o que tem disponível.

### Credenciais
- **Postgres:** Settings → Credentials → Add → Postgres. Pegue a senha em Supabase Dashboard → Settings → Database → Reset database password (gera uma nova).
- **Evolution:** salvar como variável de ambiente em Settings → Variables.
- **Resend/Gmail:** OAuth do n8n cuida da maioria.

### Quando der erro
- Aba **Executions** mostra cada execução com payload completo e erros por nó. Excelente pra debugar.
- Pra "re-rodar" uma execução com dados antigos: clica nela → "Copy to editor".

### Versionamento
- n8n não tem Git nativo. Faz backup manual: workflow → ⋮ → Download (baixa JSON).
- Salve no repo do CRM em `docs/integrations/n8n-workflows/*.json` quando estabilizarem.
