// Signing in with one passphrase.
//
// Supabase accounts need an email and a password, so both are derived from
// the passphrase with PBKDF2-SHA256: the same passphrase gives the same
// account on every device (desktop, Android, browser), and the passphrase
// itself never leaves the device. The email is `<32 hex>@akechi.invalid`;
// no mail is ever sent to it.
//
// WebCrypto only exists in secure contexts, and the dev build is served over
// plain http on the LAN, so there's a pure-JS PBKDF2 fallback that gives the
// same bytes.

const SALT = 'akechi/passphrase/v1';
const ITERATIONS = 100_000;
export const EMAIL_DOMAIN = 'akechi.invalid';
export const MIN_LENGTH = 12;

/** Case, spacing and Unicode form don't matter: phones capitalise and add spaces. */
export function normalize(phrase) {
  return String(phrase).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** { id, email, password } for a passphrase. */
export async function credentials(phrase, { subtle = globalThis.crypto?.subtle } = {}) {
  const enc = new TextEncoder();
  const pass = enc.encode(normalize(phrase));
  const salt = enc.encode(SALT);
  let bytes;
  if (subtle) {
    try {
      const key = await subtle.importKey('raw', pass, 'PBKDF2', false, ['deriveBits']);
      bytes = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 48 * 8));
    } catch {
      bytes = null;
    }
  }
  if (!bytes) bytes = pbkdf2(pass, salt, ITERATIONS, 48);
  const id = hex(bytes.subarray(0, 16));
  return { id, email: `${id}@${EMAIL_DOMAIN}`, password: hex(bytes.subarray(16)) };
}

/** A short code that's the same on every device signed into one account. */
export function accountCode(email) {
  const id = String(email || '').split('@')[0];
  return /^[0-9a-f]{8}/.test(id) ? `${id.slice(0, 4)}-${id.slice(4, 8)}`.toUpperCase() : '';
}

/** Five random words, about 45 bits, for people who'd rather not invent one. */
export function suggest(rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n) {
  return Array.from({ length: 5 }, () => WORDS[rand(WORDS.length)]).join(' ');
}

// prettier-ignore
const WORDS = ('acorn amber anchor apple arrow aspen atlas autumn badge bamboo banner barley basil beacon berry birch bison blaze bloom bonfire border breeze brick bridge brook bubble cabin cactus camel candle canyon carbon cargo castle cedar chalk cherry chess cider citrus clover cobalt comet copper coral cotton crane crater crystal cuckoo dagger daisy delta desert dial dingo dolphin dragon drift drum dune eagle easel echo ember emerald engine falcon fern ferry fiddle flame flint forest fossil fox frost galaxy garden garnet geyser ginger glacier globe goose granite grape gravel harbor hazel heron hollow honey horizon husky iceberg indigo iris island ivory jackal jade jasmine jelly jigsaw jungle kayak kernel kettle kiwi koala lagoon lantern larch lava lemon lilac linen lizard lotus lunar magnet mango maple marble meadow melon meteor mint mirror monsoon moss motor mural nectar needle nickel nomad nutmeg oasis ocean olive onyx orbit orchid otter oyster paddle panda paper parrot pebble pepper petal piano pilot pine planet plum pollen poppy prism puffin quartz quill rabbit radar raven reef ribbon river robin rocket saffron sail salmon sapphire scarf shadow shell signal silver sketch slate sparrow spice spiral spruce squid starling stone storm summit swan tango thistle thunder tiger timber tulip tundra turtle umber valley velvet violet volcano walnut walrus willow window winter wizard yarrow yeti zebra zenith zephyr').split(' ');

// ---- PBKDF2-HMAC-SHA256 in plain JS ----

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Int32Array(64);

/** One SHA-256 compression of the 16 words in `m` into state `s` (both Int32Array). */
function compress(s, m) {
  for (let i = 0; i < 16; i++) W[i] = m[i];
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15], b = W[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = s[0], b = s[1], c = s[2], d = s[3], e = s[4], f = s[5], g = s[6], h = s[7];
  for (let i = 0; i < 64; i++) {
    const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  s[0] = (s[0] + a) | 0; s[1] = (s[1] + b) | 0; s[2] = (s[2] + c) | 0; s[3] = (s[3] + d) | 0;
  s[4] = (s[4] + e) | 0; s[5] = (s[5] + f) | 0; s[6] = (s[6] + g) | 0; s[7] = (s[7] + h) | 0;
}

/** SHA-256 of `bytes`, continuing from `state` after `prefixLen` bytes were already hashed. */
function sha256(bytes, state = Int32Array.from(IV), prefixLen = 0) {
  const total = prefixLen + bytes.length;
  const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const bits = total * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(bits / 2 ** 32));
  dv.setUint32(padded.length - 4, bits >>> 0);
  const m = new Int32Array(16);
  for (let o = 0; o < padded.length; o += 64) {
    for (let i = 0; i < 16; i++) m[i] = dv.getInt32(o + i * 4);
    compress(state, m);
  }
  return state;
}

function wordsToBytes(words) {
  const out = new Uint8Array(words.length * 4);
  const dv = new DataView(out.buffer);
  words.forEach((w, i) => dv.setInt32(i * 4, w));
  return out;
}

export function pbkdf2(pass, salt, iterations, length) {
  let key = pass.length > 64 ? wordsToBytes(sha256(pass)) : pass;
  const block = new Uint8Array(64);
  block.set(key);
  const pad = (x) => {
    const s = Int32Array.from(IV);
    const m = new Int32Array(16);
    const dv = new DataView(block.buffer);
    for (let i = 0; i < 16; i++) m[i] = dv.getInt32(i * 4) ^ x;
    compress(s, m);
    return s;
  };
  const inner = pad(0x36363636);
  const outer = pad(0x5c5c5c5c);
  // HMAC of a 32-byte message (the PBKDF2 loop): two compressions with a fixed padding block.
  const msg = new Int32Array(16);
  msg[8] = 0x80000000 | 0;
  msg[15] = (64 + 32) * 8;
  const hmac32 = (u) => {
    const s = inner.slice();
    msg.set(u);
    compress(s, msg);
    const o = outer.slice();
    msg.set(s);
    compress(o, msg);
    return o;
  };
  const out = new Uint8Array(length);
  for (let n = 1, pos = 0; pos < length; n++, pos += 32) {
    const first = new Uint8Array(salt.length + 4);
    first.set(salt);
    new DataView(first.buffer).setUint32(salt.length, n);
    let u = sha256(wordsToBytes(sha256(first, inner.slice(), 64)), outer.slice(), 64);
    const t = u.slice();
    for (let i = 1; i < iterations; i++) {
      u = hmac32(u);
      for (let j = 0; j < 8; j++) t[j] ^= u[j];
    }
    out.set(wordsToBytes(t).subarray(0, Math.min(32, length - pos)), pos);
  }
  return out;
}
