# Evolution API no Render Free (sem cartão internacional)

> ⚠️ **Aviso desde já**: Render Free **dorme após 15min sem tráfego HTTP**, e quando dorme a conexão WhatsApp cai. Você vai precisar reconectar o QR várias vezes por dia. Aceitamos essa limitação.

## Limitações que precisa saber

| Limitação | Impacto real |
|---|---|
| Web service dorme em 15min | WebSocket WhatsApp cai → QR expira |
| Postgres free deleta em 90 dias | Renovar/migrar antes ou perde dados |
| 750h/mês grátis | Suficiente pra 1 instância 24/7 |
| Cold start ~30-60s | Primeira mensagem da manhã atrasa |
| Sem disco persistente | OK, usamos Postgres pra estado |
| Redis: não tem free oficial | Vamos desabilitar (Evolution funciona sem) |

---

## Etapa 1 — Conta Render

1. Acesse [render.com](https://render.com)
2. **Sign up** — pode usar **email** (mais simples) ou GitHub
3. **NÃO pede cartão** pra tier free
4. Confirma email
5. Logado no dashboard

## Etapa 2 — Criar Postgres free

1. Dashboard → **New +** → **PostgreSQL**
2. Preenche:
   - **Name:** `kelly-evo-db`
   - **Database:** `evolution`
   - **User:** `evo`
   - **Region:** **Oregon (US West)** — mais rápido pro Brasil que Frankfurt
   - **PostgreSQL Version:** 16
   - **Plan:** **Free**
3. **Create Database**
4. Espera ~2 min até "Available"
5. Na página do DB, copia o campo **"Internal Database URL"** — vai ser tipo:
   ```
   postgresql://evo:xxxxxxxx@dpg-xxxxx-a/evolution
   ```
   Anota esse valor — vai ser o `DATABASE_CONNECTION_URI`.

> ⚠️ **90 dias de retenção**: Render avisa por email antes do delete. Pra renovar, basta criar novo DB e migrar (`pg_dump` + restore). Eu te ajudo quando chegar a hora.

## Etapa 3 — Criar Web Service do Evolution

1. Dashboard → **New +** → **Web Service**
2. Escolhe a aba **"Existing image"** (não "Build from Git")
3. **Image URL:** `docker.io/atendai/evolution-api:v2.1.1`
4. **Credential:** deixa em branco (imagem pública)
5. **Next**
6. Configura:
   - **Name:** `kelly-evo`
   - **Region:** **Oregon (US West)** (mesma do DB pra latência)
   - **Branch:** N/A
   - **Instance Type:** **Free**
7. **Environment Variables** — clica "Add Environment Variable" e adiciona TODAS:

   | Key | Value |
   |---|---|
   | `AUTHENTICATION_API_KEY` | `kelly-evo-2026-MUDE-ISTO` (inventa uma forte) |
   | `DATABASE_PROVIDER` | `postgresql` |
   | `DATABASE_CONNECTION_URI` | cola o Internal URL do passo 2 |
   | `DATABASE_CONNECTION_CLIENT_NAME` | `evolution` |
   | `LANGUAGE` | `pt-BR` |
   | `CONFIG_SESSION_PHONE_CLIENT` | `Kelly Viana CRM` |
   | `CACHE_REDIS_ENABLED` | `false` |
   | `WEBHOOK_GLOBAL_ENABLED` | `true` |
   | `WEBHOOK_EVENTS_MESSAGES_UPSERT` | `true` |
   | `WEBHOOK_EVENTS_MESSAGES_UPDATE` | `true` |
   | `QRCODE_LIMIT` | `30` |
   | `PORT` | `8080` |
   | `SERVER_PORT` | `8080` |

8. **Create Web Service**

Aguarda ~5-10 min no primeiro deploy (Render baixa a imagem, conecta no DB, inicializa). Acompanha pelo log em tempo real na própria página.

Quando ficar **"Live"** (badge verde), abre a URL no topo (algo como `https://kelly-evo.onrender.com`).

Deve mostrar JSON:
```json
{"status":200,"message":"Welcome to the Evolution API, it is working!","version":"2.1.1",...}
```

✅ Funcionando.

## Etapa 4 — Criar instância e escanear QR

1. Abra: `https://kelly-evo.onrender.com/manager`
2. Cola a apikey do passo 7
3. **Instance +**:
   - **Name:** `kelly`
   - **Channel:** **Baileys**
   - Save
4. Clica no card "kelly" → **Get QR Code** → escaneia com seu WhatsApp

> Se o QR não aparecer mesmo aqui (mesmo bug que vimos local), aí confirmamos que é problema da v2.1.1 e tentamos v2.2.3 ou trocamos a estratégia.

## Etapa 5 — Conectar com nosso Supabase

Depois que o QR escanear e a instância ficar "open":

1. Na página do Web Service Render → **Environment** → adiciona/edita:
   - `WEBHOOK_GLOBAL_URL` = `https://SEU_PROJETO_SUPABASE.supabase.co/functions/v1/whatsapp-in`

2. Eu (Claude) faço aqui no projeto:
   - Adapto `whatsapp-in/index.ts` e `whatsapp-send/index.ts` pra formato Evolution
   - Deploy via `supabase functions deploy`
   - Set secrets:
     ```
     EVOLUTION_URL=https://kelly-evo.onrender.com
     EVOLUTION_API_KEY=<sua apikey>
     EVOLUTION_INSTANCE=kelly
     ```

---

## Lidando com o sono do Render Free

Truques pra minimizar o problema:

### Opção A — Cron externo de ping (UptimeRobot gratuito)
1. Cria conta em [uptimerobot.com](https://uptimerobot.com) (grátis, sem cartão)
2. Adiciona um monitor HTTP:
   - URL: `https://kelly-evo.onrender.com`
   - Tipo: HTTP
   - Intervalo: **5 minutos**
3. Isso mantém o Render acordado durante o dia

**Limitação:** Render detecta padrão de ping artificial e pode matar mesmo assim, mas funciona bem em ~80% dos casos. E mesmo assim a WebSocket WhatsApp não é mantida só por HTTP ping.

### Opção B — Aceitar que vai reconectar
- Quando dormir → próxima mensagem demora 60s pra responder
- Se desconectar do WhatsApp, abre o manager Render → kelly → Get QR Code → escaneia
- Não é o fim do mundo, mas é dor.

### Opção C — Upgrade pra Starter ($7/mês)
- Não dorme. Resolve. Render aceita Elo no upgrade? Não verifiquei.

---

## Quando algo der errado

| Sintoma | Provável causa |
|---|---|
| Deploy fica "in progress" mais de 10 min | Imagem grande baixando ou DB não responde — esperar mais 5min |
| App "Live" mas URL retorna 502 | DATABASE_CONNECTION_URI errado ou DB ainda iniciando |
| QR não aparece | Bug da Baileys — tentar v2.2.3 trocando image URL |
| WhatsApp desconecta toda hora | Render dormindo. Esperado. |
| 90 dias depois sumiu | Postgres free expirou. Criar novo + restore. |

---

## Próximo passo seu

1. Cria conta Render
2. Faz Postgres (etapa 2)
3. Faz Web Service (etapa 3)
4. Manda pra mim:
   - A **URL pública** (algo como `https://kelly-evo.onrender.com`)
   - O **status** (Live / Failed)

Aí eu te guio na etapa 4 (QR) e adapto o código.
