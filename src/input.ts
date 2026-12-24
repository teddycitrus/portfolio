// Turns mouse, finger, wheel and keys into what the flight and the site understand. Every gesture means one thing: drag
// looks round, a click or tap goes there, the wheel is the next or previous stop of a group, keys and a pinch move. The
// letters and the arrows do the same, in the air and on the ground: ahead, back, turn left, turn right.
import type { Controls } from './flight.ts';

/** A press that moves less than this many pixels is a click; fingers are less steady. */
const STILL = { mouse: 4, touch: 9 };
/** A longer press is not a click any more, ms. */
const LONG = 600;
/** Fingers have less room to drag in. */
const TOUCH = 1.5;
/** A view that was thrown comes to rest this quickly, s. */
const GLIDE = 0.24;
/** Finger travel for full speed, in CSS pixels. */
const PINCH = 90;
/** The wheel: how far it has to turn for a step, how long it then rests, and the pause that ends one push of a touchpad. */
const TURN = 40;
const REST = 650;
const PAUSE = 140;

const KEYS: Record<string, readonly ['ahead' | 'side' | 'turn' | 'lift', number]> = {
  KeyW: ['ahead', 1],
  ArrowUp: ['ahead', 1],
  KeyS: ['ahead', -1],
  ArrowDown: ['ahead', -1],
  KeyA: ['turn', -1],
  KeyD: ['turn', 1],
  ArrowLeft: ['turn', -1],
  ArrowRight: ['turn', 1],
  KeyQ: ['side', -1],
  KeyE: ['side', 1],
  Space: ['lift', 1],
  KeyC: ['lift', -1],
};
/** Keys that turn a page, as anywhere else. */
const PAGES: Record<string, number> = { PageDown: 1, PageUp: -1 };

export interface Input {
  readonly controls: Controls;
  /** pointer in CSS pixels, null when it is off the scene */
  readonly pointer: { x: number; y: number } | null;
  /** the mouse wherever it is in the window, over the scene or over words; null for fingers */
  readonly mouse: { x: number; y: number } | null;
  readonly dragging: boolean;
  /** seconds the visitor has spent looking round, moving and going up */
  readonly looked: number;
  readonly moved: number;
  readonly lifted: number;
  /** call once a frame; `turn` is how many radians a pixel in the middle of the screen covers */
  update(dt: number, turn: number): void;
  /** let go of everything */
  release(): void;
}

export const createInput = (canvas: HTMLCanvasElement, on: { tap(x: number, y: number): void; step(by: number): void; active(): boolean }): Input => {
  const controls: Controls = { ahead: 0, side: 0, lift: 0, turn: 0, lookX: 0, lookY: 0 };
  const down = new Set<string>();
  const fingers = new Map<number, { x: number; y: number }>();
  let pointer: { x: number; y: number } | null = null;
  let mouse: { x: number; y: number } | null = null;
  let press: { id: number; at: number; x: number; y: number; touch: boolean; moved: boolean } | null = null;
  /** pixels dragged since the last frame, and how fast the view goes on after it is let go, pixels a second */
  const drag = { x: 0, y: 0 };
  const throwing = { x: 0, y: 0 };
  /** distance of two fingers when they came down */
  let apart = 0;
  let looked = 0;
  let moved = 0;
  let lifted = 0;

  /** The spot half way between all fingers. */
  const middle = (): { x: number; y: number; wide: number } => {
    const [a, b = a] = fingers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    throwing.x = throwing.y = 0;
    if (fingers.size === 1) {
      press = { id: e.pointerId, at: e.timeStamp, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', moved: false };
      pointer = { x: e.clientX, y: e.clientY };
    } else {
      if (press) press.moved = true;
      apart = middle().wide;
    }
    // take the focus off whatever link was used last, so keys fly again
    (document.activeElement as HTMLElement | null)?.blur();
  });
  window.addEventListener('pointermove', (e) => {
    mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    const f = fingers.get(e.pointerId);
    if (!f) {
      if (e.pointerType === 'mouse') pointer = e.target === canvas ? { x: e.clientX, y: e.clientY } : null;
      return;
    }
    const before = middle();
    [f.x, f.y] = [e.clientX, e.clientY];
    const now = middle();
    pointer = { x: e.clientX, y: e.clientY };
    if (press && !press.moved) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < (press.touch ? STILL.touch : STILL.mouse)) return;
      press.moved = true;
    }
    const k = press?.touch ? TOUCH : 1;
    drag.x += (now.x - before.x) * k;
    drag.y += (now.y - before.y) * k;
  });
  const up = (e: PointerEvent): void => {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) return;
    const tap = press && e.type === 'pointerup' && !press.moved && e.timeStamp - press.at < LONG;
    if (press?.touch) pointer = null;
    press = null;
    if (tap) on.tap(e.clientX, e.clientY);
  };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.documentElement.addEventListener('pointerleave', () => fingers.size || (pointer = mouse = null));

  /* ---------- the wheel ---------- */

  let turned = 0;
  let toward = 0;
  let last = 0;
  let size = 0;
  let rest = 0;
  /** a touchpad goes on rolling long after the fingers have left it: wait for a pause or a new push */
  let spent = false;
  window.addEventListener(
    'wheel',
    (e) => {
      if (!on.active() || e.ctrlKey) return;
      const by = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      const pause = e.timeStamp - last > PAUSE;
      const push = Math.abs(by) > size * 1.5 + 12;
      const back = by * toward < 0;
      last = e.timeStamp;
      size = pause ? Math.abs(by) : size * 0.7 + Math.abs(by) * 0.3;
      if (by) toward = Math.sign(by);
      // words that go on under the edge of their box come first, and whoever reaches the end of them rests there
      const box = (e.target as Element).closest?.('#panel');
      if (box && (by < 0 ? box.scrollTop > 1 : box.scrollTop < box.scrollHeight - box.clientHeight - 1)) {
        spent = true;
        rest = e.timeStamp + REST;
        return;
      }
      if (e.timeStamp < rest && !back) return;
      if (pause || push || back) spent = false;
      if (pause || back) turned = 0;
      if (spent) return;
      turned += by;
      if (Math.abs(turned) < TURN) return;
      spent = true;
      rest = e.timeStamp + REST;
      turned = 0;
      on.step(toward);
    },
    { passive: true },
  );

  /* ---------- keys ---------- */

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !on.active()) return;
    const el = document.activeElement;
    if (PAGES[e.code]) {
      e.preventDefault();
      if (!e.repeat) on.step(e.shiftKey ? -PAGES[e.code] : PAGES[e.code]);
      return;
    }
    if (!KEYS[e.code]) return;
    // space presses the focused button
    if (e.code === 'Space' && el?.matches('a, button')) return;
    // these scroll the panel if there is more of it and it has the focus
    const box = /Arrow(Up|Down)|Space/.test(e.code) && el?.closest('#panel');
    if (box && box.scrollHeight > box.clientHeight + 1) return;
    e.preventDefault();
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  const release = (): void => {
    down.clear();
    fingers.clear();
    press = null;
    throwing.x = throwing.y = 0;
  };
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);

  return {
    controls,
    get pointer() {
      return pointer;
    },
    get mouse() {
      return mouse;
    },
    get dragging() {
      return !!press?.moved;
    },
    get looked() {
      return looked;
    },
    get moved() {
      return moved;
    },
    get lifted() {
      return lifted;
    },
    update(dt, turn) {
      const c = controls;
      c.ahead = c.side = c.turn = c.lift = 0;
      for (const code of down) {
        const [axis, by] = KEYS[code];
        c[axis] = Math.max(-1, Math.min(1, c[axis] + by));
      }
      if (fingers.size > 1) c.ahead = Math.max(-1, Math.min(1, (middle().wide - apart) / PINCH));
      if (fingers.size) {
        // remembers the speed of the last moments, for when it is let go
        const keep = Math.exp(-dt / 0.05);
        throwing.x = throwing.x * keep + (drag.x / dt) * (1 - keep);
        throwing.y = throwing.y * keep + (drag.y / dt) * (1 - keep);
        c.lookX = drag.x * turn;
        c.lookY = drag.y * turn;
        if (press?.moved) looked += dt;
      } else {
        const keep = Math.exp(-dt / GLIDE);
        c.lookX = throwing.x * GLIDE * (1 - keep) * turn;
        c.lookY = throwing.y * GLIDE * (1 - keep) * turn;
        throwing.x *= keep;
        throwing.y *= keep;
      }
      drag.x = drag.y = 0;
      if (c.ahead || c.side) moved += dt;
      if (c.lift > 0) lifted += dt;
    },
    release,
  };
};
