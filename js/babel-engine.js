/**
 * Библиотека Вавилона — математически обратимый движок (биекция без сервера).
 *
 * Реализует строгую взаимно-однозначную связь (биекцию) между полным адресом
 * (Гексагон, Стена 1–4, Полка 1–5, Том 1–32, Страница 1–410) и страницей из
 * 3200 символов в 82-символьном алфавите через 6-раундовую сеть Фейстеля
 * по модулю 82.
 */

export const ALPHA = ' абвгдеёжзийклмнопрстуфхцчшщъыьэюяabcdefghijklmnopqrstuvwxyz0123456789.,!?;:-—()"\'';
export const BASE = ALPHA.length; // 82
export const PAGE_LEN = 3200;
export const HALF_LEN = 1600;
export const LINES_PER_PAGE = 40;
export const CHARS_PER_LINE = 80;
export const LIMITS = Object.freeze({
  walls: 4,
  shelves: 5,
  volumes: 32,
  pages: 410,
});
export const TOTAL_LOCS = LIMITS.walls * LIMITS.shelves * LIMITS.volumes * LIMITS.pages; // 262400
export const FEISTEL_ROUNDS = 6;

// Таблица быстрого поиска кода символа в алфавите (-1 если символ отсутствует)
const CHAR_MAP = new Map();
for (let i = 0; i < ALPHA.length; i++) {
  CHAR_MAP.set(ALPHA[i], i);
}

// --- Быстрое преобразование оснований (base-82 <-> BigInt <-> base-36) ---
// 82^8 = 2_044_140_858_654_976 < Number.MAX_SAFE_INTEGER (9_007_199_254_740_991)
const B82_CHUNK_DIGITS = 8;
const B82_CHUNK_COUNT = PAGE_LEN / B82_CHUNK_DIGITS; // 400
const B82_CHUNK_BASE = BASE ** B82_CHUNK_DIGITS;
const B82_CHUNK_BASE_BI = BigInt(B82_CHUNK_BASE);

// 36^10 = 3_656_158_440_062_976 < Number.MAX_SAFE_INTEGER
const B36_CHUNK_CHARS = 10;
const B36_CHUNK_BASE_BI = 36n ** BigInt(B36_CHUNK_CHARS);

const pow82Cache = new Map([
  [0, 1n],
  [1, B82_CHUNK_BASE_BI],
]);

const pow36Cache = new Map([
  [0, 1n],
  [1, B36_CHUNK_BASE_BI],
]);

function powCached(cache, chunkCount) {
  let res = cache.get(chunkCount);
  if (res !== undefined) return res;
  const half = chunkCount >> 1;
  const pHalf = powCached(cache, half);
  res = pHalf * pHalf;
  if (chunkCount & 1) {
    res *= cache.get(1);
  }
  cache.set(chunkCount, res);
  return res;
}

function powBase82Chunks(n) {
  return powCached(pow82Cache, n);
}

function powBase36Chunks(n) {
  return powCached(pow36Cache, n);
}

export const MAX_VALUE = powBase82Chunks(B82_CHUNK_COUNT); // 82^3200

function combineChunks(chunks, start, len, powFn) {
  if (len === 0) return 0n;
  if (len === 1) return BigInt(chunks[start]);
  const mid = len >> 1;
  const rightLen = len - mid;
  const left = combineChunks(chunks, start, mid, powFn);
  const right = combineChunks(chunks, start + mid, rightLen, powFn);
  return left * powFn(rightLen) + right;
}

function digitsToBigInt(digits) {
  const chunks = new Array(B82_CHUNK_COUNT);
  for (let c = 0; c < B82_CHUNK_COUNT; c++) {
    const offset = c * B82_CHUNK_DIGITS;
    let val = 0;
    for (let i = 0; i < B82_CHUNK_DIGITS; i++) {
      val = val * BASE + digits[offset + i];
    }
    chunks[c] = val;
  }
  return combineChunks(chunks, 0, B82_CHUNK_COUNT, powBase82Chunks);
}

function splitToDigits(value, chunkStart, chunkLen, out) {
  if (chunkLen === 1) {
    let v = Number(value);
    const end = chunkStart * B82_CHUNK_DIGITS + B82_CHUNK_DIGITS - 1;
    for (let i = B82_CHUNK_DIGITS - 1; i >= 0; i--) {
      const d = v % BASE;
      out[end - (B82_CHUNK_DIGITS - 1 - i)] = d;
      v = (v - d) / BASE;
    }
    return;
  }
  const mid = chunkLen >> 1;
  const rightLen = chunkLen - mid;
  const div = powBase82Chunks(rightLen);
  const leftVal = value / div;
  const rightVal = value % div;
  splitToDigits(leftVal, chunkStart, mid, out);
  splitToDigits(rightVal, chunkStart + mid, rightLen, out);
}

function bigIntToDigits(value) {
  let v = value % MAX_VALUE;
  if (v < 0n) v += MAX_VALUE;
  const out = new Uint8Array(PAGE_LEN);
  splitToDigits(v, 0, B82_CHUNK_COUNT, out);
  return out;
}

export function normalizeHex(hexStr) {
  const cleaned = String(hexStr ?? '').toLowerCase().replace(/[^0-9a-z]/g, '');
  if (!cleaned) return '0';
  const stripped = cleaned.replace(/^0+/, '');
  return stripped || '0';
}

function hexToBigInt(hexStr) {
  const norm = normalizeHex(hexStr);
  if (norm === '0') return 0n;
  const len = norm.length;
  const chunkCount = Math.ceil(len / B36_CHUNK_CHARS);
  const chunks = new Array(chunkCount);
  // Разбиваем с конца, чтобы каждый блок кроме первого имел длину ровно B36_CHUNK_CHARS
  for (let c = 0; c < chunkCount; c++) {
    const end = len - (chunkCount - 1 - c) * B36_CHUNK_CHARS;
    const start = Math.max(0, end - B36_CHUNK_CHARS);
    chunks[c] = parseInt(norm.slice(start, end), 36);
  }
  return combineChunks(chunks, 0, chunkCount, powBase36Chunks);
}

function bigIntToHex(value) {
  return value.toString(36);
}

// --- Детерминированный 32-битный хэш и PRNG (sfc32) ---

function rotl(x, k) {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

function fmix32(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function sfc32(a, b, c, d) {
  a >>>= 0;
  b >>>= 0;
  c >>>= 0;
  d >>>= 0;
  return () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = (b ^ (b >>> 9)) >>> 0;
    b = (c + (c << 3)) >>> 0;
    c = rotl(c, 21);
    c = (c + t) >>> 0;
    return t >>> 0;
  };
}

function hashBytesTo4Words(bytes, saltA = 0, saltB = 0) {
  let h0 = (0x9e3779b1 ^ saltA) >>> 0;
  let h1 = (0x85ebca77 ^ saltB) >>> 0;
  let h2 = (0xc2b2ae3d ^ Math.imul(saltA + 1, 0x27d4eb2f)) >>> 0;
  let h3 = (0x165667b1 ^ Math.imul(saltB + 1, 0x9e3779b1)) >>> 0;

  const len = bytes.length;
  let i = 0;
  while (i + 3 < len) {
    h0 = Math.imul(rotl((h0 + bytes[i]) >>> 0, 13), 0x85ebca6b) >>> 0;
    h1 = Math.imul(rotl((h1 + bytes[i + 1]) >>> 0, 17), 0xc2b2ae35) >>> 0;
    h2 = Math.imul(rotl((h2 + bytes[i + 2]) >>> 0, 11), 0x27d4eb2f) >>> 0;
    h3 = Math.imul(rotl((h3 + bytes[i + 3]) >>> 0, 19), 0x165667b1) >>> 0;
    h0 ^= h2;
    h1 ^= h3;
    h2 ^= h0 >>> 7;
    h3 ^= h1 >>> 5;
    i += 4;
  }
  while (i < len) {
    h0 = Math.imul(rotl((h0 ^ bytes[i]) >>> 0, 7), 0x85ebca6b) >>> 0;
    h1 = (h1 + h0) >>> 0;
    i++;
  }

  h0 = fmix32(h0 ^ h1 ^ len);
  h1 = fmix32(h1 ^ h2 ^ saltA);
  h2 = fmix32(h2 ^ h3 ^ saltB);
  h3 = fmix32(h3 ^ h0 ^ (saltA + saltB));

  return [h0, h1, h2, h3];
}

function hashStringTo4Words(str, salt = 0) {
  const bytes = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes[i * 2] = code & 0xff;
    bytes[i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return hashBytesTo4Words(bytes, salt, str.length);
}

// --- Координаты и 6-раундовая сеть Фейстеля по модулю 82 ---

function coordsToLoc(wall, shelf, vol, page) {
  return (((wall - 1) * LIMITS.shelves + (shelf - 1)) * LIMITS.volumes + (vol - 1)) * LIMITS.pages + (page - 1);
}

function roundMask(half, round, loc) {
  const [h0, h1, h2, h3] = hashBytesTo4Words(half, round + 1, loc + 1);
  const next = sfc32(h0, h1, h2, h3);
  // Прогрев состояния генератора
  for (let i = 0; i < 12; i++) next();
  const mask = new Uint8Array(HALF_LEN);
  for (let i = 0; i < HALF_LEN; i++) {
    mask[i] = next() % BASE;
  }
  return mask;
}

function feistelForward(digits, loc) {
  let L = digits.slice(0, HALF_LEN);
  let R = digits.slice(HALF_LEN, PAGE_LEN);
  for (let r = 0; r < FEISTEL_ROUNDS; r++) {
    const mask = roundMask(R, r, loc);
    const nextR = new Uint8Array(HALF_LEN);
    for (let i = 0; i < HALF_LEN; i++) {
      const s = L[i] + mask[i];
      nextR[i] = s >= BASE ? s - BASE : s;
    }
    L = R;
    R = nextR;
  }
  const out = new Uint8Array(PAGE_LEN);
  out.set(L, 0);
  out.set(R, HALF_LEN);
  return out;
}

function feistelInverse(digits, loc) {
  let L = digits.slice(0, HALF_LEN);
  let R = digits.slice(HALF_LEN, PAGE_LEN);
  for (let r = FEISTEL_ROUNDS - 1; r >= 0; r--) {
    const mask = roundMask(L, r, loc);
    const prevL = new Uint8Array(HALF_LEN);
    for (let i = 0; i < HALF_LEN; i++) {
      const d = R[i] - mask[i];
      prevL[i] = d < 0 ? d + BASE : d;
    }
    R = L;
    L = prevL;
  }
  const out = new Uint8Array(PAGE_LEN);
  out.set(L, 0);
  out.set(R, HALF_LEN);
  return out;
}

function digitsToString(digits) {
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    out += ALPHA[digits[i]];
  }
  return out;
}

function stringToDigits(str) {
  const digits = new Uint8Array(PAGE_LEN);
  for (let i = 0; i < PAGE_LEN; i++) {
    const code = CHAR_MAP.get(str[i]);
    digits[i] = code === undefined ? 0 : code;
  }
  return digits;
}

function clampInt(val, min, max, fallback = min) {
  const n = Number.parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// --- Публичный API ---

export function normalizeQuery(text) {
  let out = '';
  for (const ch of String(text ?? '').toLowerCase()) {
    if (CHAR_MAP.has(ch)) {
      out += ch;
      if (out.length === PAGE_LEN) break;
    }
  }
  return out;
}

export function clampAddress({ hex = '1', wall = 1, shelf = 1, vol = 1, page = 1 } = {}) {
  return {
    hex: normalizeHex(hex),
    wall: clampInt(wall, 1, LIMITS.walls),
    shelf: clampInt(shelf, 1, LIMITS.shelves),
    vol: clampInt(vol, 1, LIMITS.volumes),
    page: clampInt(page, 1, LIMITS.pages),
  };
}

export function getPage(addr) {
  const a = clampAddress(addr);
  const loc = coordsToLoc(a.wall, a.shelf, a.vol, a.page);
  const rawDigits = bigIntToDigits(hexToBigInt(a.hex));
  const permuted = feistelForward(rawDigits, loc);
  return digitsToString(permuted);
}

export function findPageForText(query, { mode = 'noise', wall, shelf, vol, page } = {}) {
  const norm = normalizeQuery(query);
  if (!norm) return null;

  const actualMode = mode === 'spaces' ? 'spaces' : 'noise';
  let pos = 0;
  let fullPage = '';

  if (actualMode === 'spaces') {
    pos = 0;
    fullPage = norm + ' '.repeat(PAGE_LEN - norm.length);
  } else {
    const [h0, h1, h2, h3] = hashStringTo4Words(norm, 0x51a7f3);
    const next = sfc32(h0, h1, h2, h3);
    for (let i = 0; i < 12; i++) next();
    const maxPos = PAGE_LEN - norm.length;
    pos = maxPos > 0 ? next() % (maxPos + 1) : 0;
    let prefix = '';
    for (let i = 0; i < pos; i++) prefix += ALPHA[next() % BASE];
    const rem = maxPos - pos;
    let suffix = '';
    for (let i = 0; i < rem; i++) suffix += ALPHA[next() % BASE];
    fullPage = prefix + norm + suffix;
  }

  const [p0, p1, p2, p3] = hashStringTo4Words(fullPage, 0x9b1c2d);
  const finalWall = wall !== undefined ? clampInt(wall, 1, LIMITS.walls) : (p0 % LIMITS.walls) + 1;
  const finalShelf = shelf !== undefined ? clampInt(shelf, 1, LIMITS.shelves) : (p1 % LIMITS.shelves) + 1;
  const finalVol = vol !== undefined ? clampInt(vol, 1, LIMITS.volumes) : (p2 % LIMITS.volumes) + 1;
  const finalPage = page !== undefined ? clampInt(page, 1, LIMITS.pages) : (p3 % LIMITS.pages) + 1;

  const loc = coordsToLoc(finalWall, finalShelf, finalVol, finalPage);
  const pageDigits = stringToDigits(fullPage);
  const rawDigits = feistelInverse(pageDigits, loc);
  const hex = bigIntToHex(digitsToBigInt(rawDigits));

  return {
    hex,
    wall: finalWall,
    shelf: finalShelf,
    vol: finalVol,
    page: finalPage,
    pos,
    len: norm.length,
    normalized: norm,
    mode: actualMode,
  };
}

export function randomAddress({ hexLength = 16 } = {}) {
  const b36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  const len = Math.max(1, hexLength);
  let hex = b36[1 + Math.floor(Math.random() * 35)];
  for (let i = 1; i < len; i++) {
    hex += b36[Math.floor(Math.random() * 36)];
  }
  return {
    hex,
    wall: 1 + Math.floor(Math.random() * LIMITS.walls),
    shelf: 1 + Math.floor(Math.random() * LIMITS.shelves),
    vol: 1 + Math.floor(Math.random() * LIMITS.volumes),
    page: 1 + Math.floor(Math.random() * LIMITS.pages),
  };
}

export function stepAddress(addr, delta = 1) {
  const a = clampAddress(addr);
  const loc = coordsToLoc(a.wall, a.shelf, a.vol, a.page);
  const nextLoc = Math.max(0, Math.min(TOTAL_LOCS - 1, loc + Math.trunc(delta)));

  const page = (nextLoc % LIMITS.pages) + 1;
  let rem = Math.floor(nextLoc / LIMITS.pages);
  const vol = (rem % LIMITS.volumes) + 1;
  rem = Math.floor(rem / LIMITS.volumes);
  const shelf = (rem % LIMITS.shelves) + 1;
  rem = Math.floor(rem / LIMITS.shelves);
  const wall = rem + 1;

  return { hex: a.hex, wall, shelf, vol, page };
}

export function formatHexShort(hex, edge = 8) {
  const norm = normalizeHex(hex);
  if (norm.length <= edge * 2 + 3) return norm;
  return `${norm.slice(0, edge)}…${norm.slice(-edge)}`;
}

export const FLOOR_STRIDE = 1000003n;

export function moveHex(hexStr, direction) {
  let delta = 0n;
  if (direction === 'north') delta = 1n;
  else if (direction === 'south') delta = -1n;
  else if (direction === 'up') delta = FLOOR_STRIDE;
  else if (direction === 'down') delta = -FLOOR_STRIDE;
  else return normalizeHex(hexStr);

  const cur = hexToBigInt(hexStr);
  let next = (cur + delta) % MAX_VALUE;
  if (next < 0n) next += MAX_VALUE;
  return bigIntToHex(next);
}
