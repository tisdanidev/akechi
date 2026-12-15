// Accounts and syncing through Supabase, over plain HTTPS (no SDK).
//   auth:  one passphrase. passphrase.js derives an email + password from it;
//          the `passphrase` edge function makes the account the first time
//          and GoTrue's password grant signs in (/auth/v1/token).
//   data:  one `records` table (PostgREST: /rest/v1/records), one row per
//          record: (user_id, kind, id, data, updated_at, deleted, synced_at).
//          Row-level security limits every account to its own rows.
// A sync pushes this device's dirty records, then pulls rows changed since
// the last pull (by the server's synced_at). The newer record wins, both on
// the server (a trigger ignores older writes) and here (store.applyRemote).

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { credentials } from './passphrase.js';

const AUTH_KEY = 'akechi.auth';
const SERVER_KEY = 'akechi.server';
/** Pulls overlap by this much, so a row committed slightly out of order isn't missed. */
const OVERLAP_MS = 10_000;
const PAGE = 500;

export function createSync({ store, fetch = globalThis.fetch.bind(globalThis), storage = globalThis.localStorage, now = () => Date.now(), derive = credentials }) {
  const read = (k) => {
    try {
      return JSON.parse(storage.getItem(k) || 'null');
    } catch {
      return null;
    }
  };
  const write = (k, v) => {
    try {
      if (v == null) storage.removeItem(k);
      else storage.setItem(k, JSON.stringify(v));
    } catch {}
  };

  let session = read(AUTH_KEY); // { access_token, refresh_token, expires_at (s), user: { id, email } }
  let status = { state: 'idle', at: null, error: null }; // idle | syncing | ok | error
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(api.info()));

  function server() {
    const saved = read(SERVER_KEY);
    const url = (saved?.url || SUPABASE_URL || '').replace(/\/+$/, '');
    const key = saved?.key || SUPABASE_ANON_KEY || '';
    return url && key ? { url, key } : null;
  }

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    const s = server();
    if (!s) throw new Error('Syncing isn’t set up in this build.');
    let res;
    try {
      res = await fetch(s.url + path, {
        method,
        headers: { apikey: s.key, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error('Couldn’t reach the sync server. Are you online?');
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = data?.msg || data?.error_description || data?.message || data?.error || `Error ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.code = data?.error_code || data?.code;
      throw err;
    }
    return data;
  }

  function keep(data) {
    if (!data?.access_token) return false;
    session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(now() / 1000) + (data.expires_in || 3600),
      user: { id: data.user.id, email: data.user.email },
    };
    write(AUTH_KEY, session);
    return true;
  }

  async function token() {
    if (!session) throw new Error('Not signed in.');
    if (session.expires_at * 1000 - now() < 60_000) {
      try {
        keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } }));
      } catch (e) {
        if (e.status === 400 || e.status === 401) {
          session = null;
          write(AUTH_KEY, null);
          emit();
          throw new Error('You were signed out. Sign in again to keep syncing.');
        }
        throw e;
      }
    }
    return session.access_token;
  }

  let running = null;

  async function syncNow() {
    if (!session || !server()) return;
    if (running) return running;
    running = (async () => {
      status = { ...status, state: 'syncing', error: null };
      emit();
      try {
        const t = await token();
        const uid = session.user.id;
        // push
        const rows = store.pending();
        for (let i = 0; i < rows.length; i += PAGE) {
          const part = rows.slice(i, i + PAGE);
          await call('/rest/v1/records?on_conflict=user_id,kind,id', {
            method: 'POST',
            token: t,
            headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
            body: part.map((r) => ({ user_id: uid, kind: r.kind, id: r.id, data: r.data, updated_at: r.updatedAt, deleted: r.deleted })),
          });
          store.markPushed(part);
        }
        // pull
        let cursor = store.cursor;
        for (;;) {
          const since = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
          const q = `select=kind,id,data,updated_at,deleted,synced_at&order=synced_at.asc&limit=${PAGE}` + (since ? `&synced_at=gt.${encodeURIComponent(since)}` : '');
          const got = await call(`/rest/v1/records?${q}`, { token: t });
          store.applyRemote(got.map((r) => ({ kind: r.kind, id: r.id, data: r.data, updatedAt: Number(r.updated_at), deleted: r.deleted })));
          const last = got.at(-1)?.synced_at;
          // the overlap means a full page can repeat; stop once the cursor stops moving
          if (!last || last === cursor) break;
          cursor = last;
          store.cursor = cursor;
          if (got.length < PAGE) break;
        }
        status = { state: 'ok', at: now(), error: null };
      } catch (e) {
        status = { state: 'error', at: now(), error: e.message };
      } finally {
        running = null;
        emit();
      }
    })();
    return running;
  }

  async function signedIn(data) {
    if (!keep(data)) return false;
    store.cursor = null;
    store.claim(session.user.id);
    emit();
    await syncNow();
    return true;
  }

  const api = {
    configured: () => Boolean(server()),
    /** This device's own server (testing). Pass null to go back to config.js. */
    setServer(url, key) {
      write(SERVER_KEY, url ? { url: url.trim(), key: key.trim() } : null);
      emit();
    },
    serverInfo: () => server(),
    info: () => ({ user: session?.user ?? null, ...status, pending: store.pending().length }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /**
     * Signs in with a passphrase. Resolves to true when signed in, or false when
     * no account uses that passphrase yet (then ask, and call createAccount).
     */
    async signIn(phrase) {
      const c = await derive(phrase);
      try {
        return await signedIn(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: c.email, password: c.password } }));
      } catch (e) {
        if (e.status === 400 && (e.code === 'invalid_credentials' || /invalid login/i.test(e.message))) return false;
        throw e;
      }
    },
    /** Makes a new account for a passphrase and signs into it. */
    async createAccount(phrase) {
      const c = await derive(phrase);
      try {
        await call('/functions/v1/passphrase', { method: 'POST', body: { id: c.id, password: c.password } });
      } catch (e) {
        if (e.status !== 409) throw e; // 409: it exists already (made on another device meanwhile)
      }
      return signedIn(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: c.email, password: c.password } }));
    },
    /** Signs out. With `erase`, this device's copy of the account's data goes too. */
    async signOut(erase) {
      if (session) await call('/auth/v1/logout', { method: 'POST', token: session.access_token }).catch(() => {});
      session = null;
      write(AUTH_KEY, null);
      if (erase) store.wipe();
      status = { state: 'idle', at: null, error: null };
      emit();
    },
    syncNow,
  };
  return api;
}
