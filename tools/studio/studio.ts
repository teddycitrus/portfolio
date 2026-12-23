// Looks at baked parts through the site's own renderer. Driven by tools/preview.ts through window.studio.
import { type Quat, type Vec3, norm, qlook, sub } from '../../src/math.ts';
import { type Air, type Body, Renderer, itemsOf } from '../../src/gl/renderer.ts';
import { makeStars } from '../../src/gl/stars.ts';
import { move } from '../../src/gl/motion.ts';
import { loadWorld } from '../../src/gl/world.ts';

interface Shot {
  pos: Vec3;
  look: Vec3;
  up: Vec3;
  fov?: number;
  air: Partial<Air>;
  /** seconds into every motion */
  time: number;
}

const r = new Renderer(document.getElementById('c') as HTMLCanvasElement);

const open = async (file: string, body: Body, sun: Vec3): Promise<void> => {
  const [world] = await Promise.all([loadWorld(file), r.compiled()]);
  r.uploadStars(makeStars());
  r.upload(world);
  r.sunPos = sun;
  r.bodies = [body];
  r.items.length = 0;
  r.items.push(...itemsOf(world.chunks, 0, body.pos));
  r.castShadows();
};

const draw = (s: Shot): void => {
  r.resize(innerWidth, innerHeight, devicePixelRatio);
  const dir = norm([0, 0, 0] as Vec3, sub([0, 0, 0] as Vec3, s.look, s.pos));
  move(r.items, s.time, s.pos);
  r.time = s.time;
  Object.assign(r.air, { amount: 0, up: s.up, body: -1, haze: 0 }, s.air);
  r.draw({ pos: s.pos, quat: qlook([0, 0, 0, 1] as Quat, dir, s.up), fov: ((s.fov ?? 60) * Math.PI) / 180, shiftX: 0, shiftY: 0 });
};

/** Draws inside a frame, so a screenshot taken right after finds it. */
const show = (s: Shot): Promise<void> =>
  new Promise((done) =>
    requestAnimationFrame(() => {
      draw(s);
      requestAnimationFrame(() => {
        draw(s);
        done();
      });
    }),
  );

declare global {
  interface Window {
    studio: { open: typeof open; show: typeof show; r: Renderer };
  }
}
window.studio = { open, show, r };
