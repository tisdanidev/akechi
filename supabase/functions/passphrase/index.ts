// Creates a passphrase account. The app derives `id` and `password` from the
// passphrase (app/js/passphrase.js) and signs in with the normal password
// grant; this only makes the account the first time, already confirmed, so
// Supabase never mails the made-up address. Only `<32 hex>@akechi.invalid`
// accounts can be made here.
//
// Deploy with verify_jwt off: the app calls it with the publishable key, which
// isn't a JWT.

import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  let body: { id?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Bad request' });
  }
  const { id, password } = body;
  if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || typeof password !== 'string' || !/^[0-9a-f]{64}$/.test(password)) {
    return reply(400, { error: 'Bad request' });
  }
  const { error } = await admin.auth.admin.createUser({ email: `${id}@akechi.invalid`, password, email_confirm: true });
  if (error) {
    if (error.code === 'email_exists' || error.status === 422) return reply(409, { error: 'That passphrase is already in use.' });
    console.error(error);
    return reply(500, { error: 'Couldn’t create the account.' });
  }
  return reply(200, { ok: true });
});
