// supabase/functions/whatsapp-send/index.ts
// Envia mensagem texto via WhatsApp Cloud API e registra em crm_mensagens.
// Deploy: supabase functions deploy whatsapp-send
//
// Requer usuário autenticado (Supabase verifica JWT automaticamente).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const META_TOKEN = Deno.env.get('META_ACCESS_TOKEN') ?? '';
const PHONE_ID  = Deno.env.get('META_PHONE_NUMBER_ID') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const sb = createClient(SUPABASE_URL, SERVICE_KEY);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }

  const { lead_id, texto } = body ?? {};
  if (!lead_id || !texto) return json({ error: 'lead_id e texto obrigatórios' }, 400);

  const { data: lead, error } = await sb.from('leads_crm').select('id, wa_phone, telefone').eq('id', lead_id).single();
  if (error || !lead) return json({ error: 'lead não encontrado' }, 404);

  const numero = (lead.wa_phone ?? lead.telefone ?? '').replace(/\D/g, '');
  if (!numero) return json({ error: 'lead sem número de WhatsApp' }, 400);

  if (!META_TOKEN || !PHONE_ID) {
    // Modo simulação (sem credenciais Meta configuradas)
    const fakeId = 'sim_' + crypto.randomUUID();
    await sb.from('crm_mensagens').insert({
      lead_id, direcao: 'enviada', texto,
      whatsapp_message_id: fakeId, status: 'enviado',
    });
    await sb.from('leads_crm').update({ ultima_mensagem_at: new Date().toISOString() }).eq('id', lead_id);
    return json({ ok: true, simulado: true, message_id: fakeId });
  }

  // Envio real via Graph API
  const r = await fetch(`https://graph.facebook.com/v18.0/${PHONE_ID}/messages`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${META_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: numero,
      type: 'text',
      text: { body: texto },
    }),
  });
  const result = await r.json();
  if (!r.ok) {
    return json({ error: 'Falha Meta API', detail: result }, 500);
  }

  const messageId = result.messages?.[0]?.id ?? null;
  await sb.from('crm_mensagens').insert({
    lead_id, direcao: 'enviada', texto,
    whatsapp_message_id: messageId, status: 'enviado',
  });
  await sb.from('leads_crm').update({ ultima_mensagem_at: new Date().toISOString() }).eq('id', lead_id);

  return json({ ok: true, message_id: messageId });
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}
