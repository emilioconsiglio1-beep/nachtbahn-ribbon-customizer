// Shared rules for the Nachtbahn ribbon customizer.
// No UI and no disk access in here, so the server and the tests can both use it.

export const KEY_W = 2048;
export const KEY_H = 464;

export const MOD_ID = 'ribbon-customizer';
export const MOD_NAME = 'My ribbon';
export const MOD_ABOUT = 'Your own picture, background color and text on the ribbon of the key.';

// The charm is a second mod. A mod with main.js (code) runs only in the modded
// game, and the normal game loads skins only from mods without code. Two mods
// keep the ribbon in the normal game and add the charm in the modded game.
export const CHARM_MOD_ID = 'ribbon-customizer-charm';
export const CHARM_MOD_NAME = 'My charm';
export const CHARM_ABOUT = 'Your own Blender model as the charm on the key, in the place of the steel tag. Shows in the modded game.';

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

// The manifest of the charm mod: no skins, so the game takes it as a code mod.
export function buildCharmModJson() {
  return {
    name: CHARM_MOD_NAME,
    author: '',
    version: '1.0',
    about: CHARM_ABOUT,
  };
}

// A state of mods.json as the game writes it (electron/modbox.cjs, DEF).
export function emptyState() {
  return {
    goto: false, v: 1, on: {}, order: [], seen: {}, mine: {}, from: {}, values: {},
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

// ---- Blender model (GLB) for the charm on the key --------------------------
export const CHARM_FILE = 'charm.glb';
export const CHARM_MAX_BYTES = 60e6;       // the game's limit for one GLB file (modfile.cjs)
export const CHARM_MAX_TRIANGLES = 100000; // game.bike.charm: "more than 100,000 triangles"
export const CHARM_MAX_LENGTH = 0.2;       // metres; the game refuses a longer charm
export const CHARM_MAX_HALF_WIDTH = 0.1;   // metres; half the width

// The code of the mod when a charm is saved. It hangs the model on the key, in
// the place of the steel tag. The game needs main.js to begin with "export".
export const CHARM_MAIN = `// Hangs the Blender model charm.glb on the key, in the place of the steel tag.
// charm.glb: metres. The hole for the ring is at 0, 0, 0, and the charm hangs down (-y).
export default async function (game, mod) {
  const model = await game.model('charm.glb')
  game.bike.charm(model, { name: 'My charm', weight: 20 })
}
`;

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// Column-major 4 x 4 matrices, as glTF uses them.
function mulMat(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  }
  return o;
}

function localMat(n) {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.slice();
  const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function xform(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

const cm = v => String(Math.round(v * 1000) / 10);

// Checks a Blender GLB model with the same limits the game uses for the charm
// (electron/modfile.cjs and game.bike.charm). Returns { ok, info, why }.
export function checkCharm(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const no = why => ({ ok: false, why });
  if (b.length > CHARM_MAX_BYTES) return no('The model is too large. The game allows 60 MB for one model.');
  if (b.length < 20 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'glTF') {
    return no('The file is not a GLB model. In Blender: File, Export, glTF 2.0, glTF Binary (.glb).');
  }
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(4, true) !== 2) return no('The model is not glTF 2.0. Export it from Blender as glTF Binary (.glb).');
  const total = Math.min(dv.getUint32(8, true), b.length);
  if (total < 20) return no('The model file is damaged.');
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLen > total) return no('The model file is damaged.');
  let g;
  try { g = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jsonLen))); } catch { return no('The model cannot be read. Export it from Blender again.'); }
  if (!g || typeof g !== 'object') return no('The model cannot be read. Export it from Blender again.');
  for (const k of ['buffers', 'images']) {
    for (const o of Array.isArray(g[k]) ? g[k] : []) {
      if (o && typeof o.uri === 'string' && !/^data:/.test(o.uri)) {
        return no('The model points to other files. Export it from Blender as one GLB with everything inside.');
      }
    }
  }

  // The BIN chunk holds the vertex data.
  let bin = null;
  for (let off = 20 + jsonLen; off + 8 <= total;) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    if (type === 0x004e4942 && off + 8 + len <= b.length) bin = b.subarray(off + 8, off + 8 + len);
    off += 8 + len + ((4 - (len % 4)) % 4);
  }
  const accs = Array.isArray(g.accessors) ? g.accessors : [];
  const bvs = Array.isArray(g.bufferViews) ? g.bufferViews : [];
  const nodes = Array.isArray(g.nodes) ? g.nodes : [];
  const meshes = Array.isArray(g.meshes) ? g.meshes : [];
  const scenes = Array.isArray(g.scenes) ? g.scenes : [];
  const bdv = bin ? new DataView(bin.buffer, bin.byteOffset, bin.byteLength) : null;
  let triangles = 0, got = 0;
  let minY = Infinity, maxY = -Infinity, maxX = 0;

  const add = (x, y, z) => {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (Math.abs(x) > maxX) maxX = Math.abs(x);
    if (Math.abs(z) > maxX) maxX = Math.abs(z);
  };

  function addMesh(meshIndex, m) {
    const mesh = meshes[meshIndex];
    if (!mesh || !Array.isArray(mesh.primitives)) return;
    for (const pr of mesh.primitives) {
      if (!pr || (pr.mode !== undefined && pr.mode !== 4)) continue; // 4 = triangles
      const pos = pr.attributes && accs[pr.attributes.POSITION];
      if (!pos || !pos.count) continue;
      const ind = pr.indices !== undefined ? accs[pr.indices] : null;
      triangles += Math.floor((ind && ind.count ? ind.count : pos.count) / 3);
      let done = false;
      if (bdv && pos.componentType === 5126 && pos.type === 'VEC3' && !pos.sparse) {
        const bv = bvs[pos.bufferView];
        const ibv = ind ? bvs[ind.bufferView] : null;
        const isz = ind && (ind.componentType === 5125 ? 4 : ind.componentType === 5123 ? 2 : ind.componentType === 5121 ? 1 : 0);
        if (bv && (!ind || (ibv && isz))) {
          const stride = bv.byteStride || 12;
          const p0 = (bv.byteOffset || 0) + (pos.byteOffset || 0);
          const n = Math.min(pos.count, 300000);
          if (p0 >= 0 && p0 + (n - 1) * stride + 12 <= bin.length) {
            if (ind) {
              const ib = (ibv.byteOffset || 0) + (ind.byteOffset || 0);
              if (ib >= 0 && ib + ind.count * isz <= bin.length) {
                for (let i = 0; i < ind.count; i++) {
                  const vi = isz === 4 ? bdv.getUint32(ib + i * 4, true) : isz === 2 ? bdv.getUint16(ib + i * 2, true) : bin[ib + i];
                  if (vi >= pos.count) continue;
                  const o = p0 + vi * stride;
                  add(...xform(m, bdv.getFloat32(o, true), bdv.getFloat32(o + 4, true), bdv.getFloat32(o + 8, true)));
                }
                done = true; got++;
              }
            } else {
              for (let i = 0; i < n; i++) {
                const o = p0 + i * stride;
                add(...xform(m, bdv.getFloat32(o, true), bdv.getFloat32(o + 4, true), bdv.getFloat32(o + 8, true)));
              }
              done = true; got++;
            }
          }
        }
      }
      // Fallback: the box the file gives for its vertices.
      if (!done && Array.isArray(pos.min) && Array.isArray(pos.max) && pos.min.length === 3 && pos.max.length === 3) {
        for (const x of [pos.min[0], pos.max[0]]) for (const y of [pos.min[1], pos.max[1]]) for (const z of [pos.min[2], pos.max[2]]) {
          add(...xform(m, x, y, z));
        }
        got++;
      }
    }
  }

  function walk(i, parent, depth) {
    if (depth > 64 || !(i >= 0) || i >= nodes.length) return;
    const n = nodes[i];
    if (!n) return;
    const world = mulMat(parent, localMat(n));
    if (n.mesh !== undefined) addMesh(n.mesh, world);
    if (Array.isArray(n.children)) for (const c of n.children) walk(c, world, depth + 1);
  }

  const roots = (scenes[0] && Array.isArray(scenes[0].nodes)) ? scenes[0].nodes : nodes.map((_, i) => i).filter(i => !nodes.some(p => p && Array.isArray(p.children) && p.children.includes(i)));
  for (const r of roots) walk(r, IDENT, 0);

  if (triangles === 0) return no('The model has no triangles. Export your object from Blender as glTF Binary (.glb).');
  if (triangles > CHARM_MAX_TRIANGLES) {
    return no(`The model has ${triangles.toLocaleString('en-US')} triangles. The game allows at most ${CHARM_MAX_TRIANGLES.toLocaleString('en-US')}. A few thousand are plenty.`);
  }
  const info = { triangles, lengthCm: null, widthCm: null };
  if (got) {
    const length = maxY - minY, width = maxX * 2;
    if (length > CHARM_MAX_LENGTH || maxX > CHARM_MAX_HALF_WIDTH) {
      return no(`The charm is ${cm(length)} cm long and ${cm(width)} cm wide. It hangs on a key: make it about 5 cm long (0.05 m), 2 to 4 cm wide and at most 1.2 cm thick. Scale it in Blender (S) and export it again.`);
    }
    info.lengthCm = Math.round(length * 1000) / 10;
    info.widthCm = Math.round(width * 1000) / 10;
  }
  return { ok: true, info };
}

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
