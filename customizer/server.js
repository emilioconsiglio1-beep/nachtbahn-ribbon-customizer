// Nachtbahn ribbon customizer: a small local server that serves the page and
// writes the picture into the mods folder of the game.
// Run: bun run customizer/server.js        (or the built RibbonCustomizer.exe)

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pageHtml from './page.html' with { type: 'text' };
import {
  KEY_W, KEY_H, MOD_ID,
  buildModJson, checkImage, readModsState, setEnabled,
} from './ribbon.js';

const MAX_BODY = 80e6; // a 2048 x 464 PNG plus the small preview, with room to spare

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
    for (const [name, bytes] of files) {
      mkdirSync(tmp, { recursive: true });
      writeFileSync(join(tmp, name), bytes);
    }
    rmSync(dest, { recursive: true, force: true });
    renameSync(tmp, dest);
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  saveState(dataDir, setEnabled(readState(dataDir), MOD_ID, true));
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
        try {
          writeRibbonMod(dataDir, key, picture);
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
