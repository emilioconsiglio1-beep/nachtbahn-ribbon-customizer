// Checks for the ribbon customizer. Run: bun run customizer/test.js
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { MOD_ID, CHARM_MOD_ID, KEY_W, KEY_H, buildModJson, buildCharmModJson, pngSize, readModsState, setEnabled, checkCharm, CHARM_MAIN } from './ribbon.js';
import { startServer } from './server.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const templatePng = join(root, 'mod', 'key.png');
const require = createRequire(import.meta.url);
const F = require(process.env.NB_MODFILE || join(tmpdir(), 'nb_asar', 'electron', 'modfile.cjs'));

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ok   ' + name);
  else { failed++; console.log('  FAIL ' + name + (extra ? ' -> ' + extra : '')); }
}

// Builds a small valid GLB model for the charm: a box 3 cm wide, 5 cm long and
// 1 cm thick. The hole for the ring is at (0, 0, 0) and the box hangs down (-y).
function buildGlb(json, bin) {
  let j = Buffer.from(JSON.stringify(json), 'utf8');
  const jp = (4 - (j.length % 4)) % 4;
  if (jp) j = Buffer.concat([j, Buffer.alloc(jp, 0x20)]);
  const bp = (4 - (bin.length % 4)) % 4;
  const body = bp ? Buffer.concat([bin, Buffer.alloc(bp)]) : bin;
  const out = Buffer.alloc(12 + 8 + j.length + 8 + body.length);
  out.write('glTF', 0, 'latin1');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(j.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  j.copy(out, 20);
  const bo = 20 + j.length;
  out.writeUInt32LE(body.length, bo);
  out.writeUInt32LE(0x004e4942, bo + 4);
  body.copy(out, bo + 8);
  return out;
}
function makeCharmGlb({ length = 0.05, width = 0.03, thick = 0.01, triangles = 0, external = false } = {}) {
  const hx = width / 2, hz = thick / 2;
  const v = [];
  for (const y of [0, -length]) for (const z of [-hz, hz]) for (const x of [-hx, hx]) v.push(x, y, z);
  const idx = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const count = triangles > 0 ? triangles * 3 : idx.length;
  const pos = new Float32Array(v);
  const ind = new Uint32Array(count);
  for (let i = 0; i < idx.length; i++) ind[i] = idx[i];
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(ind.buffer)]);
  const json = {
    asset: { version: '2.0', generator: 'ribbon-customizer test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.6, 0.2, 1], roughnessFactor: 0.5, metallicFactor: 0 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-hx, -length, -hz], max: [hx, 0, hz] },
      { bufferView: 1, componentType: 5125, count, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: ind.byteLength, target: 34963 },
    ],
    buffers: [external ? { byteLength: bin.length, uri: 'charm.bin' } : { byteLength: bin.length }],
  };
  return buildGlb(json, bin);
}

const dataDir = mkdtempSync(join(tmpdir(), 'nb-ribbon-'));
const initial = {
  goto: true, v: 1, on: {}, order: [], seen: {}, mine: {}, from: {}, values: {},
  tune: { topSpeed: 350, brakes: 1.5, power: 1.5 }, sets: [], dev: false, key: 'KeyG', run: null, last: null,
};
writeFileSync(join(dataDir, 'mods.json'), JSON.stringify(initial));

let running = false;
const srv = startServer({ dataDir, openBrowser: false, checkGame: () => running });
const api = (path, init) => fetch(srv.url.replace(/\/$/, '') + path, init);

try {
  console.log('page and status');
  const page = await api('/');
  const html = await page.text();
  check('page is served', page.status === 200 && html.includes('Ribbon Customizer'));
  check('page has background color and text controls', ['id="bg"', 'id="text"', 'id="font"', 'id="textColor"', 'id="textSize"', 'id="clearPic"', '<textarea id="text"', 'Drag the picture or a text', 'id="addText"', 'id="textChips"'].every(s => html.includes(s)));
  check('page has charm controls', ['id="charmFile"', 'id="clearCharm"', 'id="charmName"', 'Choose a Blender model'].every(s => html.includes(s)));

  let st = await (await api('/api/status')).json();
  check('status: not running, not installed', st.gameRunning === false && st.installed === false && st.enabled === false, JSON.stringify(st));

  console.log('apply a picture');
  const key = readFileSync(templatePng);
  const pngSizeInfo = pngSize(key);
  check('template is 2048 x 464', pngSizeInfo && pngSizeInfo.width === KEY_W && pngSizeInfo.height === KEY_H, JSON.stringify(pngSizeInfo));

  const thumb = readFileSync(join(root, 'customizer', 'test-thumb.png'));
  let res = await api('/api/apply', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key.toString('base64'), picture: thumb.toString('base64') }),
  });
  let j = await res.json();
  check('apply succeeds', res.status === 200 && j.ok === true, JSON.stringify(j));

  const modDir = join(dataDir, 'mods', MOD_ID);
  const names = existsSync(modDir) ? readdirSync(modDir).sort() : [];
  check('mod folder has mod.json, key.png, picture.png', JSON.stringify(names) === JSON.stringify(['key.png', 'mod.json', 'picture.png']), JSON.stringify(names));
  check('key.png in the mod is the sent picture', Buffer.compare(readFileSync(join(modDir, 'key.png')), key) === 0);
  check('no temp folders left behind', readdirSync(join(dataDir, 'mods')).every(n => !n.startsWith('.ribbon-new')), JSON.stringify(readdirSync(join(dataDir, 'mods'))));

  const state = JSON.parse(readFileSync(join(dataDir, 'mods.json'), 'utf8'));
  check('mod is switched on', state.on[MOD_ID] === true);
  check('mod is marked as mine (no extra agreement needed)', state.mine[MOD_ID] === true);
  check('mod is in the order list', state.order.includes(MOD_ID));
  check('other settings are kept', state.tune.topSpeed === 350 && state.key === 'KeyG' && state.dev === false);
  check('the goto setting of the game is kept', state.goto === true, String(state.goto));

  console.log('the game accepts the mod folder');
  const files = readdirSync(modDir).map(n => [n, readFileSync(join(modDir, n))]);
  const look = F.look(files);
  check('look() says ok', look.ok === true, look.why);
  if (look.ok) {
    check('kind is skin', look.kind === 'skin', look.kind);
    check('one key skin on key.png', look.m.skins.length === 1 && look.m.skins[0].type === 'key' && look.m.skins[0].files[0].file === 'key.png', JSON.stringify(look.m.skins));
    check('mod has its preview picture', look.m.picture === 'picture.png', look.m.picture);
    check('mod has its name', look.m.name === buildModJson().name, look.m.name);
    check('game would take it as enabled and agreed', !!state.on[MOD_ID] && (state.mine[MOD_ID] === true || state.seen[MOD_ID] === look.hash));
  }

  console.log('charm from Blender');
  const charm = makeCharmGlb();
  const ci = checkCharm(charm);
  check('charm check reads the test model', ci.ok === true && ci.info && ci.info.triangles === 12 && Math.abs(ci.info.lengthCm - 5) < 0.01 && Math.abs(ci.info.widthCm - 3) < 0.01, JSON.stringify(ci));
  check('charm check refuses a file that is not a model', checkCharm(Buffer.from('not a model')).ok === false);
  check('main.js begins with export', F.firstWord(CHARM_MAIN) === 'export', F.firstWord(CHARM_MAIN));

  res = await api('/api/apply', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key.toString('base64'), picture: thumb.toString('base64'), charm: charm.toString('base64') }),
  });
  j = await res.json();
  check('apply with a GLB model succeeds', res.status === 200 && j.ok === true, JSON.stringify(j));
  const names2 = readdirSync(modDir).sort();
  check('ribbon mod stays a skin mod: path is not replaced', JSON.stringify(names2) === JSON.stringify(['key.png', 'mod.json', 'picture.png']), JSON.stringify(names2));
  const lookR = F.look(readdirSync(modDir).map(n => [n, readFileSync(join(modDir, n))]));
  check('ribbon mod works in the normal game (kind skin)', lookR.ok === true && lookR.kind === 'skin', (lookR.why || lookR.kind));
  const charmModDir = join(dataDir, 'mods', CHARM_MOD_ID);
  const charmNames = existsSync(charmModDir) ? readdirSync(charmModDir).sort() : [];
  check('charm mod folder has charm.glb, main.js, mod.json', JSON.stringify(charmNames) === JSON.stringify(['charm.glb', 'main.js', 'mod.json']), JSON.stringify(charmNames));
  check('charm.glb in the charm mod is the sent model', existsSync(join(charmModDir, 'charm.glb')) && Buffer.compare(readFileSync(join(charmModDir, 'charm.glb')), charm) === 0);
  const mainJs = existsSync(join(charmModDir, 'main.js')) ? readFileSync(join(charmModDir, 'main.js'), 'utf8') : '';
  check('main.js hangs the model on the key', mainJs.includes("game.model('charm.glb')") && mainJs.includes('game.bike.charm(model'), mainJs);
  const lookC = F.look(charmNames.map(n => [n, readFileSync(join(charmModDir, n))]));
  check('game accepts the charm mod', lookC.ok === true, lookC.why);
  if (lookC.ok) {
    check('charm mod is a code mod with main.js', lookC.kind === 'code' && lookC.m.main === 'main.js', lookC.kind + '/' + lookC.m.main);
    check('charm mod has its name and no skins', lookC.m.name === buildCharmModJson().name && lookC.m.skins.length === 0, lookC.m.name + '/' + lookC.m.skins.length);
    const stateC = JSON.parse(readFileSync(join(dataDir, 'mods.json'), 'utf8'));
    check('charm mod is switched on, mine and in the order list', stateC.on[CHARM_MOD_ID] === true && stateC.mine[CHARM_MOD_ID] === true && stateC.order.includes(CHARM_MOD_ID), JSON.stringify({ on: stateC.on, mine: stateC.mine, order: stateC.order }));
  }
  check('no temp folders left behind after the charm', readdirSync(join(dataDir, 'mods')).every(n => !n.startsWith('.ribbon-new')), JSON.stringify(readdirSync(join(dataDir, 'mods'))));
  st = await (await api('/api/status')).json();
  check('status shows the saved charm', st.charm === true, JSON.stringify(st));

  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.toString('base64') }) });
  j = await res.json();
  check('apply without a charm field succeeds', res.status === 200 && j.ok === true, JSON.stringify(j));
  check('saved charm is kept when no new model is sent', existsSync(join(charmModDir, 'charm.glb')) && existsSync(join(charmModDir, 'main.js')) && Buffer.compare(readFileSync(join(charmModDir, 'charm.glb')), charm) === 0);

  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.toString('base64'), charm: Buffer.from('not a model').toString('base64') }) });
  j = await res.json();
  check('a file that is not a GLB is refused', res.status === 400 && /GLB/.test(j.why), JSON.stringify(j));
  check('old charm is still there after a bad model', existsSync(join(charmModDir, 'charm.glb')) && Buffer.compare(readFileSync(join(charmModDir, 'charm.glb')), charm) === 0);

  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.toString('base64'), charm: makeCharmGlb({ length: 0.3 }).toString('base64') }) });
  j = await res.json();
  check('a charm that is too long is refused with a hint', res.status === 400 && /30 cm long/.test(j.why) && /5 cm/.test(j.why), JSON.stringify(j));

  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.toString('base64'), charm: makeCharmGlb({ triangles: 100001 }).toString('base64') }) });
  j = await res.json();
  check('a charm with too many triangles is refused', res.status === 400 && /100,000/.test(j.why), JSON.stringify(j));

  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.toString('base64'), charm: makeCharmGlb({ external: true }).toString('base64') }) });
  j = await res.json();
  check('a model with files outside the GLB is refused', res.status === 400 && /other files/.test(j.why), JSON.stringify(j));

  res = await api('/api/apply', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: key.toString('base64'), picture: thumb.toString('base64'), charm: null }),
  });
  j = await res.json();
  check('apply with charm: null removes the charm', res.status === 200 && j.ok === true, JSON.stringify(j));
  check('charm mod folder is gone', !existsSync(charmModDir));
  const stateR = JSON.parse(readFileSync(join(dataDir, 'mods.json'), 'utf8'));
  check('charm mod is switched off', !(CHARM_MOD_ID in stateR.on) && stateR.on[MOD_ID] === true, JSON.stringify(stateR.on));
  const names3 = readdirSync(modDir).sort();
  check('ribbon mod folder is still ribbon only', JSON.stringify(names3) === JSON.stringify(['key.png', 'mod.json', 'picture.png']), JSON.stringify(names3));
  const lookS = F.look(readdirSync(modDir).map(n => [n, readFileSync(join(modDir, n))]));
  check('game accepts the ribbon-only mod again', lookS.ok === true && lookS.kind === 'skin', (lookS.why || lookS.kind));
  st = await (await api('/api/status')).json();
  check('status shows no charm', st.charm === false, JSON.stringify(st));

  console.log('project mod folder matches');
  check('mod/mod.json equals the manifest the customizer writes', readFileSync(join(root, 'mod', 'mod.json'), 'utf8') === JSON.stringify(buildModJson(), null, 1) + '\n');

  console.log('current ribbon');
  res = await api('/api/current');
  check('current returns key.png', res.status === 200 && (res.headers.get('content-type') || '').includes('image/png'));
  st = await (await api('/api/status')).json();
  check('status: installed and enabled', st.installed === true && st.enabled === true, JSON.stringify(st));

  console.log('wrong pictures are refused');
  const notPng = Buffer.from('this is not a picture');
  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: notPng.toString('base64') }) });
  check('a file that is not a PNG is refused', res.status === 400, String(res.status));
  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: thumb.toString('base64') }) });
  j = await res.json();
  check('wrong size PNG is refused', res.status === 400 && /2048 x 464/.test(j.why), JSON.stringify(j));
  check('old ribbon is still there', Buffer.compare(readFileSync(join(modDir, 'key.png')), key) === 0);

  console.log('game running');
  running = true;
  res = await api('/api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key.toString('base64') }) });
  j = await res.json();
  check('apply refused while the game runs', res.status === 409 && j.why === 'game-running', JSON.stringify(j));
  res = await api('/api/remove', { method: 'POST' });
  check('remove refused while the game runs', res.status === 409, String(res.status));
  running = false;

  console.log('remove the custom ribbon');
  res = await api('/api/remove', { method: 'POST' });
  j = await res.json();
  check('remove succeeds', res.status === 200 && j.ok === true, JSON.stringify(j));
  const state2 = JSON.parse(readFileSync(join(dataDir, 'mods.json'), 'utf8'));
  check('mod is switched off', !(MOD_ID in state2.on));
  check('mod folder is still there', existsSync(join(modDir, 'key.png')) && statSync(join(modDir, 'key.png')).size === key.length);
  check('other settings are still kept', state2.tune.topSpeed === 350 && state2.key === 'KeyG' && state2.goto === true);
  st = await (await api('/api/status')).json();
  check('status: installed but not enabled', st.installed === true && st.enabled === false, JSON.stringify(st));

  console.log('old single-folder charm is moved to its own mod');
  const oldDir = mkdtempSync(join(tmpdir(), 'nb-old-'));
  const oldRibbon = join(oldDir, 'mods', MOD_ID);
  mkdirSync(oldRibbon, { recursive: true });
  writeFileSync(join(oldRibbon, 'key.png'), key);
  writeFileSync(join(oldRibbon, 'picture.png'), thumb);
  writeFileSync(join(oldRibbon, 'mod.json'), JSON.stringify(buildModJson(), null, 1) + '\n');
  writeFileSync(join(oldRibbon, 'charm.glb'), charm);
  writeFileSync(join(oldRibbon, 'main.js'), CHARM_MAIN);
  writeFileSync(join(oldDir, 'mods.json'), JSON.stringify({ ...initial, on: { [MOD_ID]: true }, mine: { [MOD_ID]: true }, order: [MOD_ID] }));
  const srvOld = startServer({ dataDir: oldDir, openBrowser: false, checkGame: () => false });
  try {
    const namesOld = readdirSync(oldRibbon).sort();
    check('ribbon folder loses charm.glb and main.js', JSON.stringify(namesOld) === JSON.stringify(['key.png', 'mod.json', 'picture.png']), JSON.stringify(namesOld));
    check('ribbon picture and preview are kept', Buffer.compare(readFileSync(join(oldRibbon, 'key.png')), key) === 0 && Buffer.compare(readFileSync(join(oldRibbon, 'picture.png')), thumb) === 0);
    const oldCharmDir = join(oldDir, 'mods', CHARM_MOD_ID);
    const namesOldC = existsSync(oldCharmDir) ? readdirSync(oldCharmDir).sort() : [];
    check('charm moves to its own mod folder', JSON.stringify(namesOldC) === JSON.stringify(['charm.glb', 'main.js', 'mod.json']), JSON.stringify(namesOldC));
    check('moved charm model is the same', existsSync(join(oldCharmDir, 'charm.glb')) && Buffer.compare(readFileSync(join(oldCharmDir, 'charm.glb')), charm) === 0);
    const lookOldR = F.look(readdirSync(oldRibbon).map(n => [n, readFileSync(join(oldRibbon, n))]));
    check('moved ribbon mod is a skin mod', lookOldR.ok === true && lookOldR.kind === 'skin', (lookOldR.why || lookOldR.kind));
    const lookOldC = F.look(namesOldC.map(n => [n, readFileSync(join(oldCharmDir, n))]));
    check('moved charm mod is a code mod', lookOldC.ok === true && lookOldC.kind === 'code', (lookOldC.why || lookOldC.kind));
    const stateOld = JSON.parse(readFileSync(join(oldDir, 'mods.json'), 'utf8'));
    check('both mods are on, mine and in the order list', stateOld.on[MOD_ID] === true && stateOld.on[CHARM_MOD_ID] === true && stateOld.mine[CHARM_MOD_ID] === true && stateOld.order.includes(CHARM_MOD_ID), JSON.stringify({ on: stateOld.on, order: stateOld.order }));
    const stOld = await (await fetch(srvOld.url + 'api/status')).json();
    check('status shows the moved charm', stOld.charm === true, JSON.stringify(stOld));
  } finally {
    srvOld.stop();
    rmSync(oldDir, { recursive: true, force: true });
  }

  console.log('helping functions');
  check('readModsState survives broken JSON', readModsState('{oops').v === 1);
  const s3 = setEnabled(readModsState('{"v":1,"on":{"other":true},"order":["other"]}'), MOD_ID, true);
  check('setEnabled adds our mod and keeps other mods', s3.on.other === true && s3.on[MOD_ID] === true && s3.order.join() === 'other,' + MOD_ID, JSON.stringify(s3));
  const s4 = setEnabled(s3, MOD_ID, false);
  check('setEnabled(false) only removes our mod', s4.on.other === true && !(MOD_ID in s4.on));
} finally {
  srv.stop();
  rmSync(dataDir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
