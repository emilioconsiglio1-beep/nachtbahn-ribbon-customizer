// Checks for the ribbon customizer. Run: bun run customizer/test.js
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { MOD_ID, KEY_W, KEY_H, buildModJson, pngSize, readModsState, setEnabled } from './ribbon.js';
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

const dataDir = mkdtempSync(join(tmpdir(), 'nb-ribbon-'));
const initial = {
  v: 1, on: {}, order: [], seen: {}, mine: {}, from: {}, values: {},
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
  check('other settings are still kept', state2.tune.topSpeed === 350 && state2.key === 'KeyG');
  st = await (await api('/api/status')).json();
  check('status: installed but not enabled', st.installed === true && st.enabled === false, JSON.stringify(st));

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
