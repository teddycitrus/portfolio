# Mistakes

Read the part that fits before trying a new approach or feature. Add an entry whenever something fails, gets rejected or turns out slower or uglier than hoped: what was tried, what happened, the rule that follows.

## Rejected on sight

- **Glass room with ceiling, walls and frame bars around the view.** Strong dislike. Rule: nothing overhead or at the sides; the visitor's own hands show in the lower corners and nothing else does.
- **A ship round the visitor.** Its nose stood still at the lower edge whatever the keys did, and was called weird and rigid. Rule: the visitor is somebody, not a passenger. Hands push the way they want to go, the view leans into turns, and starting and stopping take weight.
- **Boxed or ticking loading bars.** Rejected twice. Rule: no progress furniture; load fast enough not to need it.
- **Rows of key hints over the scene.** Rule: one short hint at a time, gone once used.
- **Filling the surface.** Crystals, mushrooms, jellies, deer, rings on the ground and floating polygons competed with the monuments. Rule: one landmark per idea, empty ground around it.
- **A play on a name instead of the thing.** Tempo was a metronome, first in a dockyard with cranes and half a ship, then alone. The one was called random stuff, the other bare. Rule: what stands for a stop is one clear thing that belongs there, round like the worlds next to it: a planet with the logo.
- **Bodies with nothing to read.** A whale, drifting rocks and a ringed giant as a frame for the projects. Visitors flew there and found nothing, and the giant took the middle of the picture. Rule: every body holds a part of the portfolio or goes, and the work is in the middle.
- **Another icon in place of the JM monogram.** The rebuild put a ringed planet there, and the initials were missed. Rule: the icon is the monogram with its orbit.
- **Drums, shakers and busy melodies.** Called annoying. Rule: slow pads, soft tones, no percussion.
- **Looping noise (hyperspace roar, wind).** Heard as waves crashing, and once kept looping after a bug. Rule: noise only inside short sounds that end by themselves.
- **Loud ship drone.** Rule: nothing sustained under the music.

## Getting about

- **Travel on rails from a lobby.** Planets were buttons; the visitor never flew. Rule: the visitor holds the controls, the autopilot is a shortcut.
- **Hold the button to fly, steer with the distance from the middle.** Called hard to navigate and weird. Rule: gestures people know. Drag looks, a click goes there, the wheel is the next stop, keys fly.
- **A view that follows an idle pointer.** It felt like drifting. Rule: nothing moves unless the visitor asked for it. The one exception was asked for: a glance of a few degrees near the edges of the screen, which ends, leaves the course alone and goes back.
- **A horizon that leans near planets.** Up stopped meaning up. Rule: the view is two angles, left-right and up-down.
- **A view that never leans.** The answer to the entry above went too far: turning with the keys felt like sliding a camera. Rule: it leans for as long as a turn lasts and is level again after it. `node tools/walk.ts fly` checks both.
- **Opening a panel because of a look.** Dragging the view past a landmark opened its panel over the view. Rule: a panel opens after a click, a link, the wheel, or going up to something by hand.
- **A panel that came back.** It opens a little before the trip is over, and the spot was noted at that moment. At the end of the trip the visitor was far enough from it to count as a new arrival, so a closed panel opened again. Rule: note where the trip ends, not where the visitor is.
- **One idea of standing still.** Walking pace is slower than what counts as resting in open space, so panels opened in mid-stride. Rule: compare a speed with the fastest there is at that spot.
- **Clicks into the open that tilt the view.** Each click tipped it toward the click, so a few in the lower half ended staring at the sand. Rule: work from the horizon, never from the current tilt.
- **Nothing in view with a name.** A third of what a random visitor saw was sky or ground. Rule: when no name is on the screen, the nearest one is shown at the edge with an arrow. `node tools/walk.ts chance` checks it.
- **The wheel over the panel turned the page** instead of scrolling the words. Rule: words that go on come first, and their end holds for a moment.
- **A rest after each wheel step** swallowed a change of direction. Rule: a change of direction always counts.
- **The last match instead of the nearest.** Two places overlap at their edges and the wrong one was called "here". Rule: compare distances.
- **Planning a trip past things that move.** The way was clear when planned and blocked on arrival. Rule: keep clear of the whole ring whatever turns on it, and stop the ring while someone is near it.
- **Ignoring the ring because of the wrong distance.** The test for "already among them" used the distance to all ground, so a visitor standing on another world was let through the ring. Rule: ask exactly the question that is meant. Thousands of simulated trips found it, looking did not.
- **Tuning with one world loaded.** The edge of the system pushed the visitor back because only one place existed. Rule: test flight with every place, even as plain balls.
- **Many small balls to keep visitors off a rock.** They left holes where they met. Rule: few large ones, then measure what sticks out.
- **Balls round the bowl of the radio dish.** One large one kept everybody far from it, and between small ones they came through. Rule: one ball that touches the bowl from below, and hundreds of flights at it from every side.
- **The wide arrangement on a phone.** Worlds the size of a fingernail. Rule: tall screens have positions of their own (`tall` in `src/layout.ts`).
- **Phones at their full height.** With the bars of the browser on the screen an iPhone shows 664 points, not 844: the hint lay on two names and two worlds were under the buttons. Rule: test the sizes browsers leave, `node tools/walk.ts shapes`.
- **Hands over the menu.** On phones they covered the hint and the buttons. Rule: what belongs to the picture stays above the bars, and goes where there is nothing to do.

## On foot

- **A click near a landmark meant the landmark.** Its ball took every click on the open ground round it, so nobody could walk there. Rule: where one can walk, follow the line of sight to what stands there.
- **Lines of sight through thin walls.** They missed the wall between two samples and led into the house. Rule: fill in every spot that cannot be reached on foot and measure the free room on the filled map.
- **Ground that takes hold of whoever flies low.** It did so over walls and roofs as well, and visitors ended up inside them. Rule: come down only where there is room to stand.
- **Eyes that follow the ground exactly.** Going down a steep dune jerked the view. Rule: the feet follow the ground, the eyes follow the feet softly.
- **Shadows made to be seen from the air.** Their edges on the dunes were a saw once somebody stood beside them. Rule: look again from the new place whenever visitors can go somewhere new.

## Words and page

- **A temple nobody had asked for.** Feedback is often dictated, and "temple" was Tempo. The projects went round a fortress for a whole version. Rule: check odd nouns against the names in `src/content.json`.

- **Names over every world all the time.** They read as clutter. Rule: a name shows when the pointer is on its world or beside it, and stays while the pointer is on the name, which takes the mouse away from the scene.
- **Words behind the 3D view.** People who hire skim. Rule: the opening screen says who this is and offers both ways in side by side, and the words are one click away from anywhere.
- **One element as panel and as page.** Both needed other sizes, focus and scrolling and broke each other. Rule: all words live on the sheet, the panel shows a copy of one part.
- **Writing the root's class list as a whole.** Closing the words dropped the class that shows the sky, and everything stayed blue. Rule: switch single classes, and let a test count colours on the screen.
- **`class=""` is not the same as no class.** The plain page kept its hidden parts. Rule: remove the attribute.
- **Two stories in one panel.** The closed article kept its place while fading out and the next one was put under it. Rule: replace the content, never stack it.
- **Arrows that led out of the group.** From Contact the panel led back to the PEO Challenge, which was confusing. Rule: the links at the foot of a panel, the wheel and Page Up and Down stay among what stands together: About, Tempo with its projects, the awards. What stands alone has none.
- **Links under the text.** On a laptop they fell below the edge of the panel. Rule: links come right after the picture.
- **Separators after each fact.** On a narrow card the line ended in a dangling slash. Rule: put the slash before, and clip the one that starts a line.
- **Labels in the way.** They hid the house, the hint covered the flag and a world was cut off on arrival. Rule: look at every screen shape before calling a layout done.
- **Scrolling to what was already in view.** Read, pressed at Tempo, opened the sheet 59 px down and cut the name off at its top. Rule: scroll only to what does not show whole without it.
- **State that starts at NaN or at zero.** Labels flashed in the corner and the camera jumped on the first frame. Rule: give every smoothed value a real first value.
- **Copying an object with its getters.** The site kept reading the values of the first moment. Rule: `Object.assign` onto the object that owns them.
- **Two names for one array.** The boat was added to the list of worlds in the file as well. Rule: copy before adding.
- **A rule tried on one stop only.** Tab titles join the stop and its place, and at Contact that read "Contact · Contact". Rule: list what a rule gives for every stop.

## Drawing

- **Realistic planet textures and PBR surfaces.** 2 to 4 MB of baked maps, 29 shader programs, 7 to 11 ms of GPU time a frame. Rule: one small shader for everything, no image textures.
- **React, three.js and postprocessing for a mostly fixed scene.** 1.5 MB of script. three.js alone took the same GPU time as hand-written WebGL2 with 120 KB against 3 KB and three times the CPU time. Rule: raw WebGL2, no runtime dependency without a measured reason.
- **Unrolled noise loops on Direct3D.** Two sky shaders took 20 s each to compile and the GPU was reset. Rule: no heavy noise loops in shaders; bake offline, and time every link on D3D11.
- **Undefined maths on Metal.** `pow()` of a negative base, `normalize()` of a zero vector and `atan(0, 0)` give NaN on Safari. Direct3D and SwiftShader hide it. Rule: clamp every base and guard every normalize.
- **Shadows that were never drawn.** The sky is painted with the writing of depths off, and clearing obeys that switch too. The sheet of shadows stayed blank, which Chrome and Firefox take for sun everywhere and Safari for shade. The studio looked right, because it cast them before any sky. Rule: a pass sets the state it needs itself, and the site is what gets checked: `node tools/walk.ts shade` compares every place with and without the sheet.
- **`smoothstep` with falling edges.** Undefined in GLSL, although every machine here accepts it. Rule: `fade()`.
- **Judging visuals in SwiftShader.** It hid NaN and negative colours. Rule: check on the real card.
- **Ray-traced corner shading.** Looked smudged and rendered, doubled the vertices and took 8 s to bake. Rule: two flat tones; ink and cast shadows do the grounding.
- **Outlines and shadows at a distance.** A thin beam seen edge-on turned its shadow into a dotted line under the horizon. Rule: switch suspects off one at a time before changing anything, and widen the shadow filter with the ground a pixel covers.
- **Fading one sky into another.** Navy mixed with peach goes through grey. Rule: move along the gradient instead of mixing two far colours.
- **Flat shading from world positions.** 300 units from the origin the slope of a pixel drowns in rounding. Rule: pass positions counted from the eye.
- **A shadow offset in units of depth.** It grew with the size of the body and ate fine shadows whole. Rule: measure it in texels of the shadow square.
- **Relief lower than the shadow offset.** Low kerbs threw saw-toothed scraps of shadow. An offset that follows the slope added dots, and a higher threshold for grazing light moved the light on every planet. Rule: paint thin steps, model thick ones.
- **More lookups for softer shadow edges.** Four more, and only where the light grazes, took twice the GPU time everywhere, also where they never ran. Spreading the nine there are made the edges hairy. Rule: draw every change of the solid shader flat out against the old one. A finer square costs nothing while flying.
- **Shadow squares as large as they can be.** 84 MB in one sheet, taller than some phones allow, for shadows that looked the same at less than a third of that. Rule: start small and enlarge a square only where a picture asks for it.
- **Cast shadows inside the geode.** Its ragged opening threw blotches over its own facets. Rule: a hollow thing lit from inside casts none.
- **Outlines between the parts of something seen from a fixed seat.** They left lavender patches where parts touch. Rule: outline 0 where only one side is ever seen, and draw the edges that matter.
- **See-through solids.** The back faces of a bottle are inked like any outline, so glass never looks like glass. Rule: nothing transparent.

## Modelling

- **Primitive props.** Cones, boxes and lathes with flat colours read as unfinished and as several styles at once. Rule: one look from one shader, and every silhouette modelled on a real reference.
- **Rocks from imagination.** Flat-topped stacks looked like sawn logs, and props spread evenly round a planet like corks. Rule: model from photographs, group things, leave gaps, one colour per face where bands must stay sharp.
- **Dunes over the side of the planet.** The edge looked like a peeled potato. Rule: sand on the level top, bare rock down the side.
- **Things that turn into eyes and tools.** A bell with its clapper level with the rim, a round boss, two craters side by side: all eyes. Equal fingers on a claw: a spanner. A star plan on a ball: a gear. Rule: look at the silhouette from every side before adding detail, and ask what else it could be.
- **A frame louder than what it holds.** The bands of the double helix were so broad that they hid the rungs, its gate so heavy that it covered the lower half, and plain boxes on it looked like placeholders. Rule: what tells the story gets the room and the contrast; the frame gets thin.
- **A boat's nose drawn as a roof.** A flat deck with trim beside it read as the gable of a house. Rule: sink the deck below the rail and let the planks meet at the stem.
- **Single flat faces on a smooth shape.** A fold on every side of a triangle made it flat, and John had bright specks beside the mouth. Rule: skin and cloth never fall back to flat shading.
- **The usual grid for a face.** Points rounded to the step that suits a house moved lips and lids. Rule: `step: 0.0001` for whatever is seen from an arm's length.
- **Judging a figure by its parts.** Head, body and arms were each right alone, and then the ball stood 8 cm deep in the jacket. Rule: look at every moment of the movement with everything in place.
- **A whole new face when only the hair was too wide.** The remark was that the head is too wide. The answer was another skull, nose, mouth, skin, ears, glasses and hair, measured from photographs. None of it was liked, and the first face came back. Rule: change what was named and leave the rest alone to the millimetre; compare old and new side by side, and count what moved.
- **Four groups of walks at the same time.** The machine was so busy that a tap on the space bar lasted long enough to count as holding it, and `ground` failed on a jump that was fine. Rule: at most two groups at once, and a walk that fails in company is run again alone before anything is changed.
- **A head aimed at what is right above it.** Left and right mean nothing there: a ball 7 cm off the middle turned John's head by up to 69 degrees on every pass. Rule: the head nods after it and the eyes do the rest, and a movement is measured over many rounds before it is called done.
- **Arms that reach for what is out of reach.** The elbows locked, and snapped open when the hands turned back. Rule: slow a limb down before it is straight, keep both hands of a grip on one shared spot, and measure the acceleration of elbows and fingertips over whole beats.
- **Hands closed by feel.** Clasped for a pass, the fingers went through each other. Rule: solve for the grip with the fingers as capsules, and look at it from above, below and the side.
- **The stubble of one day.** The photographs showed a shadow on the jaw, so it was painted, and John is clean shaven. Rule: take the shape of a face from a photograph, not what a razor changes.
- **Dark ink on dark cloth.** The folds vanished. Rule: light seams on dark things.
- **Loose edge ink on sculpted rock.** Every fold drew its own dash and rock looked like scratched glass. Rule: join folds into strokes, drop the short ones, taper the ends (`ink({ min, taper, round })`).
- **An even grid for planet ground.** Coarse next to a landmark, wasteful elsewhere. Rule: split triangles by the error they leave (`ground` in `tools/bake/terrain.ts`).
- **Sculpted openings with thin lips, cracks narrower than a sculpting cell, craters in flat-faced rock.** All came out ragged. Rule: build rows outward from the opening's edge, cut faceted rock with planes, cover a hole with a lofted ring.
- **Dropping points onto a surface at a rim.** `drop` slips into cracks. Rule: take the points from the shape that made the rim.
- **Crystal clusters judged from one distance.** Rich from the stop, porridge from afar. Rule: look from both.
- **Bands cut into a ball.** Splitting triangles along the edges gave kinks and slivers. Rule: work out the border curves first and build strips between them.
- **A pattern that does not close round a sphere.** A broken number of waves left a step at longitude zero. Rule: whole numbers of waves round a full turn.
- **Flat pieces on curved glass, rings that share a radius.** They cut through each other and flickered. Rule: follow the curve with strips, and nest rings with a gap.
- **Hanging drift on round steps.** Sand on them looked bitten off. Rule: sand lies against straight walls and in the open.
- **Scattering without looking.** Random cacti grew inside the telescope dome and a rock stood on the volleyball court. Rule: keep-out circles round every landmark and along the view from its stop.
- **One NaN in a stroke** moved every stroke after it, in every world, without a word. Rule: the packer stops at any point that is no number.
- **At most 256 surfaces.** The geode needed 319 and the packer stopped. Rule: make room in a format before the content needs it.

## Sound

- **Making the AudioContext in the first click.** Its constructor waits for the sound service and froze the page for 0.3 to 3.6 s, right in the launch. Rule: make it early, asleep, and only resume it in the click.
- **Waking the sound card with a silent clip.** Fine on a warm machine. In fresh browsers the context still held the page for up to 1.2 s in most runs. Rule: ask for the list of devices first, which wakes it in the background.
- **Making the context as soon as the sound card is awake.** One question to the system is left that nothing gets round, also not a context without a device that gets one later: 10 to 150 ms, and in the middle of the launch for whoever clicked early. Rule: make it only while nothing moves.
- **Near-pure pads that stand still.** Heard as a drone, and no reverb or filter fixed it. Rule: a section of players for every held note, with vibrato of 12 to 15 cents. At 6 cents the choir turned into an organ.
- **One sample stretched over two and a half octaves.** The vibrato ran from 2.5 to 15 Hz. Rule: keep a held sample within about ten semitones.
- **Leading the voices without the bass.** More than half of the chords in `awards` had a muddy low third. Rule: tell the voices where the bass is.
- **An oscillator starts at 440 Hz** and swooped down to its note. Rule: set the first frequency.
- **A live reverb.** 2.1 s of processor time a minute. Rule: bake the hall into the samples and run at 24 kHz.
- **Booking a whole piece at once.** 5 to 44 s of processor time a minute. Rule: one beat ahead.
- **Low notes that ring for 19 s,** mostly unheard. Rule: measure the decay and cut the sample there.
- **Timing by `currentTime`.** Up to 270 ms off what is heard. Rule: `getOutputTimestamp()`, and count beats on the page's clock.
- **Trusting offline renders.** They hid a crash of the scheduler. Rule: `tools/audio/live.mjs` plays it for real, with changes of place.
- **Effects set on their own.** Docking was 10 dB over the music. Rule: set them against the loudest twentieth of the music.
- **An automatic judge of music.** It liked the disliked tracks better. Rule: try a judge on known likes and dislikes first.

## Speed and loading

- **One scene per planet behind a veil.** Every landing mounted a new scene and stalled 280 to 416 ms. Rule: one continuous world, nothing created or compiled in flight.
- **First paint behind WebGL.** Creating the context in the first script blocked the opening screen. Rule: let the browser paint once, then wake the graphics card.
- **A preload link for a file that `fetch()` reads.** Safari does not hand the preloaded copy over and loaded every world twice. Rule: ask for it with a line of script at the top of the page, and count requests in every engine.
- **A click before the program was there** did nothing: on a slow connection the opening screen is up to a second early. Rule: the page keeps the first click for the program.
- **The 3D view on a machine without a graphics card.** The processor takes half a second a frame, fewer pixels hardly help, and the context option meant to refuse such machines let them in. Rule: read the name of the driver and show the words. `node tools/walk.ts soft` checks it.
- **Only the good day.** When the world file did not arrive the visitor flew through streaks for ever, when the program did not arrive the buttons did nothing, and when a phone took the graphics card away from a tab in the background only names over an empty sky were left. Rule: block each thing the site needs once and look at what is left. `node tools/walk.ts cut torn dropped flat soft` does.
- **A guard that took every frame over 100 ms for a hiccup.** So the slowest cards were the ones it never helped. Rule: count time as well as frames.
- **Storing what can be worked out.** The first world file held finished vertices, normals and outlines: 594 KB. Grid points, connections and one material per face gave the same picture in 216 KB. Rule: ship the smallest description, derive the rest, prove it with a picture difference.
- **One giant decode function.** The browser kept recompiling it: 99 ms against 59 for the same code in small functions. Rule: keep hot loops in small functions.
- **Planning trips on the fine grid.** Up to 40 ms, and 117 on a slow machine. A third of the samples was enough: 10 to 20 ms at worst, with no near miss in 8,800 trips. Rule: spend precision only where it is felt.
- **Cold code in the first trip.** The first plan took 23 ms, the same one later 1 ms. Rule: do it once for nothing while the opening screen shows.
- **Small throwaway things in code that runs every frame.** Arrays taken apart, vectors and closures made on the way, and plain arrays handed to WebGL, which boxes every number in them: 79 KB a frame. Reading values one by one, scratch vectors and typed arrays made it 10 KB and a third less script time, with every pixel the same. Rule: profile memory by function, and prove a clean-up by comparing pixels on a fixed clock.
- **Brotli for the world file.** 47 KB less, but only with a header that the host has to send, and nothing would load without it. Rule: no savings that can break the site from outside.
- **Removing buried faces by casting rays.** 4% less for seconds of baking. Not worth it.
- **Inlined styles with relative paths.** The font was requested from the wrong folder once the styles moved into the page. Rule: check the network list of the built site.

## Measuring and tools

- **Measuring GPU time once, or in a fresh browser.** One engine read 12.4 ms, then 2.2 ms for the same scene. An idle card also runs at a low clock, and the same frame reads twice as long. Rule: compare two versions turn by turn in the same browser, and draw flat out as a cross-check.
- **Frames drawn flat out without clearing depths.** The same switch as with the shadows: each frame was tested against the one before, most of it was skipped, and the numbers came out a third to a half too low. Rule: when a number changes for no reason, find the reason before trusting either.
- **Believing the late frames of a slowed-down processor.** Frames of 100 ms on the phone profile looked like the site's fault. An almost empty page had them too: the slow-down itself makes them. Rule: run an empty page as a control.
- **A probe that hooked the first WebGL context.** It caught a throwaway check and reported zero draws. Rule: follow the context that draws, and distrust a zero.
- **Optimising the shader by eye.** Two rewrites looked cheaper and measured the same. Rule: take one pass out at a time to see where the time goes.
- **Comparing pictures in YUV.** The difference came out plain green. Rule: compare in RGB (`format=gbrp`).
- **Comparing a peak with an average.** The check of the crossfades reported a bump that was none. Rule: mean with mean, peak with peak.
- **Walks that never failed.** Two new ones passed with the thing they check taken out. Rule: break it in a copy first and see the walk notice.
- **Only scripted walks.** They do what the author would do, and passed while a random visitor was lost a third of the time. Rule: let chance click too.
- **A check that changed what it checked.** The packer opened its own output, and on a Node `Buffer` `slice()` is a view, so opening it undid the packing. Rule: read back the finished file.
- **Blaming the site for a test browser.** The Windows build of Safari's engine loses a canvas that changes its size and draws all weights of a font alike. A bare canvas and a font of Windows did the same. Rule: try it without any code of the site first.
- **A new browser for every picture.** After a few hundred runs Windows took minutes to let go of the ended ones and every timing was off. Rule: tools share one browser that closes itself when idle; only measurements start their own.
- **A pilot that shared its browser.** Pages opened by other tools took the focus and the controls were let go of. Rule: anything that holds a button gets a browser of its own.
- **Chains with `&&` that stop half way.** The old file was measured. Rule: check the number that should have changed.
