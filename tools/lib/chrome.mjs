// Minimal Chrome DevTools client over Node's built-in WebSocket (Node 22+).
// All runs share one headless browser, which tools/lib/keeper.mjs starts and closes again when nobody has used it for a
// while: a browser is sixteen processes, and starting and ending them for every picture is slow and hard on Windows.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GPU = {
  // the real GPU through Direct3D, as Windows Chrome runs it
  d3d11: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  gl: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'],
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  none: ['--disable-gpu', '--disable-3d-apis'],
};

const findChrome = () => {
  const env = process.env;
  const spots = [
    env.CHROME_PATH,
    env.PROGRAMFILES && join(env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    env['PROGRAMFILES(X86)'] && join(env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const hit = spots.find((p) => p && existsSync(p));
  if (!hit) throw new Error('Chrome not found, set CHROME_PATH');
  return hit;
};

/** Starts a browser. Resolves with its address and a way to end it. */
export const start = async (gpu, size = [1440, 900], args = []) => {
  const dir = mkdtempSync(join(tmpdir(), 'pf-chrome-'));
  const proc = spawn(
    findChrome(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${dir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-component-extensions-with-background-pages',
      '--disable-component-update',
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--hide-scrollbars',
      '--mute-audio',
      '--force-color-profile=srgb',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      `--window-size=${size.join(',')}`,
      ...GPU[gpu],
      ...args,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true },
  );
  const kill = () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else proc.kill('SIGKILL');
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Chrome can hold a file for a moment longer; the temp folder is swept by the OS
    }
  };
  const url = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start\n${log}`)), 30000);
    proc.stderr.on('data', (d) => {
      log += d;
      const m = /DevTools listening on (ws:\S+)/.exec(log);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });
  return { url, kill, proc };
};

/** The keeper holds a port of its own, so there is never more than one, and answers with the address of its browser. */
const PORTS = { d3d11: 47831, gl: 47832, swiftshader: 47833, none: 47834 };
const shared = async (gpu) => {
  const ask = () => fetch(`http://127.0.0.1:${PORTS[gpu]}/`, { signal: AbortSignal.timeout(35000) }).then((r) => r.text());
  for (let i = 0; i < 40; i += 1) {
    try {
      return await ask();
    } catch {
      if (i % 10 === 0) spawn(process.execPath, [fileURLToPath(new URL('./keeper.mjs', import.meta.url)), gpu, String(PORTS[gpu])], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      await sleep(250);
    }
  }
  throw new Error('no shared browser');
};

/** `own` starts a browser for this run alone, for measurements and for special switches. */
export const launch = async ({ gpu = process.env.GPU || 'd3d11', args = [], size = [1440, 900], own = args.length > 0 } = {}) => {
  const mine = own ? await start(gpu, size, args) : null;
  if (mine) process.once('exit', mine.kill);
  const ws = new WebSocket(mine ? mine.url : await shared(gpu));
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = () => no(new Error('the browser does not answer'));
  });
  let next = 1;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (!p) return;
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
      else p.resolve(msg.result);
      return;
    }
    listeners.get(`${msg.sessionId ?? ''}|${msg.method}`)?.forEach((fn) => fn(msg.params));
  };
  const send = (method, params = {}, sessionId, timeout = 60000) =>
    new Promise((resolve, reject) => {
      const id = next++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeout);
      pending.set(id, { resolve, reject, timer, method });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });

  ws.onclose = () => {
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(`${p.method}: the browser went away`));
    }
    pending.clear();
  };
  // a profile of its own for this run; it goes when the connection does, even after a crash
  const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });

  const newPage = async ({ width = 1440, height = 900, dpr = 1, mobile = false, reduced = false } = {}) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, width, height, newWindow: true });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const page = {
      errors: [],
      logs: [],
      send: (m, p, t) => send(m, p, sessionId, t),
      on: (m, fn) => {
        const k = `${sessionId}|${m}`;
        if (!listeners.has(k)) listeners.set(k, new Set());
        listeners.get(k).add(fn);
      },
      eval: async (src, arg) => {
        const expression = typeof src === 'function' ? `(${src})(${JSON.stringify(arg) ?? ''})` : src;
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId, 180000);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      },
      onNew: (source) => send('Page.addScriptToEvaluateOnNewDocument', { source }, sessionId),
      goto: async (to) => {
        const loaded = new Promise((r) => page.on('Page.loadEventFired', r));
        const nav = await send('Page.navigate', { url: to }, sessionId);
        if (nav.errorText) throw new Error(`${to}: ${nav.errorText}`);
        await loaded;
      },
      shot: async (path, { quality = 90, clip } = {}) => {
        const png = path.endsWith('.png');
        const { data } = await send(
          'Page.captureScreenshot',
          { format: png ? 'png' : 'jpeg', ...(png ? {} : { quality }), ...(clip ? { clip: { scale: 1, ...clip } } : {}) },
          sessionId,
        );
        writeFileSync(path, Buffer.from(data, 'base64'));
        return path;
      },
      mouse: (type, x, y, extra = {}) =>
        send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1, ...extra }, sessionId),
      click: async (x, y) => {
        await page.mouse('mouseMoved', x, y);
        await page.mouse('mousePressed', x, y, { buttons: 1 });
        await page.mouse('mouseReleased', x, y);
      },
      key: async (type, key, code = key, keyCode = 0) =>
        send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, ...(type === 'keyDown' && key.length === 1 ? { text: key } : {}) }, sessionId),
      touch: (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points }, sessionId),
      close: () => send('Target.closeTarget', { targetId }),
    };
    page.on('Runtime.exceptionThrown', (p) => page.errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text));
    page.on('Runtime.consoleAPICalled', (p) => {
      const text = p.args.map((a) => a.value ?? a.description ?? '').join(' ');
      if (p.type === 'error' || p.type === 'warning') page.errors.push(`${p.type}: ${text}`);
      else page.logs.push(text);
    });
    page.on('Log.entryAdded', (p) => p.entry.level === 'error' && page.errors.push(`${p.entry.source}: ${p.entry.text} ${p.entry.url ?? ''}`));
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Log.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
    if (mobile) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 3 });
    if (reduced) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    return page;
  };

  return {
    send,
    newPage,
    close: async () => {
      await send('Target.disposeBrowserContext', { browserContextId }).catch(() => undefined);
      if (mine) await send('Browser.close', {}, undefined, 3000).catch(() => undefined);
      ws.onclose = null;
      ws.close();
      if (!mine) return;
      mine.kill();
      process.removeListener('exit', mine.kill);
    },
  };
};
