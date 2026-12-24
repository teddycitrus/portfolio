// Everything on screen that is not the 3D view: the words, the links to the places, the labels in the world.
// All the words are in the document from the start, on the sheet. The panel shows a copy of the part that belongs to
// the stop the visitor is at.

import { placeOf } from './layout.ts';

export interface Spot {
  id: string;
  /** the place it belongs to; its own id for a place */
  place: string;
  label: string;
}
type On = {
  go(id: string, focus: boolean): void;
  /** a link to somewhere is under the pointer or has the focus */
  near(): void;
  /** the panel was put away */
  close(): void;
  /** the sheet was asked for, or put away */
  read(open: boolean): void;
  sound(on: boolean): void;
  duck(on: boolean): void;
};

const get = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const TITLE = document.title;
const TUBE = 'https://www.youtube-nocookie.com';

export const createPage = (on: On) => {
  const root = document.documentElement;
  const sheet = get('page');
  const words = get('words');
  const panel = get('panel');
  const nav = get('nav');
  const [prev, next] = get('next').querySelectorAll('a');
  const hint = get('hint');
  const sound = get<HTMLButtonElement>('sound');
  const mode = get<HTMLButtonElement>('mode');
  const reading = (): boolean => root.classList.contains('sheet');

  // in the order of the menu; on the sheet itself they stand in two columns
  const places: Spot[] = [...nav.querySelectorAll<HTMLAnchorElement>(':scope > ol > li > a')].map((a) => ({ id: a.hash.slice(1), place: a.hash.slice(1), label: a.textContent }));
  const stops: Spot[] = places.flatMap((p) => [...get(p.id).querySelectorAll('article')].map((a) => ({ id: a.id, place: p.id, label: a.dataset.label! })));
  /** The stops that stand together with this one: those of its place, and Tempo with the projects that go round it. */
  const group = (s: Spot): Spot[] => stops.filter((o) => String(middle(o)) === String(middle(s)));
  const middle = (s: Spot): readonly number[] => placeOf(s.place).pos;
  const known = new Map([...places, ...stops].map((s) => [s.id, s]));
  let shown: string | null = null;
  let said: string | null = null;

  /* ---------- labels in the world ---------- */

  /** the label the pointer is on */
  let over: string | null = null;
  const tags = new Map(
    [...places, ...stops].map((s) => {
      const el = document.createElement('a');
      el.href = `#${s.id}`;
      el.tabIndex = -1;
      el.textContent = s.label;
      el.addEventListener('pointerenter', () => (over = s.id));
      el.addEventListener('pointerleave', () => (over = null));
      get('tags').append(el);
      return [s.id, { el, x: -1e4, y: -1e4, on: false, tip: false, off: false, half: 0 }];
    }),
  );
  /**
   * Puts a label at a point of the screen, or takes it away. A `tip` goes with the pointer and never gets in its way. The
   * label of something out of view has an arrow that points the `way` there, an angle clockwise from the right.
   */
  const tag = (id: string, x = 0, y = 0, visible = false, tip = false, way?: number): void => {
    const t = tags.get(id)!;
    if (t.on !== visible) t.el.classList.toggle('on', (t.on = visible));
    if (!visible) {
      if (over === id) over = null;
      return;
    }
    if (t.tip !== tip) t.el.classList.toggle('tip', (t.tip = tip));
    if (t.off !== (way !== undefined)) {
      t.el.classList.toggle('off', (t.off = way !== undefined));
      t.half = 0;
    }
    if (way !== undefined) t.el.style.setProperty('--way', `${way.toFixed(2)}rad`);
    t.half ||= t.el.offsetWidth / 2 + 8;
    x = Math.max(t.half, Math.min(innerWidth - t.half, x));
    if (Math.abs(t.x - x) > 0.2 || Math.abs(t.y - y) > 0.2) {
      t.el.style.transform = `translate(${(t.x = x).toFixed(1)}px,${(t.y = y).toFixed(1)}px) translate(-50%,-100%)`;
    }
  };

  /** Half the width of a label, with a little room beside it. */
  const half = (id: string): number => {
    const t = tags.get(id)!;
    return t.off ? 70 : (t.half ||= t.el.offsetWidth / 2 + 8);
  };

  /** Marks the label of what is under the pointer. */
  const light = (id: string | null): void => {
    for (const [k, t] of tags) t.el.classList.toggle('lit', k === id);
  };

  /* ---------- links ---------- */

  const target = (e: Event): string | null => {
    const a = (e.target as Element).closest?.('a[href^="#"]');
    return a ? a.getAttribute('href')!.slice(1) : null;
  };
  document.addEventListener('click', (e) => {
    const id = target(e);
    if (id === null || (e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey) return;
    e.preventDefault();
    on.go(id, true);
  });
  let last: string | null = null;
  const near = (e: Event): void => {
    const id = target(e);
    if (id && id !== last) on.near();
    last = id;
  };
  document.addEventListener('pointerover', near);
  document.addEventListener('focusin', near);
  const press = (state: boolean): void => {
    sound.setAttribute('aria-pressed', String(state));
    try {
      localStorage.setItem('sound', state ? 'on' : 'off');
    } catch {
      // private windows may refuse; the choice then lasts as long as the page
    }
  };
  sound.addEventListener('click', () => {
    const state = sound.getAttribute('aria-pressed') !== 'true';
    press(state);
    on.sound(state);
  });
  let loud = true;
  try {
    loud = localStorage.getItem('sound') !== 'off';
  } catch {
    // see above
  }
  sound.setAttribute('aria-pressed', String(loud));

  /* ---------- videos: a picture first, the player only after a click ---------- */

  /** Shakes hands with the video site once there is something to watch. */
  const greet = (): void => {
    if (document.querySelector(`link[href="${TUBE}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = TUBE;
    document.head.append(link);
  };
  let player: { frame: HTMLIFrameElement; box: HTMLElement; html: string } | null = null;
  const stopVideo = (): void => {
    if (!player) return;
    player.box.innerHTML = player.html;
    player = null;
    on.duck(false);
  };
  document.addEventListener('click', (e) => {
    const box = (e.target as Element).closest<HTMLElement>('.video');
    if (!box || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    stopVideo();
    const frame = document.createElement('iframe');
    frame.src = `${TUBE}/embed/${box.dataset.video}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
    frame.title = `${box.dataset.title} demo video`;
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    frame.allowFullscreen = true;
    // the player reports its state once told that someone is listening
    frame.onload = () => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: box.dataset.video, channel: 'widget' }), TUBE);
    player = { frame, box, html: box.innerHTML };
    box.replaceChildren(frame);
    on.duck(true);
  });
  window.addEventListener('message', (e) => {
    if (!player || e.origin !== TUBE || e.source !== player.frame.contentWindow) return;
    let data: { event?: string; info?: number | { playerState?: number } | null };
    try {
      data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    const state = data?.event === 'onStateChange' ? data.info : typeof data?.info === 'object' ? data.info?.playerState : undefined;
    // 1 playing, 3 loading; 2 paused, 0 over
    if (state === 1 || state === 3) on.duck(true);
    else if (state === 0 || state === 2) on.duck(false);
  });

  /* ---------- the panel: one stop ---------- */

  /** Opens the panel on one stop, or closes it. The words stay in it while it fades out. */
  const show = (id: string | null, focus = false): void => {
    if (id !== shown) {
      stopVideo();
      if (id) {
        const copy = get(id).cloneNode(true) as HTMLElement;
        copy.removeAttribute('id');
        get('leaf').replaceChildren(copy);
        panel.scrollTop = 0;
        if (copy.querySelector('.video')) greet();
        // the links at its foot stay among what stands together
        const own = known.get(id)!;
        const all = group(own);
        const i = all.indexOf(own);
        for (const [a, s] of [[prev, all[i - 1]], [next, all[i + 1]]] as const) {
          a.hidden = !s;
          if (!s) continue;
          a.href = `#${s.id}`;
          a.textContent = s.label;
        }
        panel.dataset.stop = id;
        panel.dataset.place = own.place;
      }
      shown = id;
    }
    panel.classList.toggle('open', !!id);
    attend();
    if (id && focus) panel.querySelector('h3')!.focus({ preventScroll: true });
    const s = id ? known.get(id) : undefined;
    for (const a of nav.querySelectorAll('a')) {
      const own = a.getAttribute('href')!.slice(1);
      a.toggleAttribute('aria-current', !!s && (own === s.id || own === s.place));
    }
  };
  /** Only what is in front can be reached with the keyboard. */
  const attend = (): void => {
    get('gate').inert = !root.classList.contains('gate') || reading();
    panel.inert = !shown || reading();
    sheet.inert = !reading();
  };
  panel.querySelector('.close')!.addEventListener('click', () => on.close());

  /* ---------- the sheet: all the words ---------- */

  /** Opens the sheet, at one of its parts if asked to, or puts it away. */
  const read = (open: boolean, id: string | null = null): void => {
    if (open) kept = room();
    root.classList.toggle('sheet', open);
    mode.textContent = open ? 'explore' : 'read';
    attend();
    stopVideo();
    if (!open) return;
    greet();
    words.scrollTop = 0;
    // what shows whole from the top is left there, with the name over it
    if (id && get(id).getBoundingClientRect().bottom > words.getBoundingClientRect().bottom) scroll(id, false);
    // so that the arrow keys and the space bar scroll it
    words.focus({ preventScroll: true });
  };
  const scroll = (id: string | null, soft: boolean): void => {
    const behavior = soft && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant';
    if (id) get(id).scrollIntoView({ behavior });
    else words.scrollTo({ top: 0, behavior });
  };
  /** Without the 3D view the words are simply the page. */
  const plain = (): void => {
    root.removeAttribute('class');
    sheet.inert = false;
    get('sorry').hidden = false;
  };
  mode.addEventListener('click', () => on.read(!reading()));
  sheet.querySelector('.close')!.addEventListener('click', () => on.read(false));
  // a click on what can be seen of the world goes back to it, unless it ends a selection of text
  let inside = false;
  const within = (e: Event): boolean => !!(e.target as Element).closest?.('#page, #bar');
  document.addEventListener('pointerdown', (e) => (inside = within(e)), true);
  document.addEventListener('click', (e) => reading() && !inside && !within(e) && on.read(false), true);

  /* ---------- the free part of the screen ---------- */

  const room = (): { x: number; y: number; w: number; h: number } => {
    const [w, h] = [innerWidth, innerHeight];
    // the panel stands at the side of wide screens and along the bottom of tall ones, where the menu may be too
    const low = getComputedStyle(panel).getPropertyValue('--low');
    if (!shown) return { x: 0, y: 0, w, h: h - Number(low) };
    if (low) return { x: 0, y: 0, w, h: Math.max(h * 0.3, h - panel.offsetHeight) };
    return { x: 0, y: 0, w: w - panel.offsetWidth - 24, h };
  };
  let kept = room();
  attend();

  return {
    places,
    stops,
    /** a place stands for its first stop */
    find: (id: string): Spot | undefined => {
      const s = known.get(id);
      return s && s.id === s.place ? stops.find((t) => t.place === s.id) : s;
    },
    known,
    tag,
    half,
    over: () => over,
    light,
    show,
    attend,
    read,
    scroll,
    plain,
    get loud() {
      return sound.getAttribute('aria-pressed') === 'true';
    },
    hint: (text: string | null): void => {
      if (text === said) return;
      if (text) hint.textContent = text;
      hint.classList.toggle('on', !!text);
      said = text;
    },
    /** Fetches a stop's pictures now rather than when they come into view. */
    warm: (id: string): void => {
      for (const img of get(id).querySelectorAll('img')) img.loading = 'eager';
    },
    title: (id: string | null, open: boolean): void => {
      const s = id ? known.get(id) : undefined;
      // a stop named like its place is named once
      document.title = [...new Set([...(open ? ['Read'] : s ? [s.label, known.get(s.place)!.label] : []), TITLE])].join(' · ');
    },
    /** Free part of the screen beside or above the panel. Behind the sheet it stays what it was. */
    free: (): typeof kept => (reading() ? kept : (kept = room())),
  };
};
export type Page = ReturnType<typeof createPage>;
