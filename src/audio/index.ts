// The score of the site, worked out in the browser from nothing: no audio is ever downloaded.
//
// The beat is locked to the page clock: beat n is heard when performance.now() / 1000 reads n * BEAT (1.2 s), so anything
// on screen can move in time with the music by reading the same clock. The great metronome in `experience` takes four
// beats (4.8 s) for a full swing: far left, with a soft low note, on beats 0 of 4, and far right, a fifth higher, on
// beats 2 of 4. In `contact` a signal goes out on every sixth beat.
import { createEngine, type Weights } from './engine.ts';
import { hire, RATE } from './instruments.ts';
import type { Region, Sfx } from './score.ts';

export { BEAT, createEngine } from './engine.ts';
export { hire } from './instruments.ts';
export type { Region, Sfx };

export interface Score {
  /** Call inside the first user gesture. Never throws, even without Web Audio. */
  start(): void;
  /** Call every frame. `weights` are 0 to 1 for the five places, open space fills the rest; `speed` is 0 to 1. */
  update(weights: Weights, speed: number): void;
  sfx(name: Sfx): void;
  setMuted(muted: boolean): void;
  /** Lowers the music while a video plays. */
  duck(on: boolean): void;
}

/** Time constant of the master fades, seconds, and how long to wait for one to finish. */
const FADE = 0.15;
const FADED_MS = FADE * 6 * 1000;
/** How often notes are booked, ms. */
const TICK_MS = 300;
/** Longest wait for a sleepy sound card after the first click, ms. */
const PATIENCE_MS = 4000;
/** Safari, on phones too: there a context may only be made by the click itself, and is made at once. */
const APPLE = 'GestureEvent' in window;

const openContext = (): AudioContext => {
  try {
    return new AudioContext({ sampleRate: RATE, latencyHint: 'balanced' });
  } catch {
    return new AudioContext();
  }
};

const whenIdle = (work: () => void) => {
  if ('requestIdleCallback' in window) requestIdleCallback(work, { timeout: 1000 });
  else setTimeout(work, 300);
};

/** Makes the opening sounds one after another. */
const rehearse = async () => {
  await hire('cellos');
  await hire('violins');
  await hire('struck');
};

/**
 * Call while the page is loading, with `muted` for a visitor who keeps the sound off: then nothing is prepared at all.
 * `still` tells whether a late frame would go unnoticed right now.
 */
export const createScore = (muted = false, still = () => true): Score => {
  let ctx: AudioContext | undefined;
  let engine: ReturnType<typeof createEngine> | undefined;
  /** the sound card is being woken */
  let waking = false;
  let started = false;
  let ducked = false;
  let clock = 0;
  let sleep = 0;
  let last = 0;

  const open = (): AudioContext => {
    if (!ctx) {
      ctx = openContext();
      void rehearse();
    }
    return ctx;
  };

  // The first context of a browser holds the page while the sound card wakes, for a second or more. Asking which devices
  // there are wakes it in the background and prompts nobody; the context is made after that, asleep. It still takes
  // several frames to come by, so it is made while nothing moves.
  const early = () => {
    if (!still()) return void setTimeout(early, 100);
    waking = false;
    if (muted || ctx) return;
    try {
      void open().suspend();
      settle();
    } catch {
      // without Web Audio there is nothing to prepare
    }
  };
  const rouse = () => {
    const devices = navigator.mediaDevices;
    if (ctx || waking || APPLE || !devices) return;
    waking = true;
    devices.enumerateDevices().then(() => whenIdle(early), early);
  };
  if (!muted) {
    whenIdle(rehearse);
    rouse();
  }

  const audible = () => started && !muted && !document.hidden;

  const tick = () => {
    // while a call or a lost headset holds the audio clock still, notes would pile up and all sound at once
    if (!ctx || ctx.currentTime === last) return;
    last = ctx.currentTime;
    // the steadiest pair of clocks there is, latency included, but it reads zero until the first sound is out
    const { contextTime = 0, performanceTime = 0 } = ctx.getOutputTimestamp();
    engine?.tick(contextTime ? performanceTime / 1000 - contextTime : performance.now() / 1000 - last);
  };

  const duckTo = () => engine?.music.gain.setTargetAtTime(ducked ? 0.08 : 1, ctx!.currentTime, 0.3);

  const wake = async () => {
    clearTimeout(sleep);
    // a click that beats the sound card gets its music a moment later, from `early`
    if (waking) return void setTimeout(early, PATIENCE_MS);
    const context = open();
    if (!engine) {
      engine = createEngine(context, Date.now());
      engine.out.gain.value = 0;
      duckTo();
    }
    await context.resume();
    if (clock || !audible()) return;
    engine.out.gain.setTargetAtTime(1, context.currentTime, FADE);
    clock = window.setInterval(tick, TICK_MS);
  };

  const rest = () => {
    clearInterval(clock);
    clearTimeout(sleep);
    clock = 0;
    if (!ctx) return;
    engine?.out.gain.setTargetAtTime(0, ctx.currentTime, FADE);
    sleep = window.setTimeout(() => void ctx?.suspend(), FADED_MS);
  };

  /** Runs on anything that may change whether the score can be heard. A failure only ever means silence. */
  const settle = () => {
    if (audible()) wake().catch(() => {});
    else rest();
  };

  return {
    start: () => {
      if (started) return;
      started = true;
      document.addEventListener('visibilitychange', settle);
      // iOS stops the context for calls and other apps, and only a new gesture may bring it back
      addEventListener('pointerup', () => ctx?.state !== 'running' && settle());
      settle();
    },
    update: (weights, speed) => {
      if (clock) engine?.update(weights, speed);
    },
    sfx: (name) => {
      if (audible()) engine?.sfx(name);
    },
    setMuted: (next) => {
      muted = next;
      if (!muted) rouse();
      settle();
    },
    duck: (on) => {
      ducked = on;
      duckTo();
    },
  };
};
