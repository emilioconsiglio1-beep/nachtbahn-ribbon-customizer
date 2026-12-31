// Nachtbahn ribbon customizer: a small local server that serves the page and
// writes the picture into the mods folder of the game.
// Run: bun run customizer/server.js        (or the built RibbonCustomizer.exe)

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pageHtml from './page.html' with { type: 'text' };
import {
  KEY_W, KEY_H, MOD_ID, CHARM_MOD_ID, CHARM_FILE, CHARM_MAIN,
  buildModJson, buildCharmModJson, checkImage, checkCharm, readModsState, setEnabled,
} from './ribbon.js';

const MAX_BODY = 120e6; // a 2048 x 464 PNG, a small preview and a GLB model of up to 60 MB, with room to spare

export function defaultDataDir() {
  const appData = process.env.APPDATA;
  return appData ? join(appData, 'nachtbahn') : join(homedir(), '.nachtbahn');
}

// True while a Nachtbahn process is open. Writing mods.json then would be
// overwritten by the game when it exits, so we wait until it is closed.
export function gameRunning() {
  if (process.platform !== 'win32') return false;
  try {
    const r = Bun.spawnSync(['tasklist', '/FI', 'IMAGENAME eq NACHTBAHN.exe', '/NH', '/FO', 'CSV']);
    const out = r.stdout ? new TextDecoder().decode(r.stdout) : '';
    return /NACHTBAHN\.exe/i.test(out);
  } catch {
    return false;
  }
}

const modJsonText = JSON.stringify(buildModJson(), null, 1) + '\n';
const charmJsonText = JSON.stringify(buildCharmModJson(), null, 1) + '\n';

function charmDir(dataDir) {
  return join(dataDir, 'mods', CHARM_MOD_ID);
}

function modsJsonPath(dataDir) {
  return join(dataDir, 'mods.json');
}

function readState(dataDir) {
  let text = '';
  try { text = readFileSync(modsJsonPath(dataDir), 'utf8'); } catch { /* first start */ }
  return readModsState(text);
}

function saveState(dataDir, state) {
  const file = modsJsonPath(dataDir);
  const tmp = file + '.ribbon-tmp';
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, file);
}

function decodeBase64(text) {
  if (typeof text !== 'string' || !text) return null;
  try { return new Uint8Array(Buffer.from(text, 'base64')); } catch { return null; }
}

// Writes the mod folder in one step: first into a hidden folder, then into place.
export function writeRibbonMod(dataDir, keyPng, picturePng) {
  const modsRoot = join(dataDir, 'mods');
  mkdirSync(modsRoot, { recursive: true });
  const files = [['mod.json', Buffer.from(modJsonText, 'utf8')], ['key.png', Buffer.from(keyPng)]];
  if (picturePng) files.push(['picture.png', Buffer.from(picturePng)]);
  const tmp = join(modsRoot, '.ribbon-new-' + Math.random().toString(16).slice(2, 10));
  const dest = join(modsRoot, MOD_ID);
  try {
    mkdirSync(tmp, { recursive: true });
    for (const [name, bytes] of files) writeFileSync(join(tmp, name), bytes);
    rmSync(dest, { recursive: true, force: true });
    renameSync(tmp, dest);
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  saveState(dataDir, setEnabled(readState(dataDir), MOD_ID, true));
}

// Writes the charm mod folder (charm.glb, main.js, mod.json) and switches it on.
function writeCharmFiles(dataDir, charmBytes) {
  const modsRoot = join(dataDir, 'mods');
  mkdirSync(modsRoot, { recursive: true });
  const files = [
    [CHARM_FILE, Buffer.from(charmBytes)],
    ['main.js', Buffer.from(CHARM_MAIN, 'utf8')],
    ['mod.json', Buffer.from(charmJsonText, 'utf8')],
  ];
  const tmp = join(modsRoot, '.ribbon-new-' + Math.random().toString(16).slice(2, 10));
  const dest = charmDir(dataDir);
  try {
    mkdirSync(tmp, { recursive: true });
    for (const [name, bytes] of files) writeFileSync(join(tmp, name), bytes);
    rmSync(dest, { recursive: true, force: true });
    renameSync(tmp, dest);
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  saveState(dataDir, setEnabled(readState(dataDir), CHARM_MOD_ID, true));
}

// charm: undefined keeps the saved charm, null removes it, bytes replace it.
export function writeCharmMod(dataDir, charm = undefined) {
  if (charm === undefined) return;
  if (charm) {
    writeCharmFiles(dataDir, charm);
    return;
  }
  rmSync(charmDir(dataDir), { recursive: true, force: true });
  saveState(dataDir, setEnabled(readState(dataDir), CHARM_MOD_ID, false));
}

function savedCharm(dataDir) {
  if (existsSync(join(charmDir(dataDir), CHARM_FILE))) return true;
  // A ribbon mod of the first charm version held charm.glb and main.js itself.
  try { return checkCharm(readFileSync(join(dataDir, 'mods', MOD_ID, CHARM_FILE))).ok; } catch { return false; }
}

// Moves the charm out of the ribbon folder of the first charm version: the
// ribbon mod goes back to a skin (normal game), the charm gets its own mod.
export function migrateOldCharm(dataDir) {
  const ribbonDir = join(dataDir, 'mods', MOD_ID);
  const oldCharm = join(ribbonDir, CHARM_FILE);
  if (!existsSync(oldCharm)) return false;
  let charmBytes = null;
  try {
    const old = readFileSync(oldCharm);
    if (checkCharm(old).ok) charmBytes = old;
  } catch { /* unreadable old charm */ }
  try {
    const key = readFileSync(join(ribbonDir, 'key.png'));
    let picture = null;
    try { picture = readFileSync(join(ribbonDir, 'picture.png')); } catch { /* no preview */ }
    if (checkImage(key, KEY_W, KEY_H).ok) {
      const pic = picture && checkImage(picture).ok ? picture : null;
      writeRibbonMod(dataDir, key, pic);
    }
  } catch { /* no saved ribbon */ }
  if (charmBytes) writeCharmFiles(dataDir, charmBytes);
  return true;
}

export function removeRibbonMod(dataDir) {
  saveState(dataDir, setEnabled(readState(dataDir), MOD_ID, false));
}

export function startServer({ dataDir = defaultDataDir(), openBrowser = true, checkGame = gameRunning } = {}) {
  const json = (data, status = 200) => new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const path = url.pathname;

      if (req.method === 'GET' && path === '/') {
        return new Response(pageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }

      if (req.method === 'GET' && path === '/api/status') {
        const state = readState(dataDir);
        return json({
          modsDir: join(dataDir, 'mods'),
          gameRunning: !!checkGame(),
          installed: existsSync(join(dataDir, 'mods', MOD_ID, 'key.png')),
          charm: savedCharm(dataDir),
          enabled: !!state.on[MOD_ID],
        });
      }

      if (req.method === 'GET' && path === '/api/current') {
        try {
          const png = readFileSync(join(dataDir, 'mods', MOD_ID, 'key.png'));
          return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
        } catch {
          return json({ ok: false, why: 'no ribbon yet' }, 404);
        }
      }

      if (req.method === 'POST' && path === '/api/apply') {
        if (checkGame()) return json({ ok: false, why: 'game-running' }, 409);
        let body;
        try { body = await req.json(); } catch { return json({ ok: false, why: 'Bad request.' }, 400); }
        const key = decodeBase64(body && body.key);
        const keyCheck = key && checkImage(key, KEY_W, KEY_H);
        if (!keyCheck || !keyCheck.ok) {
          return json({ ok: false, why: (keyCheck && keyCheck.why) || 'The ribbon picture is missing.' }, 400);
        }
        let picture = null;
        if (body && body.picture) {
          picture = decodeBase64(body.picture);
          const pictureCheck = picture && checkImage(picture);
          if (!pictureCheck || !pictureCheck.ok) picture = null;
        }
        // charm: missing = keep the saved model, null = remove it, text = new model.
        let charm;
        if (body && 'charm' in body) {
          if (body.charm) {
            charm = decodeBase64(body.charm);
            const charmCheck = charm && checkCharm(charm);
            if (!charmCheck || !charmCheck.ok) {
              return json({ ok: false, why: (charmCheck && charmCheck.why) || 'The model is missing.' }, 400);
            }
          } else {
            charm = null;
          }
        }
        try {
          writeRibbonMod(dataDir, key, picture);
          writeCharmMod(dataDir, charm);
        } catch (e) {
          return json({ ok: false, why: 'The picture could not be saved to the mods folder.' }, 500);
        }
        return json({ ok: true, id: MOD_ID });
      }

      if (req.method === 'POST' && path === '/api/remove') {
        if (checkGame()) return json({ ok: false, why: 'game-running' }, 409);
        try {
          removeRibbonMod(dataDir);
        } catch (e) {
          return json({ ok: false, why: 'The mods folder could not be changed.' }, 500);
        }
        return json({ ok: true });
      }

      return json({ ok: false, why: 'not found' }, 404);
    },
  });

  if (!checkGame()) {
    try { migrateOldCharm(dataDir); } catch { /* keep the old layout */ }
  }
  const url = `http://127.0.0.1:${server.port}/`;
  if (openBrowser) openInBrowser(url);
  return { server, url, port: server.port, stop: () => server.stop(true) };
}

function openInBrowser(url) {
  try {
    if (process.platform === 'win32') Bun.spawn(['cmd', '/c', 'start', '', url], { stdout: 'ignore', stderr: 'ignore' });
    else if (process.platform === 'darwin') Bun.spawn(['open', url], { stdout: 'ignore', stderr: 'ignore' });
    else Bun.spawn(['xdg-open', url], { stdout: 'ignore', stderr: 'ignore' });
  } catch { /* the address is printed anyway */ }
}

function parseArgs(argv) {
  const out = { openBrowser: true, dataDir: defaultDataDir() };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--no-open') out.openBrowser = false;
    else if (argv[i] === '--dir' && argv[i + 1]) out.dataDir = argv[++i];
  }
  return out;
}

if (import.meta.main) {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(args.dataDir, { recursive: true });
  const { url } = startServer(args);
  console.log('Nachtbahn Ribbon Customizer is running.');
  console.log('Open this address in your browser: ' + url);
  console.log('Game data folder: ' + args.dataDir);
  console.log('Keep this window open while you use the page. Close it to stop.');
}
