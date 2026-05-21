// supabase/functions/whatsapp-in/index.ts
// Webhook receiver para WhatsApp Cloud API da Meta.
// Deploy: supabase functions deploy whatsapp-in --no-verify-jwt
//
// A Meta envia um GET inicial para verificar o token (hub.challenge),
// depois POSTs com payload de mensagens e status. Validamos via HMAC SHA256.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const VERIFY_TOKEN = Deno.env.get('META_VERIFY_TOKEN') ?? '';
const APP_SECRET = Deno.env.get('META_APP_SECRET') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const sb = createClient(SUPABASE_URL, SERVICE_KEY);

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Verificação inicial pela Meta
  if (req.method === 'GET') {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
      return new Response(challenge ?? '', { status: 200 });
    }
    return new Response('forbidden', { status: 403 });
  }

  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const rawBody = await req.text();

  // Valida assinatura HMAC SHA256
  if (APP_SECRET) {
    const sig = req.headers.get('x-hub-signature-256') ?? '';
    const expected = 'sha256=' + await hmacSha256Hex(APP_SECRET, rawBody);
    if (!constantTimeEqual(sig, expected)) {
      return new Response('invalid signature', { status: 403 });
    }
  }

  let payload: any;
  try { payload = JSON.parse(rawBody); } catch { return new Response('bad json', { status: 400 }); }

  try {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {};
        await processarMensagens(value);
        await processarStatuses(value);
      }
    }
  } catch (e) {
    console.error('webhook error', e);
    // Retornamos 200 pra Meta não reenviar infinitamente (logamos pra investigar)
  }

  return new Response('ok', { status: 200 });
});

async function processarMensagens(value: any) {
  const contacts = value.contacts ?? [];
  for (const msg of value.messages ?? []) {
    const fromPhone: string = msg.from;
    const profileName: string | undefined = contacts[0]?.profile?.name;
    const tipo = msg.type ?? 'texto';
    const texto = msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? null;
    const midiaUrl = msg.image?.id || msg.audio?.id || msg.video?.id || msg.document?.id || null;

    // upsert lead pelo wa_phone
    const { data: lead, error: upsertErr } = await sb
      .from('leads_crm')
      .upsert({
        wa_phone: fromPhone,
        wa_profile_name: profileName,
        nome: profileName ?? fromPhone,
        telefone: fromPhone,
        etapa: 'novo_contato',
        ultima_mensagem_at: new Date().toISOString(),
      }, { onConflict: 'wa_phone' })
      .select()
      .single();

    if (upsertErr || !lead) { console.error('upsert lead falhou', upsertErr); continue; }

    await sb.from('crm_mensagens').insert({
      lead_id: lead.id,
      direcao: 'recebida',
      texto,
      tipo: ['texto','imagem','audio','documento','video'].includes(tipo) ? tipo : 'texto',
      midia_url: midiaUrl,
      whatsapp_message_id: msg.id,
      status: 'entregue',
    });

    await sb.from('leads_crm')
      .update({
        ultima_mensagem_at: new Date().toISOString(),
        mensagens_nao_lidas: (lead.mensagens_nao_lidas ?? 0) + 1,
      })
      .eq('id', lead.id);
  }
}

async function processarStatuses(value: any) {
  for (const st of value.statuses ?? []) {
    const mapa: Record<string, string> = { sent: 'enviado', delivered: 'entregue', read: 'lido', failed: 'erro' };
    const status = mapa[st.status] ?? 'enviado';
    const payload: any = { status };
    if (status === 'erro') payload.erro_detalhe = JSON.stringify(st.errors ?? null);
    await sb.from('crm_mensagens').update(payload).eq('whatsapp_message_id', st.id);
  }
}

async function hmacSha256Hex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
