// Account syncing goes to a Supabase project (auth + one `records` table and
// the `passphrase` edge function; see supabase/). The publishable key is
// public by design: row-level security keeps each account's records private.
// Leave these empty and the app runs on this device only.
//
// For testing, the Account page can also save a URL and key on this device.

export const SUPABASE_URL = 'https://dyvgtjkiuksvqrzqvogs.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_Lu8-HCPfhPT2mZWrbjUH4g_m_h3MlfD';
