# Evolution API na Oracle Cloud (24/7, grátis)

Subir o Evolution API numa VPS Always Free da Oracle Cloud. Roda 24/7 sem dormir, sem cobrança.

## Por que Oracle Cloud

| | Oracle Free | Render Free | Fly.io Free |
|---|---|---|---|
| Sempre online | ✅ | ❌ (dorme em 15min) | ⚠️ (com config) |
| RAM | 24 GB | 512 MB | 256 MB |
| CPU | 4 cores ARM | 0.1 vCPU | shared |
| Disco | 200 GB | sem persistência | 3 GB |
| Custo real | R$ 0 | R$ 0 | R$ 0 |
| Cartão | sim (não cobra) | não | sim (não cobra) |

A Oracle exige cartão pra **verificar identidade**, **não cobra** se você ficar dentro do free tier.

---

## Etapa 1 — Criar conta Oracle Cloud

1. Acesse [signup.oraclecloud.com](https://signup.oraclecloud.com)
2. Preenche:
   - **Email** pessoal (não use temp/disposable, eles barram)
   - **Country/Region:** Brazil
   - **Home Region:** **São Paulo (sa-saopaulo-1)** — importante: a região não pode ser mudada depois
3. Verificação por email + telefone (SMS)
4. **Cartão de crédito:** internacional (Visa/Mastercard). Vai ter cobrança de **R$ 1** que volta. NÃO use cartão virtual descartável (eles bloqueiam).
5. Aceita os termos
6. Aguarda confirmação por email (~10 min)

> ⚠️ Aprovações da Oracle costumam demorar de minutos a horas. Se demorar mais que 24h, abre um ticket pelo chat deles.

## Etapa 2 — Criar VPS (Compute Instance)

1. Login → **Menu (hambúrguer)** → **Compute** → **Instances**
2. **Create instance**:
   - **Name:** `kelly-crm`
   - **Compartment:** o default (root)
   - **Image:** `Canonical Ubuntu 22.04` (clicar em "Change image")
   - **Shape:** clicar em "Change shape" → **Ampere** (ARM) → **VM.Standard.A1.Flex**:
     - OCPUs: **2**
     - Memory: **12 GB**
     (você tem 4 OCPUs e 24GB no free tier; pode subir até esse limite)
   - **Networking:**
     - VCN: deixa criar automático
     - Subnet: pública
     - Assign a public IPv4 address: ✅ **sim**
   - **SSH Keys:** marcar "Generate a key pair for me" e **BAIXAR a chave privada** (`.key`). Você vai precisar dela pra entrar no servidor. Salva em `C:\Users\JP\.ssh\kelly-crm.key`.
3. **Create**.
4. Aguarda 1-2 min até ficar "Running" e copia o **Public IP Address** que aparece. Anota — vai ser tipo `132.226.x.x`.

> Se aparecer "Out of capacity" na hora de criar, é normal nessa região. Solução: tentar mais tarde, ou criar em outra região free (ex: us-ashburn-1) na primeira vez.

## Etapa 3 — Liberar portas no firewall da Oracle

Por padrão a Oracle bloqueia tudo exceto SSH. Precisa abrir 80 e 443.

1. No detalhe da instance → **Virtual Cloud Network** (link azul no painel)
2. **Security Lists** → **Default Security List**
3. **Add Ingress Rules**:
   - Source CIDR: `0.0.0.0/0`
   - Destination Port: `80`
   - Description: HTTP
   - Add Another Rule:
   - Source CIDR: `0.0.0.0/0`
   - Destination Port: `443`
   - Description: HTTPS
4. **Add Ingress Rules** confirma.

## Etapa 4 — Conectar via SSH

No PowerShell do Windows:

```powershell
# Mover a chave e ajustar permissão
icacls C:\Users\JP\.ssh\kelly-crm.key /inheritance:r
icacls C:\Users\JP\.ssh\kelly-crm.key /grant:r "$($env:USERNAME):(R)"

# Conectar (substitua pelo IP que você anotou)
ssh -i C:\Users\JP\.ssh\kelly-crm.key ubuntu@SEU_IP_AQUI
```

Aceita o fingerprint (digite `yes`). Estará logado na VPS.

## Etapa 5 — Instalar Docker + Caddy na VPS

Dentro da VPS (via SSH), cole o bloco inteiro:

```bash
# Atualiza
sudo apt update && sudo apt upgrade -y

# Instala Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu

# Instala Docker Compose plugin (já vem com Docker no Ubuntu 22.04)
docker compose version

# Abre firewall interno do Ubuntu
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

# Reentre pra aplicar o grupo docker (ou rode `newgrp docker`)
exit
```

Reconecta via SSH (`ssh -i ... ubuntu@SEU_IP`).

## Etapa 6 — Criar o docker-compose com SSL automático

Cria a pasta e o arquivo:

```bash
mkdir -p ~/evolution && cd ~/evolution
nano docker-compose.yml
```

Cola dentro (substitua **TUDO em maiúsculas** pelos seus valores; pelo menos a senha e a apikey):

```yaml
services:
  caddy:
    image: caddy:2
    container_name: caddy
    restart: always
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data
      - caddy_config:/config

  evolution:
    image: atendai/evolution-api:v2.1.1
    container_name: evolution_api
    restart: always
    environment:
      AUTHENTICATION_API_KEY: "MUDE-ISTO-PARA-UMA-SENHA-FORTE"
      DATABASE_PROVIDER: postgresql
      DATABASE_CONNECTION_URI: "postgresql://evo:SENHA_DB_FORTE@evo_db:5432/evolution"
      DATABASE_CONNECTION_CLIENT_NAME: "evolution"
      LANGUAGE: "pt-BR"
      CONFIG_SESSION_PHONE_CLIENT: "Kelly Viana CRM"
      CACHE_REDIS_ENABLED: "true"
      CACHE_REDIS_URI: "redis://evo_redis:6379/0"
      CACHE_REDIS_PREFIX_KEY: "evolution"
      WEBHOOK_GLOBAL_URL: ""   # vai preencher na etapa 9
      WEBHOOK_GLOBAL_ENABLED: "true"
      WEBHOOK_EVENTS_MESSAGES_UPSERT: "true"
      WEBHOOK_EVENTS_MESSAGES_UPDATE: "true"
    volumes:
      - evo_instances:/evolution/instances
    depends_on:
      - evo_db
      - evo_redis

  evo_db:
    image: postgres:15
    container_name: evolution_db
    restart: always
    environment:
      POSTGRES_USER: evo
      POSTGRES_PASSWORD: SENHA_DB_FORTE
      POSTGRES_DB: evolution
    volumes:
      - evo_db_data:/var/lib/postgresql/data

  evo_redis:
    image: redis:alpine
    container_name: evolution_redis
    restart: always
    volumes:
      - evo_redis_data:/data

volumes:
  evo_instances:
  evo_db_data:
  evo_redis_data:
  caddy_data:
  caddy_config:
```

Salva: `Ctrl+O` `Enter` `Ctrl+X`.

Agora o `Caddyfile` (Caddy gera SSL automaticamente com Let's Encrypt):

```bash
nano Caddyfile
```

Cola — substitua `SEU_IP` (ou se tiver domínio, troque pelo domínio):

```
SEU_IP.nip.io {
    reverse_proxy evolution:8080
}
```

> O **nip.io** é um serviço grátis que cria um domínio que aponta pro seu IP automaticamente (ex: `132.226.10.5.nip.io` → 132.226.10.5). Caddy consegue tirar SSL pra ele.

Salva (`Ctrl+O` `Enter` `Ctrl+X`).

## Etapa 7 — Subir

```bash
docker compose up -d
docker compose logs -f caddy
```

Você verá Caddy obtendo o certificado SSL via Let's Encrypt — leva 30s. Ctrl+C pra sair do logs (containers continuam rodando).

Testa no navegador (do seu PC):
```
https://SEU_IP.nip.io
```

Deve mostrar o JSON do Evolution. **🎉**

## Etapa 8 — Criar instância e escanear QR

No browser do seu PC:
```
https://SEU_IP.nip.io/manager
```

Cola a apikey que você botou no compose. Cria instância "kelly" com canal "Baileys", escaneia o QR pelo celular.

> Se o QR não aparecer aqui também, é o mesmo bug que travou no PC local — mas ao menos não é problema de infra. Aí sim consideramos pivotar pra Z-API ou wa.me.

## Etapa 9 — Apontar Supabase Edge Function pro Oracle

Eu (Claude) ajusto isso quando você confirmar que o QR conectou. Setamos no Supabase:

```bash
supabase secrets set \
  EVOLUTION_URL=https://SEU_IP.nip.io \
  EVOLUTION_API_KEY=MUDE-ISTO-PARA-UMA-SENHA-FORTE \
  EVOLUTION_INSTANCE=kelly
```

E configuramos `WEBHOOK_GLOBAL_URL` no Evolution apontando pra:
```
https://<SEU_PROJETO_SUPABASE>.supabase.co/functions/v1/whatsapp-in
```

## Custos esperados

- Free Tier Oracle: **R$ 0/mês** se você ficar dentro dos limites (1 VM Ampere, ≤4 OCPU/24GB RAM)
- Tráfego de saída: **10 TB/mês grátis** (você nunca chega lá)
- Storage: **200 GB grátis** (você nunca chega lá)

**O único custo é se você criar coisa fora do free tier por engano.** A Oracle avisa antes de cobrar.

## Manutenção

- **Atualizar Evolution:** `cd ~/evolution && docker compose pull && docker compose up -d`
- **Ver logs:** `docker compose logs -f evolution`
- **Backup:** o Postgres e os instances estão em volumes Docker. Pra backup, `docker exec evolution_db pg_dump -U evo evolution > backup.sql`.

## Quando algo dá errado

- VM travou: no painel Oracle → instances → reboot.
- Certificado SSL não pegou: confere se as portas 80 e 443 estão liberadas no Security List **E** no `iptables` da VM.
- WhatsApp desconecta toda hora: provavelmente foi banido (uso intenso). Reverter pra wa.me.

---

## Próximo passo seu

1. Cria a conta Oracle e a VM (etapas 1-2)
2. Anota o IP público
3. Me passa: **"VM no IP X.X.X.X criada, SSH OK"**
4. A partir daí eu te guio nas etapas 5-9 em tempo real
