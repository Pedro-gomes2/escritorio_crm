# WhatsApp via Evolution API + Docker (grátis)

Guia honesto pra decidir se vale a pena.

## TL;DR

- **Custo:** R$ 0 (Docker grátis + Cloudflare Tunnel grátis + Evolution open source)
- **Tempo de setup:** ~30-45 min na primeira vez
- **Funciona com:** seu WhatsApp atual (escaneia QR code, igual WhatsApp Web)
- **Limitação real:** seu PC precisa estar **ligado** quando quiser receber/enviar
- **Risco:** uso "não-oficial" — o WhatsApp pode (raramente) banir o número. Pra escritório com volume normal de conversas humanas, risco é baixo.

## Como vai funcionar

```
Seu celular (WhatsApp)
         │
         │  conexão WhatsApp Web (QR code escaneado 1x)
         ▼
┌────────────────────────────────┐
│ Docker no seu PC               │
│  ┌──────────────────────────┐  │
│  │ Evolution API (porta 8080)│  │
│  └──────────────────────────┘  │
│  ┌──────────────────────────┐  │
│  │ Postgres do Evolution    │  │
│  └──────────────────────────┘  │
└────────────────────────────────┘
         │
         │  cloudflared (túnel grátis)
         ▼
https://xxx.trycloudflare.com  ◄─── Webhook URL que você cola no Supabase
         │
         ▼  POSTs de mensagens recebidas
┌────────────────────────────────┐
│ Supabase Edge Function         │
│ whatsapp-in (já existe)        │
└────────────────────────────────┘
         │
         ▼
┌────────────────────────────────┐
│ Tabela crm_mensagens           │
│ + Realtime → painel atualiza   │
└────────────────────────────────┘
```

Pra **enviar**, é o caminho inverso: painel → Edge Function `whatsapp-send` → Evolution local (via Cloudflare) → WhatsApp do cliente.

## Pré-requisitos

| Item | Onde baixar |
|---|---|
| **Docker Desktop** (Windows) | https://www.docker.com/products/docker-desktop/ |
| **cloudflared** (CLI) | https://github.com/cloudflare/cloudflared/releases/latest (escolher `cloudflared-windows-amd64.exe`) |
| WhatsApp no celular | Você já tem |
| Conta Cloudflare | Grátis, criar em https://dash.cloudflare.com/sign-up |

## Passo 1 — Instalar Docker Desktop

1. Baixa o instalador, executa, próximo-próximo.
2. Reinicia o Windows quando pedir.
3. Abre o Docker Desktop, espera o ícone da baleia ficar estável (verde).
4. No PowerShell, confere:
   ```
   docker --version
   ```
   Deve mostrar algo como `Docker version 24.x.x`.

## Passo 2 — Subir o Evolution API

Crie em `C:\Users\JP\Desktop\Escritorio_crm\docker\docker-compose.yml`:

```yaml
version: '3.8'

services:
  evolution:
    image: atendai/evolution-api:v2.1.1
    container_name: evolution_api
    restart: always
    ports:
      - "8080:8080"
    environment:
      AUTHENTICATION_API_KEY: "kelly-evo-2026-MUDE-ISTO"
      DATABASE_PROVIDER: postgresql
      DATABASE_CONNECTION_URI: "postgresql://evo:evo123@evo_db:5432/evolution"
      DATABASE_CONNECTION_CLIENT_NAME: "evolution"
      LANGUAGE: "pt-BR"
      CONFIG_SESSION_PHONE_CLIENT: "Kelly Viana CRM"
      WEBHOOK_GLOBAL_URL: ""   # vou preencher depois com URL do Cloudflare
      WEBHOOK_GLOBAL_ENABLED: "true"
      WEBHOOK_EVENTS_MESSAGES_UPSERT: "true"
      WEBHOOK_EVENTS_MESSAGES_UPDATE: "true"
    volumes:
      - evo_instances:/evolution/instances
    depends_on:
      - evo_db

  evo_db:
    image: postgres:15
    container_name: evolution_db
    restart: always
    environment:
      POSTGRES_USER: evo
      POSTGRES_PASSWORD: evo123
      POSTGRES_DB: evolution
    volumes:
      - evo_db_data:/var/lib/postgresql/data

volumes:
  evo_instances:
  evo_db_data:
```

No PowerShell:
```
cd C:\Users\JP\Desktop\Escritorio_crm\docker
docker compose up -d
```

Aguarda 30s. Conferir:
```
docker ps
```
Deve listar `evolution_api` e `evolution_db` com status `Up`.

Abre no navegador: http://localhost:8080 — deve mostrar JSON da API ("status": "online" ou similar).

## Passo 3 — Criar instância + escanear QR

No PowerShell (curl que vem com Windows 10+):

```
curl -X POST http://localhost:8080/instance/create `
  -H "apikey: kelly-evo-2026-MUDE-ISTO" `
  -H "Content-Type: application/json" `
  -d '{"instanceName": "kelly", "qrcode": true, "integration": "WHATSAPP-BAILEYS"}'
```

A resposta traz um campo `qrcode.base64`. Copia o conteúdo (depois de `data:image/png;base64,`), cola num site tipo [base64.guru/converter/decode/image](https://base64.guru/converter/decode/image) → mostra o QR.

**OU mais fácil:** abre http://localhost:8080/manager (interface web do Evolution) → cria a instância pelo botão e vê o QR direto.

**Escaneia o QR com seu WhatsApp:** Configurações → Dispositivos conectados → Conectar dispositivo. Pronto, seu número está conectado ao Evolution.

## Passo 4 — Cloudflare Tunnel (expor o Evolution na internet)

Cria conta grátis em [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).

Coloca `cloudflared.exe` numa pasta do PATH (ou usa caminho absoluto).

**Opção rápida (tunnel temporário, troca URL toda vez):**
```
cloudflared tunnel --url http://localhost:8080
```

Aparece uma URL `https://xxx-xxx-xxx.trycloudflare.com`. Anota.

**Opção definitiva (URL fixa, recomendado):**
1. No Dashboard Cloudflare → Zero Trust → Networks → Tunnels → "Create a tunnel".
2. Escolhe "Cloudflared", dá um nome ("kelly-evo").
3. Copia o comando que aparece (`cloudflared service install <token>`) e roda no PowerShell como admin.
4. Configura uma rota pública: hostname `evo.seudominio.com` (precisa ter domínio na Cloudflare) → service `http://localhost:8080`.

Pra começar use a **opção rápida**. URL fixa fica pra depois quando achar que vai usar de verdade.

## Passo 5 — Plugar Evolution no Supabase

Eu vou (quando você autorizar) **reescrever as Edge Functions** pra apontar pro Evolution em vez de Meta. As mudanças:

- `whatsapp-in/index.ts` — receber payload do **Evolution** (formato diferente do Meta) em vez de Meta. Sem HMAC; usa API key.
- `whatsapp-send/index.ts` — em vez de chamar `graph.facebook.com`, chama `https://xxx.trycloudflare.com/message/sendText/kelly` com `apikey` no header.

Secrets que vão ficar no Supabase:
```
EVOLUTION_URL=https://xxx-xxx-xxx.trycloudflare.com
EVOLUTION_API_KEY=kelly-evo-2026-MUDE-ISTO
EVOLUTION_INSTANCE=kelly
```

E no Evolution, configurar `WEBHOOK_GLOBAL_URL` apontando pra:
```
https://<SEU_PROJETO>.supabase.co/functions/v1/whatsapp-in
```

## Passo 6 — Testar

1. Manda mensagem do **seu WhatsApp pro seu próprio número** (de outro celular ou do app web) — deve aparecer no CRM.
2. No painel, abre o lead → digita mensagem → deve chegar no celular do outro lado.

## Verdades inconvenientes

### 1. PC desligado = chat parado
Mensagens que chegam quando o PC está off **não somem** — o WhatsApp guarda como "pendente" até o "WhatsApp Web" voltar. Quando você liga o PC e o Docker sobe, ele sincroniza. Mas durante o desligamento, **você não responde em tempo real pelo CRM** (responde pelo celular mesmo).

### 2. Risco de banimento
Evolution usa engenharia reversa do WhatsApp Web. O WhatsApp **proíbe formalmente**, mas raramente bane números humanos usando-o pra conversa normal. **Não use para:** disparos em massa, marketing agressivo, spam. **Pra uso humano normal (responder lead → falar com cliente):** risco real é baixo, mas existe. Se for crítico, oficial é Meta Cloud API.

### 3. URL do Cloudflare temporária muda
Toda vez que mata e religa o `cloudflared tunnel --url`, ganha URL nova → tem que atualizar o webhook no Evolution + o secret no Supabase. Por isso, se passar do teste, vale fazer o tunnel definitivo com nome próprio.

### 4. Sem suporte oficial
Bug no Evolution? Só comunidade no GitHub/Discord. Não tem SLA, não tem ninguém pra ligar.

### 5. Mídia (foto/áudio/PDF)
O Evolution recebe mídia, mas baixar/exibir no painel exige código extra (download via API + upload pro Supabase Storage). Não está pronto. Por ora só texto funciona 100% no CRM.

## Resumo da decisão

Faz sentido se:
- Você quer chat REAL bidirecional dentro do CRM
- Tem PC que fica ligado durante o expediente
- Tolera 30-45min de setup inicial
- Aceita o risco baixo de banimento

Não faz sentido se:
- Você só responde do celular mesmo (use o botão `wa.me` que já existe — Opção 1)
- Não pode arriscar perder o número
- Precisa de 24/7 garantido com SLA

## O que falta fazer no código

Quando você me autorizar, eu mexo em:

1. ✏️ `supabase/functions/whatsapp-in/index.ts` — adaptar payload Evolution (campos `data.key.remoteJid`, `data.message.conversation`, etc.)
2. ✏️ `supabase/functions/whatsapp-send/index.ts` — chamar `POST {EVOLUTION_URL}/message/sendText/{INSTANCE}`
3. ➕ `docker/docker-compose.yml` — versão final com o webhook URL do Supabase preenchido
4. 📝 Atualizar `README.md` removendo a recomendação Meta e apontando pra esse guia
5. 🗑 Arquivar `whatsapp-cloud-api-setup.md` (deixa lá pra histórico)

Me avisa quando quiser que eu execute.
