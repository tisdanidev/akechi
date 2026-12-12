// Account syncing goes to a Supabase project (auth + one `records` table; see
// supabase/schema.sql). Fill these in from the project's Settings → API page.
// The anon key is public by design: row-level security keeps each account's
// records private. Leave them empty and the app runs on this device only.
//
// For testing, the Account page can also save a URL and key on this device.

export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
