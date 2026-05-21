# Integração WhatsApp Cloud API — Setup

Guia passo-a-passo para conectar o CRM ao WhatsApp Cloud API (Meta).

## Pré-requisitos

- Conta no Facebook Business Manager
- Um número de telefone **dedicado** (não pode ser o seu WhatsApp pessoal)
- CLI do Supabase instalado: `npm install -g supabase`

## 1. Criar app no Meta for Developers

1. Acesse [developers.facebook.com](https://developers.facebook.com) → **My Apps** → **Create App**.
2. Tipo: **Business**.
3. Adicione o produto **WhatsApp** (botão "Set up").

## 2. Obter credenciais

Dentro do app, vá em **WhatsApp → API Setup** e copie:

| Variável | Onde encontrar |
|---|---|
| `META_PHONE_NUMBER_ID` | Em "From" — ID do número que envia |
| `META_ACCESS_TOKEN` | "Temporary access token" (válido 24h). Para produção, gerar **System User Token** permanente em Business Settings → System Users |
| `META_APP_SECRET` | Settings → Basic → App Secret (clique em "Show") |
| `META_VERIFY_TOKEN` | Você inventa. Ex: `kelly-viana-wa-2026-abc123` |

## 3. Configurar secrets no Supabase

```bash
supabase login
supabase link --project-ref <SEU_REF>

supabase secrets set \
  META_ACCESS_TOKEN="EAAxxxxx..." \
  META_PHONE_NUMBER_ID="123456789012345" \
  META_APP_SECRET="abc123..." \
  META_VERIFY_TOKEN="kelly-viana-wa-2026-abc123"
```

## 4. Deploy das Edge Functions

```bash
supabase functions deploy whatsapp-in --no-verify-jwt
supabase functions deploy whatsapp-send
```

> `--no-verify-jwt` em `whatsapp-in` porque o webhook da Meta não envia JWT.

Após o deploy, a URL fica:
```
https://<SEU_REF>.supabase.co/functions/v1/whatsapp-in
```

## 5. Configurar Webhook na Meta

No app da Meta → **WhatsApp → Configuration → Webhook**:

| Campo | Valor |
|---|---|
| Callback URL | `https://<SEU_REF>.supabase.co/functions/v1/whatsapp-in` |
| Verify Token | O valor que você definiu em `META_VERIFY_TOKEN` |

Clique em **Verify and save**. A Meta vai chamar a função com `?hub.mode=subscribe&hub.verify_token=...` — se o token bater, retornamos o `challenge` e a verificação passa.

Em **Webhook fields**, assine: `messages`, `message_status`.

## 6. Testar

1. Em **API Setup**, adicione um número de teste em "To" (até 5 destinatários grátis).
2. Clique em **Send message** — você deve receber um "Hello world" template no seu WhatsApp.
3. Responda qualquer coisa pelo WhatsApp ao número de teste.
4. No painel do CRM → aba **CRM Leads**: deve aparecer um lead novo com a mensagem recebida.
5. Abra o lead → painel lateral com chat → digite uma resposta → ela deve chegar no seu WhatsApp.

## 7. Modo de simulação (sem credenciais)

Se você ainda não configurou as credenciais Meta, a função `whatsapp-send` funciona em **modo simulação**: a mensagem é registrada em `crm_mensagens` localmente mas não é enviada de verdade. Útil para testar a UI antes de plugar a Meta.

## Limites e custos

- **Conversas iniciadas pelo cliente** (service conversation): grátis até 1000/mês.
- **Conversas iniciadas pelo escritório** (utility/marketing): pagas. No Brasil em 2026, ~R$ 0,40-0,90 por conversa.
- **Janela de 24h**: depois que o cliente envia algo, você tem 24h para responder texto livre. Fora dela, só **message templates** pré-aprovados (review de 24-48h pela Meta).

## Troubleshooting

| Problema | Causa provável |
|---|---|
| Webhook não verifica | `META_VERIFY_TOKEN` no Supabase difere do digitado na Meta |
| HMAC `invalid signature` | `META_APP_SECRET` errado |
| 401 ao enviar | `META_ACCESS_TOKEN` expirado (gerar System User Token permanente) |
| Mensagem recebida não aparece no painel | Realtime não habilitado na tabela `crm_mensagens` — rodar `migration_v0.3.sql` |
| 131047 / "Re-engagement" | Tentando enviar texto livre fora da janela 24h — usar template |

## Referências

- [WhatsApp Cloud API docs](https://developers.facebook.com/docs/whatsapp/cloud-api)
- [Webhook reference](https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components)
- [Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
