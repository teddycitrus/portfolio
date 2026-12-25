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
/** What the names in the world lead to, for all that hang there now. */
const names = (p: Page): Promise<string[]> => p.eval("[...document.querySelectorAll('#tags .on')].map((a) => a.hash.slice(1))");
/** Everything that goes by a name of its own when seen from afar. */
const NAMED = "['about', 'awards', 'contact', ...site.stage.stops.filter((s) => s.place === 'experience' || s.place === 'projects').map((s) => s.id)]";
/** The middle of one of those on the screen. */
const middle = (p: Page, id: string): Promise<[number, number]> =>
  p.eval(`(() => { const { r, stops, hulls } = site.stage, q = r.project([0, 0, 0], stops.find((s) => s.id === '${id}')?.mark ?? hulls.find((h) => h.place === '${id}').pos); return [q[0], q[1]]; })()`);
/** Points at all of them, one after the other, and tells those that did not show their name, or not only theirs. */
const silent = async (p: Page): Promise<string[]> => {
  const wrong: string[] = [];
  for (const id of await p.eval(NAMED)) {
    const [x, y] = await middle(p, id);
    await p.mouse('mouseMoved', x, y);
    await sleep(120);
    // another one may be passing in front of it
    const [there, front] = [await names(p), await p.eval('site.under')];
    if (there.join() !== (front ?? id)) wrong.push(`${id}: ${there.join(' and ') || 'nothing'}`);
  }
  await p.mouse('mouseMoved', 4, 420);
  return wrong;
};
/** Something to go to is on the screen, or what tells where it is. */
const SIGHT = `!!site.docked || !!document.querySelector('#tags .on') || [...site.stage.hulls.map((h) => h.pos), ...site.stage.stops.map((s) => s.mark)].some((o) => {
  const [x, y, z] = site.stage.r.project([0, 0, 0], o);
  return z > 0 && x > 0 && x < innerWidth && y > 0 && y < innerHeight;
})`;
/** Follows a number for a while and tells the lowest and the highest it was. */
const range = (p: Page, what: string, ms: number): Promise<[number, number]> =>
  p.eval(`new Promise((done) => {
    let [least, most] = [Infinity, -Infinity];
    const end = performance.now() + ${ms};
    const look = () => {
      const x = ${what};
      [least, most] = [Math.min(least, x), Math.max(most, x)];
      performance.now() < end ? requestAnimationFrame(look) : done([least, most]);
    };
    look();
  })`);
/** How high the right side of the picture is: above 0 when the view leans to the left. */
const LEAN = '(({ quat: [x, y, z, w] }) => 2 * (x * y + z * w))(site.cam)';
/** How many degrees the eyes are off the course, to the right and up. */
const GLANCE = `(() => {
  const [a, b] = [site.cam.quat, site.flight.tilt].map(([x, y, z, w]) => [Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)), Math.asin(2 * (w * x - y * z))]);
  return [b[0] - a[0], a[1] - b[1]].map((r) => (r * 180) / Math.PI);
})()`;
/** Distance to the nearest surface, straight down to the middle of what it belongs to. */
const ROOM = "Math.min(...site.stage.hulls.map((h) => { const d = site.flight.pos.map((x, i) => x - h.pos[i]), r = Math.hypot(...d); return r - (r < h.top + 2 ? h.ground(d.map((x) => x / r)) : h.top); }))";
/** On the ground of About: how high the eyes are over it, and the free room round the visitor. */
const [EYES, FREE] = ['site.flight.pos[1] - site.stage.lands[0].floor(site.flight.pos[0], site.flight.pos[2])', 'site.stage.lands[0].room(site.flight.pos[0], site.flight.pos[2])'];
/** How straight John looks at the visitor (1 is straight in the eye), how many degrees the head is turned to the side, how high the right hand and the ball are, and where to click. */
const JOHN = `(() => {
  const [john, ball] = site.stage.r.figure.items, m = john.model;
  const follow = (n, p, w) => [0, 1, 2].map((r) => p.reduce((s, x, i) => s + john.bones[n * 12 + r * 4 + i] * x, john.bones[n * 12 + r * 4 + 3] * w));
  const world = (p, w) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * w);
  const eye = world(follow(28, [0.032, 1.705, 0.083], 1), 1), look = world(follow(28, [0, 0, 1], 0), 0), you = site.cam.pos.map((x, i) => x - eye[i]);
  return {
    look: look.reduce((s, x, i) => s + x * you[i], 0) / Math.hypot(...you),
    turn: (Math.atan2(-john.bones[4 * 12 + 8], john.bones[4 * 12]) * 180) / Math.PI,
    hand: world(follow(16, [-0.48, 1.006, 0.045], 1), 1)[1] - m[13],
    ball: ball.model[13] - m[13],
    at: site.stage.r.project([0, 0, 0], world([0, 1.2, 0], 1)),
  };
})()`;
/** The visitor's hands: are they in the picture, where, and how many degrees the sticks lean back. */
const HANDS = `['left', 'right'].map((side) => {
  const [seat, hand] = ['suit-', 'suit-hand-'].map((n) => site.stage.r.items.find((i) => i.chunk.name === n + side));
  const along = (a, b) => [0, 1, 2].reduce((s, i) => s + seat.model[a * 4 + i] * hand.model[b * 4 + i], 0);
  const [x, y] = site.stage.r.project([0, 0, 0], hand.model.slice(12, 15));
  return { on: hand.visible, x, y, back: (Math.atan2(along(2, 1), along(1, 1)) * 180) / Math.PI };
})`;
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
    await sleep(200);
    is('no name is up before something is pointed at', !(await names(p)).length, await names(p));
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
    const still = await silent(p);
    is('every place and every project shows its name when it is pointed at, and only its own', (await p.eval(NAMED)).length === 8 && !still.length, still);
    is('and puts it away again', await until(p, "!document.querySelector('#tags .on')", 400), await names(p));
    const [cx, cy] = await middle(p, 'awards');
    const wide = await p.eval("(() => { const s = site.stage, h = s.hulls.find((o) => o.place === 'awards'); return (50 / Math.hypot(...h.pos.map((v, i) => v - site.cam.pos[i])) / Math.tan(site.cam.fov / 2)) * (innerHeight / 2); })()");
    await p.mouse('mouseMoved', cx + wide + 40, cy);
    is('the pointer beside a world is near enough', await until(p, "document.querySelector('#tags .on')?.hash === '#awards'", 400), await names(p));
    await p.mouse('mouseMoved', cx + wide + 130, cy);
    is('further off is not', await until(p, "!document.querySelector('#tags .on')", 400), await names(p));
    await p.mouse('mouseMoved', cx, cy);
    await sleep(120);
    const [nx, ny] = await p.eval("(() => { const b = document.querySelector('#tags .on').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()");
    await p.mouse('mouseMoved', nx, ny);
    is('a name stays while the pointer is on it', !(await until(p, "!document.querySelector('#tags .on')", 600)), await names(p));
    await p.click(nx, ny);
    is('and leads there', await until(p, open('award-hackcanada')));
    await click(p, '#home');
    await until(p, '!site.flight.busy');
    await sleep(300);
    const tip = (label: string): string => `[...document.querySelectorAll('#tags .on.lit')].some((a) => a.textContent === '${label}')`;
    const [x, y] = await spot(p, 'proj-iris');
    await p.mouse('mouseMoved', x, y);
    is('pointing at a world lights its name', await until(p, tip('Iris'), 400));
    is('and shows the hand', (await p.eval("getComputedStyle(document.getElementById('view')).cursor")) === 'pointer');
    await p.click(x, y);
    is('a click goes there', await until(p, open('proj-iris')));
    is('the name is gone', !(await p.eval(tip('Iris'))));
    await sleep(700);
    const [x2, y2] = await spot(p, 'proj-shieldclaw');
    await p.mouse('mouseMoved', x2, y2);
    is('beside a panel the next one tells its name', await until(p, tip('ShieldClaw'), 400));
    is('next to the pointer', await p.eval(`(() => { const b = document.querySelector('#tags .tip.on').getBoundingClientRect(); return Math.hypot(b.x + b.width / 2 - ${x2}, b.bottom - ${y2}) < 40; })()`));
    await p.click(x2, y2);
    is('and is a click away', await until(p, open('proj-shieldclaw')));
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
    is('and always with something in view, or told where it is', await p.eval(SIGHT));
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
    // near an edge the eyes turn a little that way, but not the course
    const eyes = async (x: number, y: number): Promise<number[]> => {
      await p.mouse('mouseMoved', x, y);
      await sleep(1600);
      return p.eval(GLANCE);
    };
    const near = (v: number[], right: number, up: number): boolean => Math.abs(v[0] - right) < 0.15 && Math.abs(v[1] - up) < 0.15;
    for (const [side, x, y, right, up] of [['right', 1436, 450, 3, 0], ['left', 4, 450, -3, 0], ['top', 1000, 3, 0, 2], ['bottom', 720, 897, 0, -2], ['middle', 1000, 600, 0, 0]] as const) {
      const v = await eyes(x, y);
      is(`a glance to the ${side}`, near(v, right, up), v);
    }
    is('leaves the course alone', far(turned, await quat()) < 1e-3 && far(a, await pos(p)) < 0.5);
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
    const level = `Math.abs(${LEAN}) < 2e-3`;
    is('the horizon is level', await until(p, level, 3000), await p.eval(LEAN));
    // out of a turn at full speed, first one way and then the other
    for (const [key, way] of [['a', 1], ['d', -1]] as const) {
      await p.key('keyDown', 'w', 'KeyW');
      await sleep(500);
      const [least, most] = (await Promise.all([range(p, LEAN, 900), hold(p, key, `Key${key.toUpperCase()}`, 800)]))[0];
      is(`the view leans into a turn with ${key}`, way > 0 ? most > 0.08 && least > -0.02 : least < -0.08 && most < 0.02, [least, most]);
      await p.key('keyUp', 'w', 'KeyW');
      is('and is level after it', await until(p, level, 3000), await p.eval(LEAN));
    }
    await click(p, '#nav a[href="#awards"]');
    await until(p, `${open('award-hackcanada')} && !site.flight.busy`);
    const held = await eyes(4, 450);
    is('no glances beside an open panel', near(held, 0, 0), held);
  }],
  middle: [{}, '', async (p) => {
    await arrive(p);
    await sleep(300);
    const [x] = await spot(p, 'job-tempo');
    is('Tempo is in the middle', Math.abs(x - 720) < 60, x);
    const worlds = (): Promise<number[][]> => p.eval("site.stage.r.bodies.filter((b) => b.id.startsWith('proj-')).map((b) => [...b.pos])");
    const hub: number[] = await p.eval("[...site.stage.r.bodies.find((b) => b.id === 'experience').pos]");
    const moved = async (ms: number): Promise<number[]> => {
      const a = await worlds();
      await sleep(ms);
      const b = await worlds();
      return a.map((q, i) => far(q, b[i]));
    };
    const off = (await worlds()).map((q) => far(q, hub));
    is('with the four projects round it', off.length === 4 && off.every((d) => Math.abs(d - 104) < 1), off);
    const on = await moved(1500);
    is('all of them on their way', on.every((d) => d > 3), on);
    await click(p, '#nav a[href="#projects"]');
    await until(p, open('proj-iris'));
    await sleep(3000);
    const still = await moved(500);
    is('they wait while one of them is visited', still.every((d) => d < 0.02), still);
    await click(p, '#home');
    await until(p, '!site.flight.busy');
    await sleep(1800);
    const again = await moved(900);
    is('and go on afterwards', again.every((d) => d > 1.2), again);
  }],
  suit: [{}, '', async (p) => {
    await arrive(p);
    await sleep(1200);
    const hands = (): Promise<{ on: boolean; x: number; y: number; back: number }[]> => p.eval(HANDS);
    const rest = await hands();
    is('one hand in each lower corner', rest.every((h) => h.on && h.y > 700) && rest[0].x < 400 && rest[1].x > 1040, rest);
    is('nothing leans while nothing is pressed', rest.every((h) => Math.abs(h.back) < 0.5), rest);
    await p.key('keyDown', 'w', 'KeyW');
    is('the jets blow', await until(p, "site.stage.r.items.some((i) => i.chunk.name === 'suit-puff' && i.visible)", 400));
    await sleep(500);
    const push = await hands();
    is('W pushes the sticks forward', push.every((h) => h.back < -8), push);
    await p.key('keyUp', 'w', 'KeyW');
    await sleep(900);
    await p.key('keyDown', 'd', 'KeyD');
    await sleep(500);
    const turn = await hands();
    is('in a turn one goes ahead and the other comes back', turn[0].back < -2 && turn[1].back > 2, turn);
    await p.key('keyUp', 'd', 'KeyD');
    await click(p, '#nav a[href="#contact"]');
    await until(p, open('contact-links'));
    await sleep(1200);
    is('they are out of the way where there is something to read', (await hands()).every((h) => !h.on), await hands());
  }],
  ground: [{}, '', async (p) => {
    await arrive(p);
    await click(p, '#nav a[href="#about"]');
    await until(p, open('about-hello'));
    is('the visitor stands at the net', await until(p, 'site.flight.afoot', 1500));
    await sleep(500);
    is('with the eyes where they belong', Math.abs((await p.eval(EYES)) - 1.75) < 0.05, await p.eval(EYES));
    is('and is told how to walk', await until(p, `${seen('#hint')} && document.getElementById('hint').textContent.includes('to walk')`, 1500));
    const a = await pos(p);
    const [high] = await Promise.all([range(p, EYES, 2700), hold(p, 's', 'KeyS', 2600)]);
    is('S walks back', far(a, await pos(p)) > 5, far(a, await pos(p)));
    is('along the ground', high[0] > 1.55 && high[1] < 2, high);
    is('and the panel stays behind', await until(p, shut, 1500));
    // up to something from further away than it can be read
    await p.eval("(() => { const { pos, dir } = site.stage.stops.find((s) => s.id === 'about-focus'), [x, z] = [pos[0] - dir[0] * 13, pos[2] - dir[2] * 13]; site.flight.place([x, site.stage.lands[0].floor(x, z) + 1.75, z], dir, true); })()");
    await sleep(900);
    is('nothing opens far from everything', await p.eval(shut), await p.eval('site.docked'));
    await hold(p, 'w', 'KeyW', 1500);
    is('walking up to something opens it', await until(p, open('about-focus'), 2500), await p.eval('site.docked'));
    await hold(p, 's', 'KeyS', 2600);
    is('and walking off closes it', await until(p, shut, 1500));
    // from the first spot at the wall of the house
    await p.eval("(() => { const { pos, mark } = site.stage.stops.find((s) => s.id === 'about-hello'); site.flight.place(pos, [mark[0] - pos[0], 0, mark[2] - pos[2]], true); })()");
    const [room] = await Promise.all([range(p, FREE, 3300), hold(p, 'w', 'KeyW', 3200)]);
    is('walls stop them', room[0] > 0.3 && room[0] < 1, room);
    const landings = await p.eval('site.flight.landings');
    const [jump] = await Promise.all([range(p, EYES, 900), hold(p, ' ', 'Space', 100)]);
    is('space jumps', jump[1] > 2.8 && jump[1] < 5, jump);
    is('and lands', await until(p, `site.flight.landings === ${landings + 1} && site.flight.afoot`, 3000));
    await hold(p, ' ', 'Space', 1700);
    is('and takes off when it is held', !(await p.eval('site.flight.afoot')) && (await p.eval(EYES)) > 5, await p.eval(EYES));
    await hold(p, 'c', 'KeyC', 2600);
    is('C comes down', await until(p, 'site.flight.afoot', 1500), await p.eval(EYES));
    // where there is the most room, a click a few steps ahead
    await p.eval(`(() => {
      const l = site.stage.lands[0];
      let best = [0];
      for (let x = -40; x <= 40; x += 2) for (let z = -40; z <= 40; z += 2) if (l.room(l.pos[0] + x, l.pos[2] + z) > best[0]) best = [l.room(l.pos[0] + x, l.pos[2] + z), l.pos[0] + x, l.pos[2] + z];
      site.flight.place([best[1], l.floor(best[1], best[2]) + 1.75, best[2]], [1, 0, 0], true);
    })()`);
    await sleep(400);
    const b = await pos(p);
    await p.click(500, 640);
    is('a click on the ground goes there', (await until(p, 'site.flight.busy', 500)) && (await until(p, '!site.flight.busy && site.flight.afoot')));
    const d = far(b, await pos(p));
    is('and no further', d > 3 && d < 15, d);
    is('looking the same way', await p.eval('(() => { const [x, y, z, w] = site.flight.quat; return -2 * (x * z + w * y) > 0.99; })()'));
  }],
  john: [{}, '', async (p) => {
    await arrive(p);
    // further off than where John looks up
    await p.eval("(() => { const { pos, dir } = site.stage.stops.find((s) => s.id === 'about-hello'), [x, z] = [pos[0] - dir[0] * 18, pos[2] - dir[2] * 18]; site.flight.place([x, site.stage.lands[0].floor(x, z) + 1.75, z], dir, true); })()");
    await sleep(300);
    const [ball, turn] = await Promise.all([range(p, `${JOHN}.ball`, 5000), range(p, `${JOHN}.turn`, 5000)]);
    is('John passes the ball straight up', ball[0] > 1 && ball[1] > 2.5 && ball[1] < 3.5, ball);
    is('and only nods after it', turn[1] - turn[0] < 5, turn);
    await click(p, '#nav a[href="#about"]');
    await until(p, open('about-hello'));
    is('looks up when someone comes', await until(p, `${JOHN}.look > 0.985`, 6000), await p.eval(`${JOHN}.look`));
    is('and waves', await until(p, `${JOHN}.hand > 1.4`, 4000), await p.eval(`${JOHN}.hand`));
    is('once', await until(p, `${JOHN}.hand < 1.1`, 5000), await p.eval(`${JOHN}.hand`));
    const [x, y] = await p.eval(`${JOHN}.at`);
    await p.click(x, y);
    is('and again to someone who clicks on John', await until(p, `${JOHN}.hand > 1.4`, 15000), await p.eval(`${JOHN}.hand`));
    is('with the panel still there', await p.eval(open('about-hello')));
    await hold(p, 'e', 'KeyE', 500);
    await sleep(700);
    is('the look follows whoever walks past', (await p.eval(`${JOHN}.look`)) > 0.97, await p.eval(`${JOHN}.look`));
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
      is('there is always something in view, or told where it is', await p.eval(SIGHT), story);
      const room = await p.eval(ROOM);
      is('and the visitor is out in the open', room > 0.5, [room, story]);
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
    // a group is not left by scrolling, at neither end
    const stays = async (id: string, by: number): Promise<void> => {
      await until(p, `${open(id)} && !site.flight.busy`);
      await sleep(700);
      await wheel(p, by);
      await sleep(400);
      is(`scrolling ${by < 0 ? 'back' : 'on'} from ${id} leads nowhere`, await p.eval(`${open(id)} && !site.flight.busy`), await p.eval('site.docked'));
    };
    await stays('about-hello', -120);
    await click(p, '#nav a[href="#contact"]');
    await stays('contact-links', -120);
    await stays('contact-links', 120);
    await click(p, '#panel .close');
    await until(p, '!site.flight.busy && !site.docked');
    await sleep(700);
    await wheel(p, 120);
    is('after the last one the tour begins again', await until(p, open('about-hello')), await p.eval('site.docked'));
    await sleep(700);
    await wheel(p, 120);
    await until(p, open('about-education'));
    await click(p, '#panel .close');
    await until(p, '!site.flight.busy && !site.docked');
    await sleep(700);
    await wheel(p, 120);
    is('after the cross the tour goes on where it was left', await until(p, open('about-focus')), await p.eval('site.docked'));
    await stays('about-focus', 120);
    await click(p, '#nav a[href="#experience"]');
    await until(p, open('job-tempo'));
    await sleep(700);
    await wheel(p, 120);
    is('Tempo and the projects are one group', await until(p, open('proj-iris')), await p.eval('site.docked'));
    await sleep(700);
    await p.key('keyDown', 'PageUp', 'PageUp', 33);
    is('there and back', await until(p, open('job-tempo')), await p.eval('site.docked'));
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
    is('the next push goes on', await until(p, open('proj-kevolution')), await p.eval('site.docked'));
  }],
  crash: [{}, '', async (p) => {
    await arrive(p);
    // straight at every world there is, with everything open
    const all: string[] = await p.eval('site.stage.r.bodies.filter((b) => b.reach > 1).map((b) => b.id)');
    for (const id of all) {
      await p.eval(`(() => { const { pos, reach } = site.stage.r.bodies.find((b) => b.id === '${id}'), l = Math.hypot(...pos), from = pos.map((x) => x - (x / l) * (reach + 45)); site.flight.place(from, pos.map((x, i) => x - from[i])); })()`);
      const [[low]] = await Promise.all([range(p, ROOM, 3600), hold(p, 'w', 'KeyW', 3500)]);
      is(`nobody ever flies into ${id}`, low > 0.5, low);
      is(`though they get close to ${id}`, low < 15, low);
    }
    is('at every one of them', all.length === 8, all);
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
    // the links at the foot of the panel stay among what stands together
    const groups = [['about-hello', 'about-education', 'about-focus'], ['job-tempo', 'proj-iris', 'proj-kevolution', 'proj-bastion', 'proj-shieldclaw'], ['award-hackcanada', 'award-htv', 'award-ccc', 'award-peo'], ['contact-links']];
    const foot: string[][] = await p.eval(`(() => { const all = ${JSON.stringify(groups.flat())}.map((id) => (site.page.show(id), [...document.querySelectorAll('#next a')].map((a) => (a.getClientRects().length ? a.hash.slice(1) : '')))); site.page.show('about-hello'); return all; })()`);
    is('the arrows never lead out of a group', String(foot) === String(groups.flatMap((g) => g.map((_, i) => [g[i - 1] ?? '', g[i + 1] ?? '']))), foot);
    is('and everything is in one', (await p.eval("document.querySelectorAll('#page article').length")) === foot.length);
    await click(p, '#next [rel=next]');
    is('next goes on', await until(p, open('about-education')));
    await p.key('keyDown', 'Escape', 'Escape', 27);
    is('Escape closes', await until(p, shut, 800));
    is('the address is bare again', (await p.eval('location.hash')) === '');
    is('and leads back out', await until(p, '!site.flight.busy'), await pos(p));
    const still = await silent(p);
    is('to where everything is in view', far(await pos(p), [0, 0, 0]) < 5 && !still.length, [still, await pos(p)]);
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
    is('while the visitor sets off', await until(p, arrived));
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
    const there = await names(p);
    is('all places are on the screen', ['about', 'job-tempo', 'proj-iris', 'awards', 'contact'].every((id) => there.includes(id)), there);
    is('and no hands in front of them', (await p.eval(HANDS)).every((h: { on: boolean }) => !h.on));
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
    const [x, y] = await spot(p, 'proj-iris');
    await p.touch('touchStart', [{ x, y }]);
    await p.touch('touchEnd', []);
    is('a tap on a world goes there', await until(p, open('proj-iris')));
    await sleep(500);
    is('the panel leaves the view free', await p.eval("document.getElementById('panel').getBoundingClientRect().top > innerHeight * 0.4"));
    is('nothing is wider than the screen', (await p.eval('document.documentElement.scrollWidth')) <= 390, await p.eval('document.documentElement.scrollWidth'));
    is('links are big enough to hit', await p.eval("[...document.querySelectorAll('#nav > ol > li > a, #next a:not([hidden]), #panel .close, #tools button')].every((a) => a.getBoundingClientRect().height >= 38)"));
    await click(p, '#mode');
    is('the sheet fits', await until(p, `${seen('#words')} && document.getElementById('words').scrollWidth <= document.getElementById('words').clientWidth`, 800));
  }],
  shapes: [{}, '', async (p) => {
    await arrive(p);
    // fingers do not point, so every name is up
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    is('without a pointer every name is up', await until(p, "document.querySelectorAll('#tags .on').length === 8", 800), await names(p));
    // phones as they are with the bars of the browser on the screen, tablets, small windows
    for (const [width, height] of [[390, 664], [360, 640], [375, 553], [412, 732], [430, 932], [844, 390], [740, 360], [820, 1106], [1024, 690], [1280, 600], [1920, 960]]) {
      await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await sleep(900);
      const boxes = "[...document.querySelectorAll('#tags .on, #hint.on, #home, #nav, #tools')].map((e) => { const b = e.getBoundingClientRect(); return [e.id || e.textContent, b.left, b.top, b.right, b.bottom]; })";
      const all: [string, number, number, number, number][] = await p.eval(boxes);
      const met = all.flatMap((a, i) => all.slice(i + 1).filter((b) => a[1] < b[3] && b[1] < a[3] && a[2] < b[4] && b[2] < a[4]).map((b) => `${a[0]} and ${b[0]}`));
      const there = await names(p);
      is(`every place has a name at ${width}x${height}`, ['about', 'job-tempo', 'awards', 'contact'].every((id) => there.includes(id)) && there.some((id) => id.startsWith('proj-')), there);
      is(`nothing lies on anything else at ${width}x${height}`, !met.length, met);
      const low = await p.eval("[...document.querySelectorAll('#tags .on')].filter((e) => { const id = e.hash.slice(1), at = site.stage.stops.find((s) => s.id === id)?.mark ?? site.stage.hulls.find((h) => h.place === id).pos; return e.getBoundingClientRect().bottom > site.stage.r.project([0, 0, 0], at)[1] - 6; }).map((e) => e.textContent)");
      is(`every name hangs over its world at ${width}x${height}`, !low.length, low);
      const out = await p.eval("site.stage.hulls.filter((h) => { const [x, y] = site.stage.r.project([0, 0, 0], h.pos); return x < 0 || x > innerWidth || y < 54 || y > innerHeight - 54; }).map((h) => h.id)");
      is(`every world is in view at ${width}x${height}`, !out.length, out);
    }
  }],
  turn: [{}, '#/projects/proj-kevolution', async (p) => {
    await arrive(p);
    is('a wide screen', await until(p, open('proj-kevolution')));
    await p.send('Emulation.setDeviceMetricsOverride', { width: 740, height: 360, deviceScaleFactor: 1, mobile: false });
    await sleep(900);
    const [left] = await spot(p, 'proj-kevolution');
    const box = await p.eval("(() => { const b = document.getElementById('panel').getBoundingClientRect(); return [b.left, b.top, b.bottom]; })()");
    is('on a phone on its side the panel stands beside the project, clear of the buttons', left > 60 && left < box[0] - 60 && box[1] > 54 && box[2] < 306, [left, box]);
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    const a = await pos(p);
    await p.send('Emulation.setDeviceMetricsOverride', { width: 500, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    is('made tall, the visitor stays with the project', await p.eval(open('proj-kevolution')));
    is('which has moved', far(a, await pos(p)) > 10, far(a, await pos(p)));
    const [x, y] = await spot(p, 'proj-kevolution');
    is('and is in front', x > 100 && x < 400 && y > 60 && y < 480, [x, y]);
  }],
  calm: [{ reduced: true }, '#/awards', async (p) => {
    is('the sky appears', await until(p, has('sky')));
    await until(p, 'site.flight');
    await p.click(500, 820);
    is('no long flight', await until(p, open('award-hackcanada'), 1500));
    await click(p, '#nav a[href="#about"]');
    is('nor to the ground', await until(p, `${open('about-hello')} && site.flight.afoot`, 400));
    await sleep(1600);
    const still = await p.eval('[...site.stage.r.figure.items[0].bones]');
    await sleep(700);
    is('John stands still', far(still, await p.eval('[...site.stage.r.figure.items[0].bones]')) < 1e-3, far(still, await p.eval('[...site.stage.r.figure.items[0].bones]')));
    is('and looks at the visitor', (await p.eval(`${JOHN}.look`)) > 0.985, await p.eval(`${JOHN}.look`));
    await click(p, '#home');
    await sleep(300);
    const [least, most] = (await Promise.all([range(p, LEAN, 800), hold(p, 'a', 'KeyA', 700)]))[0];
    is('nothing leans in a turn', Math.max(-least, most) < 1e-3, [least, most]);
    await p.mouse('mouseMoved', 4, 450);
    await sleep(600);
    const off: number[] = await p.eval(GLANCE);
    is('nor glances to the side', Math.hypot(...off) < 0.01, off);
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
  // a browser of its own: pages opened by other tools would take the focus away, and the controls are let go of then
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
