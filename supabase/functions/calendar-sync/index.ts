// supabase/functions/calendar-sync/index.ts
// Sincroniza prazos_audiencias e tarefas com Google Calendar via Service Account.
//
// Deploy: supabase functions deploy calendar-sync
//
// Secrets necessários:
//   GOOGLE_SA_EMAIL         — email do service account (xxx@yyy.iam.gserviceaccount.com)
//   GOOGLE_SA_PRIVATE_KEY   — chave privada PEM completa (com \n literal entre linhas)
//   GOOGLE_CALENDAR_ID      — id do calendar (geralmente o email do calendar; "primary" não funciona com SA)
//
// Request body:
//   {
//     "tipo": "prazo" | "tarefa",
//     "id": "uuid",
//     "acao": "create" | "update" | "delete"
//   }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SA_EMAIL = Deno.env.get('GOOGLE_SA_EMAIL') ?? '';
const SA_KEY = (Deno.env.get('GOOGLE_SA_PRIVATE_KEY') ?? '').replace(/\\n/g, '\n');
const CAL_ID = encodeURIComponent(Deno.env.get('GOOGLE_CALENDAR_ID') ?? '');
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

  const { tipo, id, acao } = body ?? {};
  if (!tipo || !id || !acao) return json({ error: 'tipo, id, acao obrigatórios' }, 400);
  if (!['prazo', 'tarefa'].includes(tipo)) return json({ error: 'tipo inválido' }, 400);
  if (!['create', 'update', 'delete'].includes(acao)) return json({ error: 'acao inválida' }, 400);

  if (!SA_EMAIL || !SA_KEY || !CAL_ID) {
    return json({ error: 'Service Account não configurado (faltam secrets)' }, 500);
  }

  try {
    const accessToken = await getGoogleToken();
    let resultado: any;

    if (tipo === 'prazo') resultado = await sincronizarPrazo(id, acao, accessToken);
    else resultado = await sincronizarTarefa(id, acao, accessToken);

    await sb.from('calendar_sync_log').insert({
      tipo, ref_id: id, acao, status: 'ok',
      google_event_id: resultado.eventId ?? null,
    });

    return json({ ok: true, ...resultado });
  } catch (e: any) {
    console.error('calendar-sync', e);
    await sb.from('calendar_sync_log').insert({
      tipo, ref_id: id, acao, status: 'erro',
      erro_detalhe: e.message ?? String(e),
    });
    return json({ error: e.message ?? 'erro' }, 500);
  }
});

// ============================================================
async function sincronizarPrazo(id: string, acao: string, token: string) {
  const { data: prazo } = await sb
    .from('prazos_audiencias')
    .select('*, processos(numero_processo, clientes(nome))')
    .eq('id', id)
    .maybeSingle();

  if (acao === 'delete' || !prazo) {
    // Buscar event_id pra deletar mesmo se o prazo já foi removido
    const { data: row } = await sb.from('prazos_audiencias').select('google_event_id').eq('id', id).maybeSingle();
    const eventId = row?.google_event_id;
    if (eventId) await deleteEvent(eventId, token);
    return { acao: 'delete', eventId };
  }

  const titulo = `${prazo.fatal ? '⚠ FATAL ' : ''}${prazo.tipo === 'audiencia' ? 'Audiência' : 'Prazo'}: ${prazo.descricao ?? ''}`;
  const inicio = new Date(prazo.data_hora);
  const fim = new Date(inicio.getTime() + 60 * 60 * 1000); // 1h default
  const cliente = prazo.processos?.clientes?.nome ?? '';
  const numero = prazo.processos?.numero_processo ?? '';
  const descricao = [`Cliente: ${cliente}`, `Processo: ${numero}`, prazo.descricao].filter(Boolean).join('\n');

  const event = {
    summary: titulo,
    description: descricao,
    start: { dateTime: inicio.toISOString(), timeZone: 'America/Sao_Paulo' },
    end:   { dateTime: fim.toISOString(),    timeZone: 'America/Sao_Paulo' },
    reminders: { useDefault: false, overrides: [
      { method: 'popup', minutes: prazo.fatal ? 1440 : 60 },
      { method: 'email', minutes: prazo.fatal ? 2880 : 1440 },
    ]},
    colorId: prazo.fatal ? '11' : (prazo.tipo === 'audiencia' ? '6' : '5'),
  };

  let eventId = prazo.google_event_id;
  if (eventId) {
    await patchEvent(eventId, event, token);
  } else {
    eventId = await insertEvent(event, token);
    await sb.from('prazos_audiencias')
      .update({ google_event_id: eventId, google_synced_at: new Date().toISOString() })
      .eq('id', id);
  }
  await sb.from('prazos_audiencias').update({ google_synced_at: new Date().toISOString() }).eq('id', id);
  return { acao: eventId ? 'upsert' : 'create', eventId };
}

async function sincronizarTarefa(id: string, acao: string, token: string) {
  const { data: tarefa } = await sb
    .from('tarefas')
    .select('*, clientes(nome), processos(numero_processo), membros(nome)')
    .eq('id', id)
    .maybeSingle();

  if (acao === 'delete' || !tarefa || !tarefa.prazo_final) {
    const { data: row } = await sb.from('tarefas').select('google_event_id').eq('id', id).maybeSingle();
    const eventId = row?.google_event_id;
    if (eventId) {
      await deleteEvent(eventId, token);
      await sb.from('tarefas').update({ google_event_id: null }).eq('id', id);
    }
    return { acao: 'delete', eventId };
  }

  const inicio = new Date(tarefa.prazo_final);
  const fim = new Date(inicio.getTime() + 30 * 60 * 1000);
  const prioridadeIcon = { urgente: '🔥', alta: '⚡', normal: '', baixa: '' }[tarefa.prioridade] ?? '';
  const titulo = `${prioridadeIcon} ${tarefa.titulo}`.trim();
  const partes = [
    tarefa.descricao,
    tarefa.clientes?.nome ? `Cliente: ${tarefa.clientes.nome}` : null,
    tarefa.processos?.numero_processo ? `Processo: ${tarefa.processos.numero_processo}` : null,
    tarefa.membros?.nome ? `Responsável: ${tarefa.membros.nome}` : null,
  ].filter(Boolean);

  const event = {
    summary: titulo,
    description: partes.join('\n'),
    start: { dateTime: inicio.toISOString(), timeZone: 'America/Sao_Paulo' },
    end:   { dateTime: fim.toISOString(),    timeZone: 'America/Sao_Paulo' },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
    colorId: tarefa.prioridade === 'urgente' ? '11' : '9',
  };

  let eventId = tarefa.google_event_id;
  if (eventId) {
    await patchEvent(eventId, event, token);
  } else {
    eventId = await insertEvent(event, token);
    await sb.from('tarefas')
      .update({ google_event_id: eventId, google_synced_at: new Date().toISOString() })
      .eq('id', id);
  }
  await sb.from('tarefas').update({ google_synced_at: new Date().toISOString() }).eq('id', id);
  return { acao: eventId ? 'upsert' : 'create', eventId };
}

// ============================================================
// Google API helpers
// ============================================================

async function insertEvent(event: any, token: string): Promise<string> {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${CAL_ID}/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(`Google insert: ${JSON.stringify(data)}`);
  return data.id;
}

async function patchEvent(eventId: string, event: any, token: string) {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${CAL_ID}/events/${eventId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  });
  if (!r.ok && r.status !== 410) {
    const t = await r.text();
    throw new Error(`Google patch: ${t}`);
  }
}

async function deleteEvent(eventId: string, token: string) {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${CAL_ID}/events/${eventId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok && r.status !== 410 && r.status !== 404) {
    const t = await r.text();
    throw new Error(`Google delete: ${t}`);
  }
}

// ============================================================
// JWT signing pra Service Account → Bearer token
// ============================================================
async function getGoogleToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: SA_EMAIL,
    scope: 'https://www.googleapis.com/auth/calendar',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };

  const b64url = (obj: any) => base64UrlEncode(new TextEncoder().encode(JSON.stringify(obj)));
  const headerB64 = b64url(header);
  const claimB64 = b64url(claim);
  const signingInput = `${headerB64}.${claimB64}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(SA_KEY),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput));
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  const data = await r.json();
  if (!r.ok) throw new Error(`OAuth: ${JSON.stringify(data)}`);
  return data.access_token;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem.replace(/-----BEGIN [^-]+-----/g, '')
                   .replace(/-----END [^-]+-----/g, '')
                   .replace(/\s+/g, '');
  const bin = atob(clean);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
}
