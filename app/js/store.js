// Local-first data. Everything the student creates is a record in one of the
// KINDS collections. Each record has an `id` and an `updatedAt` (ms); deleting
// leaves a tombstone ({ deleted: true }) so the deletion can sync too.
//
// Every change marks the record dirty; sync.js pushes dirty records to the
// account and merges records from other devices (last write wins, per record).
// Without an account, nothing ever leaves the device.
//
// `local` holds device-only state that never syncs (the running focus session).

export const KINDS = ['subjects', 'exams', 'plans', 'sessions', 'folders', 'decks', 'cards', 'settings', 'series'];

export const DEFAULT_SETTINGS = {
  id: 'main',
  blocklist: { apps: ['Discord', 'Steam', 'Epic Games'], sites: ['youtube.com', 'reddit.com', 'tiktok.com', 'instagram.com', 'x.com', 'twitch.tv'] },
  allowlist: [],
  focusMinutes: 25,
};

const KEY = 'akechi.state.v1';

function empty() {
  return { version: 1, data: Object.fromEntries(KINDS.map((k) => [k, {}])), dirty: {}, owner: null, cursor: null, local: {} };
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** `storage` is localStorage-like (getItem/setItem); `clock` returns ms. */
export function createStore({ storage = globalThis.localStorage, clock = () => Date.now() } = {}) {
  let state = empty();
  try {
    const raw = storage?.getItem(KEY);
    const saved = raw && JSON.parse(raw);
    if (saved?.version === 1) state = { ...empty(), ...saved, data: { ...empty().data, ...saved.data } };
  } catch {
    // storage blocked or corrupt: start fresh
  }

  const listeners = new Set();
  let batching = 0;

  function persist() {
    try {
      storage?.setItem(KEY, JSON.stringify(state));
    } catch {
      // keep going in memory
    }
  }

  function changed(source) {
    if (batching) return;
    persist();
    for (const fn of listeners) fn(source);
  }

  /** Records of a kind, without deleted ones. */
  function all(kind) {
    return Object.values(state.data[kind]).filter((r) => !r.deleted);
  }

  function get(kind, id) {
    const r = state.data[kind][id];
    return r && !r.deleted ? r : null;
  }

  /** Create or update a record (fields are merged into an existing one). */
  function put(kind, rec) {
    const id = rec.id || newId();
    const prev = state.data[kind][id];
    const now = Math.max(clock(), (prev?.updatedAt ?? 0) + 1);
    const next = { ...(prev && !prev.deleted ? prev : {}), ...rec, id, updatedAt: now };
    delete next.deleted;
    state.data[kind][id] = next;
    state.dirty[`${kind}:${id}`] = true;
    changed('local');
    return next;
  }

  function remove(kind, id) {
    const prev = state.data[kind][id];
    if (!prev || prev.deleted) return;
    state.data[kind][id] = { id, deleted: true, updatedAt: Math.max(clock(), prev.updatedAt + 1) };
    state.dirty[`${kind}:${id}`] = true;
    changed('local');
  }

  /** Several changes, one save and one re-render. */
  function batch(fn) {
    batching++;
    try {
      fn();
    } finally {
      batching--;
    }
    changed('local');
  }

  function settings() {
    const s = get('settings', 'main');
    return { ...DEFAULT_SETTINGS, ...s, blocklist: { ...DEFAULT_SETTINGS.blocklist, ...s?.blocklist } };
  }

  // ---------- for sync.js ----------

  /** Dirty records as sync rows: { kind, id, data, updatedAt, deleted }. */
  function pending() {
    return Object.keys(state.dirty).map((k) => {
      const i = k.indexOf(':');
      const kind = k.slice(0, i);
      const id = k.slice(i + 1);
      const r = state.data[kind]?.[id];
      return { kind, id, data: r?.deleted ? null : r, updatedAt: r?.updatedAt ?? 0, deleted: Boolean(!r || r.deleted) };
    });
  }

  /** After a push: clear the dirty mark of rows that haven't changed since. */
  function markPushed(rows) {
    for (const row of rows) {
      const r = state.data[row.kind]?.[row.id];
      if ((r?.updatedAt ?? 0) === row.updatedAt) delete state.dirty[`${row.kind}:${row.id}`];
    }
    persist();
  }

  /** Merge rows from the account. The newer side wins, per record. */
  function applyRemote(rows) {
    let any = false;
    for (const row of rows) {
      if (!KINDS.includes(row.kind)) continue;
      const local = state.data[row.kind][row.id];
      if (local && local.updatedAt >= row.updatedAt) continue;
      state.data[row.kind][row.id] = row.deleted ? { id: row.id, deleted: true, updatedAt: row.updatedAt } : { ...row.data, id: row.id, updatedAt: row.updatedAt };
      delete state.dirty[`${row.kind}:${row.id}`];
      any = true;
    }
    if (any) changed('remote');
    else persist();
    return any;
  }

  /** Signing in: data that belonged to another account is cleared; data made
   *  before any sign-in is kept and uploaded to the new account. */
  function claim(userId) {
    if (state.owner && state.owner !== userId) {
      const local = state.local;
      state = { ...empty(), local };
    }
    if (!state.owner) {
      for (const kind of KINDS) for (const id of Object.keys(state.data[kind])) state.dirty[`${kind}:${id}`] = true;
    }
    state.owner = userId;
    changed('remote');
  }

  return {
    all,
    get,
    put,
    remove,
    batch,
    settings,
    pending,
    markPushed,
    applyRemote,
    claim,
    get owner() {
      return state.owner;
    },
    get cursor() {
      return state.cursor;
    },
    set cursor(c) {
      state.cursor = c;
      persist();
    },
    /** Device-only values (never synced). */
    local(key, value) {
      if (value === undefined) return state.local[key];
      if (value === null) delete state.local[key];
      else state.local[key] = value;
      changed('local');
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Erase everything on this device. */
    wipe() {
      state = empty();
      changed('remote');
    },
  };
}
