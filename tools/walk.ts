// Walks through the site as different visitors would and checks what they get.
//   node tools/walk.ts            every walk
//   node tools/walk.ts phone back only these
//   SEED=5 node tools/walk.ts chance   another visitor who does things at random
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch, sleep } from './lib/chrome.mjs';

const config = process.env.SHOT_CONFIG;
const server = await createServer({ ...(config ? { configFile: config } : {}), root: resolve('.'), server: { port: 0, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const base = `http://127.0.0.1:${(server.httpServer!.address() as { port: number }).port}/`;

type Browser = Awaited<ReturnType<typeof launch>>;
type Page = Awaited<ReturnType<Browser['newPage']>>;
let bad = 0;
let now = '';
const is = (what: string, ok: unknown, saw: unknown = ok): void => {
  if (ok) return;
  bad += 1;
  console.log(`  FAILED ${now}: ${what}, saw ${JSON.stringify(saw)}`);
};
const until = async (p: Page, test: string, ms = 9000): Promise<boolean> => {
  for (let t = 0; t < ms; t += 40) {
    if (await p.eval(`!!(${test})`)) return true;
    await sleep(40);
  }
  return false;
};
/** Is a sound card in use? With SHOT_CONFIG the site may be a silent one. */
const playing = "__sounds.some((c) => c.state === 'running')";
const has = (c: string): string => `document.documentElement.classList.contains('${c}')`;
const open = (id: string): string => `document.querySelector('#panel.open')?.dataset.stop === '${id}' && site.docked === '${id}'`;
const shut = "!document.querySelector('#panel.open')";
const seen = (sel: string): string => `(() => { const e = document.querySelector('${sel}'); if (!e) return false; const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility === 'visible' && +s.opacity > 0.5; })()`;
const click = (p: Page, sel: string): Promise<unknown> => p.eval(`document.querySelector('${sel}').click()`);
const pos = (p: Page): Promise<number[]> => p.eval('[...site.flight.pos]');
const far = (a: number[], b: number[]): number => Math.hypot(...a.map((x, i) => x - b[i]));
const hold = async (p: Page, key: string, code: string, ms: number): Promise<void> => {
  await p.key('keyDown', key, code);
  await sleep(ms);
  await p.key('keyUp', key, code);
};
const arrived = "site.state === 'fly'";
/** Clicks through the opening and waits until the visitor has arrived. */
const arrive = async (p: Page): Promise<void> => {
  is('the sky appears', await until(p, has('sky')));
  await p.click(500, 820);
  is('the launch ends', await until(p, arrived));
};
/** Where a landmark or place is on the screen. */
const spot = (p: Page, id: string): Promise<[number, number]> =>
  p.eval(`(() => { const s = site.stage, t = s.stops.find((x) => x.id === '${id}'), q = s.r.project([0, 0, 0], t.look); return [q[0], q[1]]; })()`);
/** How many clearly different colours there are on a grid over the screen: the worlds are there, or only the sky. */
const colours = async (p: Page): Promise<number> => {
  const { data } = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  return p.eval(`(async () => {
    const image = await createImageBitmap(await (await fetch('data:image/jpeg;base64,${data}')).blob());
    const c = new OffscreenCanvas(160, 100).getContext('2d');
    c.drawImage(image, 0, 0, 160, 100);
    const d = c.getImageData(0, 0, 160, 100).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4) seen.add((d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5));
    return seen.size;
  })()`);
};
/** Percent of the picture that is darker than it would be with nothing on the sheet of cast shadows. */
const shaded = (p: Page): Promise<number> =>
  p.eval(`(() => {
    const { r } = site.stage, { gl } = r, real = r.sheet;
    const picture = () => {
      r.draw(site.cam);
      const d = new Uint8Array(r.width * r.height * 4);
      gl.readPixels(0, 0, r.width, r.height, gl.RGBA, gl.UNSIGNED_BYTE, d);
      return d;
    };
    const a = picture();
    r.sheet = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, r.sheet);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, 4, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, r.sheet, 0);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const b = picture();
    r.sheet = real;
    let dark = 0;
    for (let i = 0; i < a.length; i += 4) if (b[i] + b[i + 1] + b[i + 2] - a[i] - a[i + 1] - a[i + 2] > 20) dark += 1;
    return (dark / a.length) * 400;
  })()`);
const wheel = (p: Page, by: number): Promise<unknown> => p.mouse('mouseWheel', 500, 300, { deltaX: 0, deltaY: by });

/** What the visitor comes with; `before` runs before the page is opened, and `fails` are errors that belong to the case. */
type How = Parameters<Browser['newPage']>[0] & { gpu?: string; script?: boolean; before?: (p: Page) => Promise<unknown>; fails?: RegExp };
const walks: Record<string, [How, string, (p: Page) => Promise<void>]> = {
  gate: [{}, '', async (p) => {
    is('the name is there before the sky', await p.eval(seen('#name')));
    is('both ways in are offered', await p.eval(`${seen('#ways button')} && ${seen('#skim')}`));
    is('the sky appears', await until(p, has('sky')));
    is('no sound is made yet', !(await p.eval(playing)));
    is('places are not offered yet', !(await p.eval(seen('#nav'))));
    await p.key('keyDown', 'Tab', 'Tab', 9);
    await p.key('keyUp', 'Tab', 'Tab', 9);
    is('Tab does not start', await p.eval(has('gate')));
    await p.eval('document.activeElement.blur()');
    await p.key('keyDown', 'g', 'KeyG');
    is('any key starts', await until(p, `!${has('gate')}`, 500));
    is('sound starts with it, or once the sound card is awake', !!config || (await until(p, playing, 4500)));
    is('the launch ends', await until(p, arrived));
    const names = "[...document.querySelectorAll('#tags .on')].map((a) => a.textContent)";
    await sleep(200);
    is('every place has its name in view', (await p.eval(names)).length === 5, await p.eval(names));
    is('one hint shows', await until(p, seen('#hint'), 800));
  }],
  early: [{ before: (p: Page) => p.onNew("document.addEventListener('readystatechange', () => document.getElementById('skim').click(), { once: true })") }, '', async (p) => {
    // the click fell when the markup was there and the program was not
    is('a click that came before the program still starts the way in', await until(p, `!${has('gate')}`, 2000));
    is('to the sheet, where that was asked for', await until(p, seen('#words'), 800));
    is('and the launch ends', await until(p, arrived));
    is('with music', !!config || (await until(p, playing, 6000)));
  }],
  hover: [{}, '', async (p) => {
    await arrive(p);
    const tip = (label: string): string => `[...document.querySelectorAll('#tags .on.lit')].some((a) => a.textContent === '${label}')`;
    const [x, y] = await spot(p, 'proj-iris');
    await p.mouse('mouseMoved', x, y);
    is('pointing at a world shows its name', await until(p, tip('Iris'), 400));
    is('next to the pointer', await p.eval(`(() => { const b = document.querySelector('#tags .tip.on').getBoundingClientRect(); return Math.hypot(b.x + b.width / 2 - ${x}, b.bottom - ${y}) < 40; })()`));
    is('and the hand', (await p.eval("getComputedStyle(document.getElementById('view')).cursor")) === 'pointer');
    await p.click(x, y);
    is('a click goes there', await until(p, open('proj-iris')));
    is('the name is gone', !(await p.eval(tip('Iris'))));
    await sleep(700);
    const [x2, y2] = await spot(p, 'proj-eureka');
    await p.mouse('mouseMoved', x2, y2);
    is('the next one tells its name too', await until(p, tip('Eureka'), 400));
    await p.click(x2, y2);
    is('and is a click away', await until(p, open('proj-eureka')));
    await sleep(300);
    await p.mouse('mouseMoved', 760, 820);
    await until(p, "site.under === null", 400);
    is('nothing under the pointer, no name', (await p.eval("document.querySelectorAll('#tags .on').length")) === 0);
    await p.click(400, 760);
    is('a click beside it puts the panel away', await until(p, shut, 500));
    await p.eval("document.querySelector('#nav a[href=\"#about\"]').click()");
    await until(p, open('about-hello'));
    await sleep(900);
    await p.click(1200, 180);
    is('here too', await until(p, shut, 500));
    await sleep(1200);
    is('and it stays away', await p.eval(shut));
  }],
  lost: [{}, '', async (p) => {
    await arrive(p);
    const drag = async (dx: number, dy: number): Promise<void> => {
      await p.mouse('mouseMoved', 700, 420);
      await p.mouse('mousePressed', 700, 420, { buttons: 1 });
      for (let i = 1; i <= 8; i += 1) await p.mouse('mouseMoved', 700 + (dx * i) / 8, 420 + (dy * i) / 8, { buttons: 1, button: 'left' });
      await p.mouse('mouseReleased', 700 + dx, 420 + dy);
      await sleep(900);
    };
    const pitch = (): Promise<number> => p.eval('(() => { const [x, y, z, w] = site.flight.quat; return 2 * (w * x - y * z); })()');
    await drag(680, 0);
    await drag(680, 0);
    const pin = "[...document.querySelectorAll('#tags .on.off')].map((a) => { const b = a.getBoundingClientRect(); return [a.textContent, b.left, b.right]; })";
    const [name, left, right] = (await p.eval(pin))[0] ?? [];
    is('looking away from everything, the edge of the screen tells where the nearest place is', name && (left < 30 || right > 1410), await p.eval(pin));
    await click(p, '#tags .off');
    is('and leads there', await until(p, "site.docked"));
    await click(p, '#home');
    await until(p, '!site.flight.busy');
    for (let i = 0; i < 4; i += 1) {
      await p.click(1300, 860);
      await sleep(2400);
    }
    is('clicking on nothing again and again never ends with the view on the ground', Math.abs(await pitch()) < 0.4, await pitch());
    is('and always with a name in view', (await p.eval("document.querySelectorAll('#tags .on').length")) > 0 || (await p.eval('!!site.docked')));
  }],
  fly: [{}, '', async (p) => {
    await arrive(p);
    const quat = (): Promise<number[]> => p.eval('[...site.flight.quat]');
    const [a, q] = [await pos(p), await quat()];
    await p.mouse('mouseMoved', 700, 300);
    await p.mouse('mousePressed', 700, 300, { buttons: 1 });
    for (let i = 1; i <= 8; i += 1) await p.mouse('mouseMoved', 700 + i * 20, 300, { buttons: 1, button: 'left' });
    await p.mouse('mouseReleased', 860, 300);
    await sleep(1800);
    is('dragging looks round', far(q, await quat()) > 0.05, far(q, await quat()));
    is('and stays where it is', far(a, await pos(p)) < 0.5, far(a, await pos(p)));
    const turned = await quat();
    await p.mouse('mouseMoved', 300, 700);
    await sleep(500);
    is('the pointer alone moves nothing', far(turned, await quat()) < 1e-3 && far(a, await pos(p)) < 0.5);
    await p.click(720, 160);
    await sleep(1600);
    const c = await pos(p);
    is('a click into the open goes there', far(a, c) > 25, far(a, c));
    await hold(p, 'w', 'KeyW', 900);
    const d = await pos(p);
    is('W flies', far(c, d) > 8, far(c, d));
    const before = await quat();
    await hold(p, 'ArrowLeft', 'ArrowLeft', 700);
    is('arrows turn', far(before, await quat()) > 0.05);
    is('the horizon is level', Math.abs(await p.eval('(() => { const [x, y, z, w] = site.flight.quat; return 2 * (x * y + z * w); })()')) < 1e-3);
  }],
  chance: [{}, '', async (p) => {
    await arrive(p);
    let seed = Number(process.env.SEED ?? 1);
    const dice = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const done: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      const what = dice();
      if (what < 0.6) {
        const [x, y] = [60 + dice() * 1320, 90 + dice() * 700];
        // the words of a panel are not part of the world
        if (await p.eval(`!!document.elementFromPoint(${x}, ${y}).closest('#panel')`)) continue;
        done.push(`click ${x.toFixed(0)},${y.toFixed(0)}`);
        await p.click(x, y);
      } else if (what < 0.8) {
        const [dx, dy] = [(dice() - 0.5) * 900, (dice() - 0.5) * 260];
        done.push(`drag ${dx.toFixed(0)},${dy.toFixed(0)}`);
        await p.mouse('mousePressed', 600, 300, { buttons: 1 });
        for (let k = 1; k <= 8; k += 1) await p.mouse('mouseMoved', 600 + (dx * k) / 8, 300 + (dy * k) / 8, { buttons: 1, button: 'left' });
        await p.mouse('mouseReleased', 600 + dx, 300 + dy);
      } else {
        const key = 'wasd'[Math.floor(dice() * 4)];
        done.push(`hold ${key}`);
        await hold(p, key, `Key${key.toUpperCase()}`, 800);
      }
      await sleep(500);
      await until(p, "!site.flight.busy && site.flight.speed < 0.02", 5000);
      await sleep(700);
      const story = done.slice(-6).join(', ');
      is('there is always a name or a panel on the screen', await p.eval("!!site.docked || document.querySelectorAll('#tags .on').length > 0"), story);
      const room = await p.eval(`Math.min(...site.stage.hulls.map((h) => { const d = site.flight.pos.map((x, i) => x - h.pos[i]), r = Math.hypot(...d); return r - (r < h.top + 2 ? h.ground(d.map((x) => x / r)) : h.top); }))`);
      is('and the boat is out in the open', room > 0.5, [room, story]);
    }
  }],
  wheel: [{}, '', async (p) => {
    await arrive(p);
    await wheel(p, -120);
    await sleep(300);
    is('nothing before the first stop', (await p.eval('site.flight.busy')) === false);
    await wheel(p, 120);
    is('scrolling goes to the first stop', await until(p, open('about-hello')));
    for (let i = 0; i < 12; i += 1) await wheel(p, 60 - i * 4);
    is('one push of a touchpad is one step', await until(p, open('about-education')));
    await sleep(900);
    is('and only one', await p.eval(open('about-education')), await p.eval('site.docked'));
    await wheel(p, -120);
    is('back up', await until(p, open('about-hello')));
    await sleep(700);
    await wheel(p, -120);
    is('and out', await until(p, `${shut} && site.docked === undefined && !site.flight.busy`));
    is('to where it began', far(await pos(p), [0, 0, 0]) < 5, await pos(p));
    await wheel(p, 120);
    is('and in again', await until(p, open('about-hello')));
    await wheel(p, 120);
    await until(p, open('about-education'));
    await click(p, '#panel .close');
    await until(p, '!site.flight.busy && !site.docked');
    await sleep(700);
    await wheel(p, 120);
    is('after the cross the tour goes on where it was left', await until(p, open('about-focus')), await p.eval('site.docked'));
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 620, deviceScaleFactor: 1, mobile: false });
    await click(p, '#nav a[href="#projects"]');
    await until(p, open('proj-iris'));
    await sleep(900);
    const over = async (by: number): Promise<void> => {
      await p.mouse('mouseWheel', 1100, 360, { deltaX: 0, deltaY: by });
      await sleep(260);
    };
    const [top, more] = await p.eval("(() => { const e = document.getElementById('panel'); return [e.scrollTop, e.scrollHeight - e.clientHeight]; })()");
    is('this panel has more to read than fits', top === 0 && more > 60, [top, more]);
    await over(60);
    await sleep(700);
    is('the wheel over the panel scrolls the panel', await p.eval(`document.getElementById('panel').scrollTop > 20 && ${open('proj-iris')}`));
    while ((await p.eval("document.getElementById('panel').scrollTop")) < more - 1) await over(120);
    await over(120);
    await sleep(900);
    is('to its end and no further', await p.eval(open('proj-iris')), await p.eval('site.docked'));
    await over(120);
    is('the next push goes on', await until(p, open('proj-eureka')), await p.eval('site.docked'));
  }],
  crash: [{}, '', async (p) => {
    await arrive(p);
    // straight at the nearest world with everything open
    await p.eval(`(() => { const s = site.stage.hulls.find((h) => h.id === 'about'); site.flight.place([0, 0, 0], s.pos); window.__low = 1e9; const look = () => { const f = site.flight, d = f.pos.map((x, i) => x - s.pos[i]), r = Math.hypot(...d); window.__low = Math.min(window.__low, r - s.ground(d.map((x) => x / r))); requestAnimationFrame(look); }; look(); })()`);
    await hold(p, 'w', 'KeyW', 6500);
    const low = await p.eval('window.__low');
    is('the boat never enters the ground', low > 0.5, low);
    is('it got close', low < 30, low);
  }],
  links: [{}, '', async (p) => {
    await arrive(p);
    await click(p, '#nav a[href="#about"]');
    is('a place opens its first stop', await until(p, open('about-hello')));
    is('the address follows', (await p.eval('location.hash')) === '#/about/about-hello', await p.eval('location.hash'));
    is('the title follows', (await p.eval('document.title')).includes('About'), await p.eval('document.title'));
    const titles: string[] = await p.eval("(() => { const all = [...document.querySelectorAll('#page :is(section, article)')].map((e) => (site.page.title(e.id, false), document.title)); site.page.title('about-hello', false); return all; })()");
    is('no title says the same thing twice', titles.length > 12 && titles.every((t) => new Set(t.split(' · ')).size === t.split(' · ').length), titles);
    is('the place is marked', await p.eval("document.querySelector('#nav a[href=\"#about\"]').hasAttribute('aria-current')"));
    is('the heading has the focus', await p.eval("document.activeElement.matches('#panel h3')"));
    is('names in the world are away', (await p.eval("document.querySelectorAll('#tags .on').length")) === 0);
    await click(p, '#next [rel=next]');
    is('next goes on', await until(p, open('about-education')));
    await p.key('keyDown', 'Escape', 'Escape', 27);
    is('Escape closes', await until(p, shut, 800));
    is('the address is bare again', (await p.eval('location.hash')) === '');
    is('and leads back out', await until(p, '!site.flight.busy'), await pos(p));
    is('to where everything is in view', (await until(p, "document.querySelectorAll('#tags .on').length === 5", 600)) && far(await pos(p), [0, 0, 0]) < 5, await pos(p));
    await click(p, '#nav a[href="#awards"]');
    is('another place', await until(p, open('award-hackcanada')));
    await click(p, '#panel .links a[href^="#proj"]');
    is('an award leads to its project', await until(p, open('proj-shieldclaw')));
    const before = await pos(p);
    await hold(p, 's', 'KeyS', 100);
    await hold(p, 'w', 'KeyW', 900);
    is('flying off closes the panel', await until(p, shut, 5000), far(before, await pos(p)));
  }],
  back: [{}, '#/projects/proj-iris', async (p) => {
    await arrive(p);
    is('a deep link goes straight there', await until(p, open('proj-iris')));
    is('its address stays', (await p.eval('location.hash')) === '#/projects/proj-iris', await p.eval('location.hash'));
    await click(p, '#nav a[href="#contact"]');
    is('contact opens', await until(p, open('contact-links')));
    await p.eval('history.back()');
    is('back returns to the project', await until(p, open('proj-iris')));
    await p.eval('history.forward()');
    is('forward too', await until(p, open('contact-links')));
    await click(p, '#mode');
    is('the sheet opens', await until(p, seen('#words'), 800));
    await p.eval('history.back()');
    is('back puts it away', await until(p, `!${has('sheet')} && ${open('contact-links')}`, 800));
  }],
  read: [{}, '#/read/awards', async (p) => {
    is('the words are there at once', await until(p, `${has('sheet')} && ${seen('#words')}`, 1500));
    is('at the place asked for', await until(p, seen('#award-peo h3'), 500));
    is('every stop is on the sheet', await p.eval("[...document.querySelectorAll('#page article')].every((a) => a.offsetHeight > 40)"));
    is('the world goes on behind it', await until(p, has('sky')));
    is('the edges stay free', await p.eval("(() => { const b = document.getElementById('page').getBoundingClientRect(); return b.left > 30 && b.top > 60 && innerWidth - b.right > 30 && innerHeight - b.bottom > 30 && b.width * b.height > 0.75 * innerWidth * innerHeight; })()"));
    await p.click(20, 600);
    is('a click beside it leads into the world', await until(p, `!${has('sheet')} && ${arrived}`));
    await sleep(700);
    const free = await colours(p);
    is('which can be seen', free > 25 && (await p.eval(seen('#view'))), free);
    await click(p, '#nav a[href="#projects"]');
    await until(p, open('proj-iris'));
    await click(p, '#mode');
    is('read again from the air', await until(p, seen('#words'), 800));
    is('at the same project', await until(p, "Math.abs(document.getElementById('proj-iris').getBoundingClientRect().top - document.getElementById('words').getBoundingClientRect().top) < 60 || document.getElementById('words').scrollTop + document.getElementById('words').clientHeight > document.getElementById('words').scrollHeight - 4", 800));
    const down = await p.eval("document.getElementById('words').scrollTop");
    await click(p, '#nav a[href="#contact"]');
    is('links scroll', await until(p, `document.getElementById('words').scrollTop < ${down} - 100`, 2500));
    await wheel(p, 300);
    await sleep(600);
    is('scrolling the sheet moves only the sheet', await p.eval("site.docked === 'proj-iris'"));
    // picking out some words and letting go beside the sheet
    await p.mouse('mouseMoved', 900, 400);
    await p.mouse('mousePressed', 900, 400, { buttons: 1 });
    await p.mouse('mouseMoved', 1430, 500, { buttons: 1, button: 'left' });
    await p.mouse('mouseReleased', 1430, 500);
    is('selecting text does not put it away', await p.eval(has('sheet')));
    await click(p, '#page .close');
    is('the cross does', await until(p, `!${has('sheet')}`, 300));
    await sleep(500);
    is('and the panel is back where it was', await p.eval(`${open('proj-iris')} && ${seen('#panel h3')}`));
    const again = await colours(p);
    is('with the world round it', again > 25 && (await p.eval(seen('#view'))), again);
    await click(p, '#nav a[href="#experience"]');
    await until(p, open('job-tempo'));
    await click(p, '#mode');
    await until(p, seen('#words'), 800);
    const [off, whole] = await p.eval("(() => { const w = document.getElementById('words'), a = w.getBoundingClientRect(), b = document.getElementById('job-tempo').getBoundingClientRect(); return [w.scrollTop, b.top > a.top && b.bottom < a.bottom]; })()");
    is('what shows whole from the top is left there, with the name over it', off === 0 && whole, [off, whole]);
  }],
  skim: [{}, '', async (p) => {
    is('the sky appears', await until(p, has('sky')));
    const { x, y } = await p.eval("(() => { const b = document.getElementById('skim').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()");
    await p.click(x, y);
    is('read opens the sheet', await until(p, seen('#words'), 800));
    is('with music', !!config || (await until(p, playing, 4500)));
    is('while the boat sets off', await until(p, arrived));
    await p.key('keyDown', 'Escape', 'Escape', 27);
    is('Escape puts it away', await until(p, `!${has('sheet')}`, 300));
    await sleep(600);
    is('and the worlds are there', (await colours(p)) > 25);
  }],
  phone: [{ width: 390, height: 844, dpr: 3, mobile: true }, '', async (p) => {
    is('the sky appears', await until(p, has('sky')));
    await p.touch('touchStart', [{ x: 200, y: 640 }]);
    await p.touch('touchEnd', []);
    is('a tap starts', await until(p, `!${has('gate')}`, 600));
    is('the launch ends', await until(p, arrived));
    await sleep(500);
    is('all places are on the screen', (await p.eval("[...document.querySelectorAll('#tags .on')].length")) === 5);
    const q = await p.eval('[...site.flight.quat]');
    await p.touch('touchStart', [{ x: 200, y: 560 }]);
    for (let i = 1; i < 8; i += 1) await p.touch('touchMove', [{ x: 200 - i * 12, y: 560 }]);
    await p.touch('touchEnd', []);
    await sleep(500);
    is('dragging looks round', far(q, await p.eval('[...site.flight.quat]')) > 0.05);
    const a = await pos(p);
    const two = (d: number): { x: number; y: number; id: number }[] => [{ x: 195 - d, y: 500, id: 0 }, { x: 195 + d, y: 500, id: 1 }];
    await p.touch('touchStart', two(40));
    for (let i = 1; i < 10; i += 1) await p.touch('touchMove', two(40 + i * 8));
    await sleep(900);
    await p.touch('touchEnd', []);
    is('spreading two fingers flies on', far(a, await pos(p)) > 12, far(a, await pos(p)));
    await click(p, '#home');
    await until(p, '!site.flight.busy');
    await sleep(300);
    const [x, y] = await spot(p, 'proj-bastion');
    await p.touch('touchStart', [{ x, y }]);
    await p.touch('touchEnd', []);
    is('a tap on a world goes there', await until(p, open('proj-bastion')));
    await sleep(500);
    is('the panel leaves the view free', await p.eval("document.getElementById('panel').getBoundingClientRect().top > innerHeight * 0.4"));
    is('nothing is wider than the screen', (await p.eval('document.documentElement.scrollWidth')) <= 390, await p.eval('document.documentElement.scrollWidth'));
    is('links are big enough to hit', await p.eval("[...document.querySelectorAll('#nav > ol > li > a, #next a:not([hidden]), #panel .close, #tools button')].every((a) => a.getBoundingClientRect().height >= 38)"));
    await click(p, '#mode');
    is('the sheet fits', await until(p, `${seen('#words')} && document.getElementById('words').scrollWidth <= document.getElementById('words').clientWidth`, 800));
  }],
  shapes: [{}, '', async (p) => {
    await arrive(p);
    // phones as they are with the bars of the browser on the screen, tablets, small windows
    for (const [width, height] of [[390, 664], [360, 640], [375, 553], [412, 732], [430, 932], [844, 390], [740, 360], [820, 1106], [1024, 690], [1280, 600], [1920, 960]]) {
      await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(900);
      const boxes = "[...document.querySelectorAll('#tags .on, #hint.on, #home, #nav, #tools')].map((e) => { const b = e.getBoundingClientRect(); return [e.id || e.textContent, b.left, b.top, b.right, b.bottom]; })";
      const all: [string, number, number, number, number][] = await p.eval(boxes);
      const met = all.flatMap((a, i) => all.slice(i + 1).filter((b) => a[1] < b[3] && b[1] < a[3] && a[2] < b[4] && b[2] < a[4]).map((b) => `${a[0]} and ${b[0]}`));
      is(`every place has a name at ${width}x${height}`, all.length >= 8, all.map((a) => a[0]));
      is(`nothing lies on anything else at ${width}x${height}`, !met.length, met);
      const low = await p.eval("[...document.querySelectorAll('#tags .on')].filter((e) => { const id = e.textContent.toLowerCase(), h = site.stage.hulls.find((x) => x.id === (id === 'projects' ? 'proj-bastion' : id)); return h && e.getBoundingClientRect().bottom > site.stage.r.project([0, 0, 0], h.pos)[1] - 6; }).map((e) => e.textContent)");
      is(`every name hangs over its world at ${width}x${height}`, !low.length, low);
      const out = await p.eval("site.stage.hulls.filter((h) => { const [x, y] = site.stage.r.project([0, 0, 0], h.pos); return x < 0 || x > innerWidth || y < 54 || y > innerHeight - 54; }).map((h) => h.id)");
      is(`every world is in view at ${width}x${height}`, !out.length, out);
    }
  }],
  turn: [{}, '#/projects/proj-eureka', async (p) => {
    await arrive(p);
    is('a wide screen', await until(p, open('proj-eureka')));
    await p.send('Emulation.setDeviceMetricsOverride', { width: 740, height: 360, deviceScaleFactor: 1, mobile: false });
    await sleep(900);
    const [left] = await spot(p, 'proj-eureka');
    const box = await p.eval("(() => { const b = document.getElementById('panel').getBoundingClientRect(); return [b.left, b.top, b.bottom]; })()");
    is('on a phone on its side the panel stands beside the project, clear of the buttons', left > 60 && left < box[0] - 60 && box[1] > 54 && box[2] < 306, [left, box]);
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    const a = await pos(p);
    await p.send('Emulation.setDeviceMetricsOverride', { width: 500, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    is('made tall, the visitor stays with the project', await p.eval(open('proj-eureka')));
    is('which has moved', far(a, await pos(p)) > 10, far(a, await pos(p)));
    const [x, y] = await spot(p, 'proj-eureka');
    is('and is in front', x > 100 && x < 400 && y > 60 && y < 480, [x, y]);
  }],
  calm: [{ reduced: true }, '#/awards', async (p) => {
    is('the sky appears', await until(p, has('sky')));
    await until(p, 'site.flight');
    await p.click(500, 820);
    is('no long flight', await until(p, open('award-hackcanada'), 1500));
  }],
  shade: [{}, '', async (p) => {
    await arrive(p);
    for (const [place, stop] of [['about', 'about-hello'], ['experience', 'job-tempo'], ['projects', 'proj-iris'], ['contact', 'contact-links']]) {
      await click(p, `#nav a[href="#${place}"]`);
      await until(p, open(stop));
      await sleep(700);
      const share = await shaded(p);
      is(`things cast shadows at ${place}`, share > 0.8 && share < 20, share);
    }
  }],
  dropped: [{}, '#/projects/proj-iris', async (p) => {
    await arrive(p);
    is('at a world that has moved since it was made', await until(p, open('proj-iris')));
    await sleep(900);
    const [rich, dark] = [await colours(p), await shaded(p)];
    await p.eval("(window.card = site.stage.r.gl.getExtension('WEBGL_lose_context')).loseContext()");
    is('the graphics card drops everything', await until(p, 'site.stage.r.gone', 1000));
    await sleep(300);
    await p.eval('window.card.restoreContext()');
    is('and gets it all again', await until(p, '!site.stage.r.gone', 4000));
    await sleep(300);
    const [again, shade] = [await colours(p), await shaded(p)];
    is('the picture is as it was', Math.abs(again - rich) < 12, [rich, again]);
    is('shadows too', Math.abs(shade - dark) < 0.5, [dark, shade]);
    is('and the visitor where they were', await p.eval(open('proj-iris')));
  }],
  cut: [{ before: (p: Page) => p.onNew("{ const get = window.fetch; window.fetch = (url, ...a) => (/[.]bin/.test(url) ? Promise.reject(new TypeError('cut off')) : get(url, ...a)); }") }, '', async (p) => {
    is('the words are there when the worlds do not arrive', await until(p, `${seen('#sorry')} && ${seen('#proj-iris')}`, 5000));
    is('and nothing is left of the way in', !(await p.eval(seen('#gate'))));
  }],
  torn: [{ before: (p: Page) => p.send('Network.enable').then(() => p.send('Network.setBlockedURLs', { urls: ['*main.ts*'] })), fails: /Failed to load/ }, '', async (p) => {
    is('the words are there when the program does not arrive', await until(p, `${seen('#about-hello')} && ${seen('#proj-iris')}`, 5000));
    is('and nothing is left of the way in', !(await p.eval(seen('#gate'))));
  }],
  flat: [{ gpu: 'none', fails: /WebGL/i }, '', async (p) => {
    is('the words are there without WebGL', await until(p, `${seen('#sorry')} && ${seen('#proj-iris')}`, 4000));
    is('and scroll like any page', await p.eval('(scrollTo(0, 500), scrollY === 500)'));
    is('no way back into nothing', !(await p.eval(seen('#mode'))));
  }],
  soft: [{ gpu: 'swiftshader', fails: /WebGL/i }, '', async (p) => {
    is('the words are there where only the processor could draw', await until(p, `${seen('#sorry')} && ${seen('#proj-iris')}`, 4000));
  }],
  bare: [{ script: false }, '', async (p) => {
    // asked through the protocol, as the page itself runs no script
    const { root } = await p.send('DOM.getDocument', { depth: 1 });
    const box = async (sel: string): Promise<number> => {
      const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      return p.send('DOM.getBoxModel', { nodeId }).then((r: { model: { height: number } }) => r.model.height, () => 0);
    };
    is('the words are there without script', (await box('#about-hello')) > 80);
    is('no dead opening screen', (await box('#gate')) + (await box('#panel')) === 0);
  }],
};

const only = process.argv.slice(2);
const started = performance.now();
for (const gpu of ['d3d11', 'none', 'swiftshader'] as const) {
  const list = Object.entries(walks).filter(([name, [how]]) => (how.gpu ?? 'd3d11') === gpu && (!only.length || only.includes(name)));
  if (!list.length) continue;
  // a browser of its own: pages opened by other tools would take the focus away, and the boat lets go of the controls then
  const browser = await launch({ size: [1440, 900], gpu, own: true });
  for (const [name, [how, hash, walk]] of list) {
    now = name;
    const was = bad;
    const p = await browser.newPage(how);
    await p.onNew('window.__sounds = []; { const A = AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__sounds.push(this); } }; }');
    if (how.script === false) await p.send('Emulation.setScriptExecutionDisabled', { value: true });
    if (how.before) await how.before(p);
    try {
      await p.goto(base + hash);
      await walk(p);
    } catch (e) {
      is('it runs', false, String(e));
    }
    const errors = p.errors.filter((e: string) => !/favicon|GPU stall/.test(e) && !how.fails?.test(e));
    is('nothing goes wrong on the page', !errors.length, errors.slice(0, 3));
    console.log(`${bad === was ? 'ok    ' : 'failed'} ${name}`);
    await p.close();
  }
  await browser.close();
}
await server.close();
console.log(`${bad ? `${bad} failed` : 'all good'} in ${((performance.now() - started) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);
