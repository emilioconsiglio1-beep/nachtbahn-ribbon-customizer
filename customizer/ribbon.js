// Shared rules for the Nachtbahn ribbon customizer.
// No UI and no disk access in here, so the server and the tests can both use it.

export const KEY_W = 2048;
export const KEY_H = 464;

export const MOD_ID = 'ribbon-customizer';
export const MOD_NAME = 'My ribbon';
export const MOD_ABOUT = 'Your own picture on the ribbon of the key. Pick a picture in the Ribbon Customizer and it is on the ribbon.';

// The colour of the grey template (mods/templates/key.png). The game makes pixels
// near this colour transparent, so the normal ribbon shows through there.
export const TEMPLATE_GREY = [168, 173, 180];
// The game hides every pixel closer than 26 to the template grey. We move such
// pixels at least this far away, so a picture is never eaten by the template rule.
export const GREY_CLEAR = 28;

// The game's own file size limits for one picture (electron/modfile.cjs).
export const MAX_IMAGE_BYTES = 30e6;
export const MAX_IMAGE_SIDE = 8192;
export const MAX_IMAGE_PIXELS = 40e6;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// Reads the size out of a PNG. Returns { width, height } or null if this is no PNG.
export function pngSize(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b.length < 24) return null;
  for (let i = 0; i < 8; i++) if (b[i] !== PNG_SIGNATURE[i]) return null;
  if (String.fromCharCode(b[12], b[13], b[14], b[15]) !== 'IHDR') return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const width = dv.getUint32(16);
  const height = dv.getUint32(20);
  if (!width || !height) return null;
  return { width, height };
}

// The pictures the browser sends to the server, after they passed their checks.
export function checkImage(buf, wantWidth, wantHeight) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b.length > MAX_IMAGE_BYTES) return { ok: false, why: 'The picture is too large.' };
  const size = pngSize(b);
  if (!size) return { ok: false, why: 'The picture is not a PNG.' };
  if (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE || size.width * size.height > MAX_IMAGE_PIXELS) {
    return { ok: false, why: 'The picture is too large.' };
  }
  if (wantWidth && (size.width !== wantWidth || size.height !== wantHeight)) {
    return { ok: false, why: `The ribbon picture must be ${wantWidth} x ${wantHeight}.` };
  }
  return { ok: true, size };
}

// The manifest of our skin mod. The game reads it as "skins: [{ type: 'key' }]":
// type "key" is the ribbon on the key.
export function buildModJson() {
  return {
    name: MOD_NAME,
    author: '',
    version: '1.0',
    about: MOD_ABOUT,
    skins: [{ type: 'key', file: 'key.png' }],
  };
}

// A state of mods.json as the game writes it (electron/modbox.cjs, DEF).
export function emptyState() {
  return {
    v: 1, on: {}, order: [], seen: {}, mine: {}, from: {}, values: {},
    tune: {}, sets: [], dev: false, key: 'KeyG', run: null, last: null,
  };
}

// Reads mods.json. A missing or broken file gives a fresh state.
export function readModsState(text) {
  const s = emptyState();
  if (!text) return s;
  let j;
  try { j = JSON.parse(text); } catch { return s; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return s;
  for (const k of Object.keys(s)) {
    if (!(k in j)) continue;
    if (s[k] === null) { s[k] = j[k]; continue; }
    if (typeof j[k] === typeof s[k] && Array.isArray(j[k]) === Array.isArray(s[k])) s[k] = j[k];
  }
  return s;
}

// Switches our mod on or off. The game asks once for every mod found; a mod
// that was made on this PC is "mine" and needs no separate "agreed" entry.
export function setEnabled(state, id, on) {
  const s = {
    ...state,
    on: { ...state.on }, order: [...state.order], mine: { ...state.mine },
    seen: { ...state.seen },
  };
  if (on) {
    s.on[id] = true;
    s.mine[id] = true;
    if (!s.order.includes(id)) s.order.push(id);
  } else {
    delete s.on[id];
  }
  return s;
}
