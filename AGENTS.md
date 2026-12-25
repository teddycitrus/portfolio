# Agent notes

Read `MISTAKES.md` before trying a new approach or feature, and add to it whenever something fails, gets rejected or turns out slower or uglier than hoped.

## Commands

- `npm run dev` serves the site on port 5173. On Windows, killing the shell can leave the Vite node process holding the port: find it with `netstat -ano | grep 5173` and stop that one.
- `npm run check` typechecks, `npm run build` typechecks and builds, `npm test` walks through the site in headless Chrome the way different visitors would. `node tools/walk.ts phone back` runs only these, and `SEED=5 node tools/walk.ts chance` sends another one who does things at random.
- `npm run bake` models every world and writes `src/world.bin`. Run it after any change in `tools/bake` or `src/layout.ts`, and commit the file with the change.
- `npm run shots -- space proj-iris --size 390x844 --dpr 3 --mobile` photographs the running site; `node tools/preview.ts about` photographs one world or landmark without the site.
- `npm run measure` measures the built site on the real graphics card. `npm run build` first.
- `node tools/audio/live.mjs` plays the score in Chrome for four minutes and checks it: timing, loudness, leaks, sleeping. `node tools/audio/render.mjs` writes it to WAV files and `python -I tools/audio/analyse.py` measures those (needs numpy and scipy). Run them after any change in `src/audio`.
- Every browser tool draws on the real card, through Direct3D 11. With `GPU=swiftshader` the site shows only its words, as on any machine without a graphics card.

## Rules

- No runtime dependencies, no image textures, no audio files. A new one needs a measured reason.
- All words live in `src/content.json`; `tools/page.ts` writes them into the page at build time. No copy in scripts.
- Nothing is created, compiled or downloaded in flight. Everything is on the graphics card before the first flight. Code that runs for every item of every frame makes no arrays, vectors or closures of its own.
- Tempo is in the middle, a round planet with its real logo on it and nothing else, and the projects go round it. Every body holds something to read, the opening screen offers `explore` and `read` side by side, and when nothing is in view the edge of the screen tells where the nearest thing is.
- Names in the world stay hidden until the pointer is on a world or beside it, one at a time. Touch screens have nothing to point with and show them all.
- One look: `src/gl/look.ts` holds the constants, `tools/bake/palette.ts` the colours, `tools/bake/GUIDE.md` the modelling rules. A new landmark is modelled on references and looked at from every side.
- One hint at a time, no captions that repeat a title, nothing that frames the view except the visitor's own hands in the lower corners, which go wherever there is something to read.
- The visitor turns the view, nothing else does. It leans only while it turns. In the air, with no panel open, the eyes turn up to 3 degrees toward an edge the mouse is near; the course stays. With reduced motion the view neither leans, bobs nor glances and John stands still.
- Feedback is often dictated. Check odd nouns against the names in `src/content.json` before building anything.
- John was modelled after private photographs. They are not in the repository and stay out of it.
- John's face is measured, in millimetres from the point between the pupils, and settled. The hair is parted in the middle and lies flat, the ears lie close, and John is clean shaven: no stubble, no shadow over the lip, no mole on the forehead. Change only the part that was named.
- The icon is the JM monogram with its orbit, in every size in `public/`. `planet.svg` belongs to the 404 page.
- Music is slow and soft: no drums, no noise beds, no sustained drone.
- A drawing pass sets all the state it depends on, and never counts on what the one before left behind.
- Shaders must be safe on Metal: never `pow()` a base that can be negative, never `normalize()` a vector that can be zero, never `atan(0, 0)`, no unrolled noise loops.
- Budgets at 1440x900 and 1.5 pixels per point on an integrated card: 600 KB in all, 3.5 ms of GPU and 1 ms of script a frame, no frame over 20 ms on a trip, no long task after the first click.

## Where things are

| Path | What it does |
|---|---|
| `src/main.ts` | the loop, the state (`gate`, `launch`, `fly`, with or without the sheet), links, what the pointer hits, names in the world |
| `src/flight.ts`, `src/input.ts` | how the visitor flies, walks and is taken somewhere; mouse, finger and keys |
| `src/land.ts`, `tools/bake/land.ts` | ground one can walk on: height and free room under every spot, and how they are measured |
| `src/suit.ts` | the visitor's arms, the sticks of the jetpack and its small clouds |
| `src/john.ts`, `src/bones.ts` | John at the net: what happens on each beat, the skeleton and how limbs reach |
| `src/stage.ts`, `src/gl/` | the world on screen: file format, renderer, shaders, movement, the ring of projects |
| `src/page.ts`, `src/style.css` | the sheet with all the words, the panel with a copy of one stop, names, hints |
| `src/audio/` | the score and the effects, all worked out in the browser |
| `src/layout.ts` | where every place is on wide and on tall screens, its air, the ring |
| `tools/bake/worlds/` | one file per world, one folder of landmarks each |

In development `window.site` exposes the camera, the flight, the page, the stage and the state.

## Publishing

- A push to `main` publishes: Vercel builds it in about 15 seconds and serves it at www.johnmannully.com, where the bare domain leads too. Look at the live site afterwards, not only at the tick.
- Page views are counted once Web Analytics is switched on in the Vercel project and the site is deployed again. Until then `/_vercel/insights/script.js` answers 404, which harms nothing else.

## Adding a stop

1. Add it to its world in `src/content.json` with a new id and one of the kinds in `tools/page.ts`.
2. Model its landmark in `tools/bake/worlds/<place>/`, check it with `node tools/preview.ts <file>`, and add its parts and a stop with the same id to `tools/bake/worlds/<place>.ts`.
3. `npm run bake`, look at it with `npm run shots -- <id>` on a wide screen, on a phone (`--size 390x664 --mobile`) and on one held sideways, then `npm test`.
