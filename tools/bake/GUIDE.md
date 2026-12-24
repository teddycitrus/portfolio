# Making things for this world

Everything solid on the site is modelled in code here, baked offline into one small file and drawn by one shader. This is how to add something that looks like it was always there. Read `MISTAKES.md` first. The finished example is the About planet: `worlds/about.ts` and `worlds/about/*.ts`.

## The look

One inked science-fiction album: thin even ink, flat colour, one hard violet shadow, warm light against ink-blue space. The shader does the ink colour, the light, the shade and the outline. The modeller supplies shapes, flat colours and inner lines.

- **Shape first.** Every landmark must be recognised from its silhouette alone, small and dark, before any detail. Model it on real references (blueprints, photographs, drawings), then simplify. A cone on a cylinder is not a design.
- **Flat colour, few colours.** Only `C` from `palette.ts`. Three to five colours per landmark, one of them the accent, the accent on the thing that matters. No gradients.
- **Three sizes of form.** One big mass, a few medium parts, small detail in two or three places only. Leave large calm surfaces.
- **Ink is thin.** Outline weight 1 comes for free. Inner edges `ink({ w: 0.7 })`, marks on a surface 0.4 to 0.6. Rock and other rough shapes need `min`, `taper` and `round`, or they look scratched. Never outline moons, flames or light.
- **Texture marks come in groups** with empty ground between them. If a surface looks busy, delete marks.
- **Nothing floats.** Things stand on the ground (`settle`, `site`), touch what they rest on, and get a contact line (`contact`).
- **It is seen from everywhere.** Visitors fly freely round it and walk up to it. No flat backs, no holes, no missing undersides.
- **Bevels sell size.** Rounded rims, a lip on an opening, a foot under a column, thickness on every plate. Knife-edge boxes read as placeholder.

## The kit

Y is up, +Z is an asset's front, units are about a metre (a door is 2 high). Solids stand on y = 0.

| File | What is in it |
|---|---|
| `shapes.ts` | 2D outlines (`circle rect rounded arch offset curve2`), solids (`box lathe drum ball torus extrude tube bar loft sheet`). `lathe` takes one colour per profile step: the cheapest way to paint bands |
| `sdf.ts` | sculpting: `melt carve carveSoft bump` over simple solids, then `sculpt` to a mesh. For anything organic, worn or carved |
| `mesh.ts` | the `Mesh`: `add move turnX/Y/Z scale ring each mirrored warp paint glow smooth cut ink line refine split outline bind` |
| `ink.ts`, `bvh.ts` | strokes; `contact(a, b)` inks where two parts meet; `drop` puts a point on a surface |
| `terrain.ts`, `place.ts` | planet ground, dunes; `site`, `litSite`, `settle`, `beside` for standing things on it |
| `land.ts` | ground visitors walk on: its height and the free room on it, measured from the finished world |
| `pose.ts` | a bound figure in four poses, to look at before anything moves it |
| `noise.ts` | seeded `noise fbm ridge cells rng`. Never `Math.random` |
| `palette.ts` | all colours |
| `pack.ts`, `model.ts` | what a world hands over: `Part`, `Motion`, `Model`, `StopView` |

Worth knowing:

- `smooth(0)` or `smooth: 0` shades every face flat and shares all vertices: right for rock, crystals and boxes, and half the size. Smooth shading is for round things only.
- `cut(field, { w, inside, outside })` draws a clean painted border across any mesh; add `thin: true` for bands narrower than the triangles.
- Outlines come from back faces, so every part must be a closed solid. Give cloth, blades and plates a thickness (`sheet` has `solid`).
- `glow(1)` is for lamps and light only. It ignores sun and shadow.
- Round things of radius 1 or more need 28 to 48 segments, small rods 5 to 8.
- A shape used many times is one part with `places`, not many copies.
- `ink()` goes on each finished piece before it is added to the others.
- `lines` on a part is the distance at which its strokes have faded. `reach` hides small things beyond a distance. `step` is the grid its points are rounded to; only things seen from very close need a finer one, a face `0.0001`.
- A shadow needs a step of three texels to come out clean: 0.1 in a close square (`close` in `Model`; 26 units and 1024 texels are right for one landmark), 0.2 and more in the square for the whole body. Paint thinner steps as bands.
- A hollow thing lit from inside casts no shadows (`shadow: 0`): its opening would throw ragged ones over its own walls.
- Coplanar faces flicker: leave 0.03 between a plate and what it lies on, or cut the plate's outline into the surface.
- Ink does not show on dark things. Give them lighter seams, as on John's trousers.
- Draw the edges that explain a form, not every edge: `ink()` on a whole tower gave 2,700 strokes and a grey smudge from afar.

Movement is declared, not programmed: `motion: { kind: 'spin' | 'swing' | 'slide' | 'watch' | 'wave', ... }` on a part, about the part's own origin (see `Motion` in `src/gl/world.ts`; `wave` bends flags and tails). `on: 'other-part'` lets it ride on another moving part. Moving parts cast no shadow. Movement is slow: a period of 6 s is fast here, 20 to 90 s is normal. The projects go round as a whole: each is a `Moon` with an `angle` on the ring of `src/layout.ts`, and takes its shadows, stop and balls along (see `worlds/projects.ts`).

What moves in ways that cannot be declared is marked `live`, stays out of the baked shadows and is moved by a program of its own, as John and the ball are by `src/john.ts`. The visitor's arms (`worlds/suit.ts`) belong to no world; `src/suit.ts` moves them.

Visitors cannot hit anything. By default a world is measured from its middle and they are kept above that surface. A part marked `open` is left out, so they can go through it; balls in `posts` say where it is solid all the same. A structure that is mostly holes lists balls in `solids` and is not measured at all.

A world with `walk` can be walked on. It names the part that is the ground, says how far one may go (`within`), and lists what the bake cannot see (`posts`). Whatever stands higher than a knee and hangs lower than a head is in the way, and so is every spot that cannot be reached on foot, such as the inside of a house. `roof` is a ball for something overhead. A stop with `foot: true` is moved to the height of the visitor's eyes.

## Figures

John is one closed skin per piece of clothing, all in one mesh, and stands with the feet on y = 0 looking along +Z. `src/bones.ts` has the skeleton. `bind()` ties every point and stroke to a bone, or to two that share it, and comes last. The program moves few things (hips, back, wrists, the look) and the limbs follow by reaching.

`tools/bake/worlds/about/john/look.ts` shows the figure in all poses, `worlds/suit/look.ts` the arms with the sticks at their limits. Look at both after every change of a joint, and at the moving thing on the site.

## Checking

```
node tools/preview.ts tools/bake/worlds/about/house.ts   # any landmark file: asset() or parts(), optional stop and space, see model.ts
node tools/preview.ts about                              # a world: from space, every stop, and its extra views
```

Pictures go to `node_modules/.cache/preview` or `--out <dir>`; `--views a,b`, `--size 1440x900`, `--dpr 1`, `--time 4` for moving parts. Look at every picture, at full size, from every side, and compare it with the references. The first version is never the last one: list what is wrong, fix it, look again.

Ask of each picture: Is it clear what it is at a glance? Does it look drawn by the same hand as the About planet? Is any edge jagged, any line broken, any part floating or cut open? Is there one thing too many?

## Limits

The whole world has to load in well under a second. A landmark gets at most 6,000 vertices and 1,600 strokes, a planet's ground 12,000 vertices. John has 16,000, as visitors stand right in front. `preview` prints the counts. Fewer is better: every segment must be visible at the distance people see it from.
