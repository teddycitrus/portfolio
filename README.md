<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
<div align="center">

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]

</div>

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <h3 align="center">John Mannully, Portfolio</h3>
  <p align="center">
    A portfolio as a small star system to explore with a jetpack
    <br />
    <a href="https://johnmannully.com/"><strong>Visit the site »</strong></a>
    <br />
    <a href="https://github.com/teddycitrus/portfolio"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="https://github.com/teddycitrus/portfolio/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/teddycitrus/portfolio/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li><a href="#architecture">Architecture</a></li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
      </ul>
    </li>
    <li>
      <a href="#usage">Usage</a>
      <ul>
        <li><a href="#controls">Controls</a></li>
        <li><a href="#links">Links</a></li>
        <li><a href="#changing-the-words">Changing the words</a></li>
        <li><a href="#changing-the-worlds">Changing the worlds</a></li>
      </ul>
    </li>
    <li><a href="#performance">Performance</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

[![The system on arrival][screenshot]](https://johnmannully.com/)

An interactive portfolio in first person. Five places float in one continuous space, and each holds one part of the portfolio:

* **About**: a desert planet to walk on, with a house that is also a pipe organ, a Gothic tower, a great telescope, and John passing a volleyball at the net
* **Experience**: an orbital dockyard built round a giant metronome that keeps time with the music
* **Projects**: four small worlds going round the dockyard, each sculpted for one project
* **Awards**: a cracked geode with a golden relic for every award
* **Contact**: an ice asteroid with a radio dish, which can be walked on too

Click something and the jetpack takes you there, or fly by hand, land and walk. There are no loading screens, no scene changes, no image textures and no audio files: the worlds are modelled in code and baked into one small file, one shader inks them like a comic, and the music is worked out in the browser. For readers in a hurry, the opening screen also leads to every word on one sheet.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![TypeScript][TypeScript-badge]][TypeScript-url]
* [![WebGL2][WebGL-badge]][WebGL-url]
* [![Web Audio][Audio-badge]][Audio-url]
* [![Vite][Vite-badge]][Vite-url]
* [![Vercel][Vercel-badge]][Vercel-url]

The site itself has no runtime dependencies.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ARCHITECTURE -->
## Architecture

Two halves. The tools run on a developer's machine: they model the worlds in code, bake them into `src/world.bin` and photograph and measure the result. The words are written into the page when it is built, so search engines, the sheet and machines that cannot draw the worlds all get the same text.

```mermaid
flowchart LR
  Kit["Modelling kit<br/><sub>shapes, sculpting, ink</sub>"]
  Worlds["Worlds and landmarks<br/><sub>tools/bake/worlds</sub>"]
  Bake["Bake<br/><sub>points, folds, strokes</sub>"]
  File[("world.bin")]
  Words[("content.json")]
  Writer["Page writer<br/><sub>tools/page.ts</sub>"]
  Html["index.html<br/><sub>all the words</sub>"]

  Kit --> Worlds
  Worlds -- "meshes, stops" --> Bake
  Bake --> File
  Words --> Writer
  Writer -- "at build time" --> Html
```

The site is a single page with one loop:

```mermaid
flowchart TB
  Visitor([Visitor])
  File[("world.bin")]
  Input["Input<br/><sub>mouse, finger, keys</sub>"]
  Main["Loop and state<br/><sub>gate, launch, fly</sub>"]
  Flight["Flight<br/><sub>flying, walking, autopilot</sub>"]
  Stage["Stage and renderer<br/><sub>raw WebGL2</sub>"]
  Alive["John and the suit<br/><sub>posed for every frame</sub>"]
  Page["Page<br/><sub>sheet, panel, names</sub>"]
  Score["Score<br/><sub>Web Audio</sub>"]

  Visitor --> Input
  Input -- "controls, clicks" --> Main
  Main -- "controls, trips" --> Flight
  Flight -- "place and view" --> Main
  Main -- "camera" --> Stage
  Main -- "pushes and turns, where the visitor is" --> Alive
  Alive -- "bones, arms, clouds" --> Stage
  Main -- "which stop is open" --> Page
  Main -- "how near each place is" --> Score
  Stage -- "ground, free room, moving worlds" --> Flight
  File -- "loaded once" --> Stage
```

One visit, from the address bar to the first project:

```mermaid
sequenceDiagram
  actor V as Visitor
  participant M as Page and loop
  participant S as Stage
  participant F as Flight
  participant A as Score

  V->>M: opens the page
  M->>M: ask for world.bin
  M-->>V: the name, "explore" and "read"
  M->>A: wake the sound card in the background
  M->>S: six programs, world.bin
  S-->>V: stars
  S->>S: rebuild worlds, cast shadows
  S-->>V: the five places fade in
  V->>M: clicks anywhere
  M->>A: start the music
  M-->>V: 2.4 s flight into the system
  V->>M: clicks Iris
  M->>F: goTo(proj-iris)
  loop every frame
    M->>S: bring Iris round the ring
    F-->>M: place and view
    M->>S: camera
    M->>A: how near each place is, ten times a second
  end
  M-->>V: the panel, at 90 percent of the way
  Note over V,A: The address now leads straight to Iris and can be shared
```

What always holds:

1. The page paints before any graphics work starts, and the words never wait for it. A click that comes before the program does is kept for it.
2. Everything there is to draw is on the graphics card before the visitor can arrive. After that nothing is compiled, uploaded or fetched, apart from a video the visitor asks to play.
3. The sun never moves, and a world that does takes its shadows along, so shadows are drawn once into one sheet and only read after that. Only John has a small sheet that is drawn again for every frame, while the visitor is near.
4. A frame is drawn front to back into the screen's own buffer, the visitor's arms first: solids, outlines, sky, stars, dust, strokes. There are no extra passes.
5. Trips keep clear of the whole ring the projects go round on, wherever they are by then, and the ring stops while someone is near it.
6. A name shows while the pointer is on its world or beside it, one at a time; on touch screens all of them show. When nothing with a name is in view, the nearest one is shown at the edge of the screen.
7. When frames keep coming late, fewer pixels are drawn. The steps are 1.5, 1.25, 1, 0.8 and 0.65 pixels per point.

Limits and fallbacks:

- Without WebGL 2, a graphics card or script, or when the program or the worlds do not arrive, the same document shows as a page to read.
- When the system takes the graphics card away, as phones do with tabs in the background, everything is put back onto it and the visitor is where they were.
- With reduced motion turned on, trips are instant, the view neither leans, bobs nor glances, John stands still and so does the ring.
- Sound never starts before the first click or key, sleeps when the tab is hidden and gets out of the way of videos.
- Visitors cannot hit anything: speed falls with the distance to the nearest surface, and the part of a move that closes in too fast is taken out. On foot the same is done with a baked map of the free room round every spot.

`tools/bake/GUIDE.md` explains the look and the modelling kit. `MISTAKES.md` lists everything that was tried and did not work.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node.js 24 or newer, which runs the TypeScript tools as they are
* Google Chrome, only for the pictures, the walkthrough and the measurements

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/teddycitrus/portfolio.git
   cd portfolio
   ```
2. Install the tools
   ```sh
   npm install
   ```
3. Start the site on http://localhost:5173
   ```sh
   npm run dev
   ```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE -->
## Usage

| Command | What it does |
|---|---|
| `npm run dev` | serves the site and reloads on changes |
| `npm run build` | typechecks and builds into `dist` |
| `npm run bake` | models every world and writes `src/world.bin` |
| `npm test` | walks through the site in headless Chrome the way different visitors would |
| `npm run shots -- space proj-iris` | photographs the site, see `tools/shot.ts` for sizes and phones |
| `npm run measure` | measures downloads, frame times and trips of the built site |

### Controls

| | Mouse and keys | Touch |
|---|---|---|
| Look round | drag; A, D or the left and right arrow keys turn | drag |
| Glance to a side while flying | the mouse near that edge of the screen | |
| Go somewhere | click it, its name or the menu | tap it, its name or the menu |
| Next and previous in the same group | wheel, Page Down, Page Up, the links at the foot of the panel | the links at the foot of the panel |
| On to where the tour was left, from out in the open | wheel, Page Down | |
| Fly and walk | W and S or the up and down arrow keys, Q and E sideways, a click on the ground | two fingers, apart or together; a tap on the ground |
| Up and down | Space, which also jumps and takes off, and C | a tap on the sky |
| Back to the view of everything | the name at the top, Esc or the cross; on the ground Esc and the cross first close the panel | the name at the top, or the cross when not on the ground |
| All the words on one sheet | the button at the top right | the button at the top right |

### Links

The address follows where you are, so any view can be shared: `#/awards` flies to the first award, `#/projects/proj-iris` to one project, and `#/read` or `#/read/awards` opens the sheet with all the words.

### Changing the words

Everything the site says is in `src/content.json`. A stop's `kind` (`profile`, `job`, `project`, `award`, `links`) decides how it is written out by `tools/page.ts`.

### Changing the worlds

Landmarks are modelled in `tools/bake/worlds`. `node tools/preview.ts <file>` photographs one from all sides, `npm run bake` puts everything into `src/world.bin`. Commit that file with the change.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- PERFORMANCE -->
## Performance

Measured with `npm run measure` at 1440x900 and 1.5 pixels per point, on a laptop with an integrated Intel Arc 140V, with the built site served locally:

| | |
|---|---|
| Downloaded before the first click | 495 KB in 5 files |
| Downloaded after it | two video stills, 24 KB |
| Opening screen painted | 0.1 s |
| All five places there | 0.3 s, or 0.6 s in a browser that has just been started |
| Script a frame, median | 0.3 to 0.7 ms |
| Script and graphics a frame, drawn flat out | 0.9 to 1.6 ms, of the 16.7 ms there are |
| Trip from one stop to the next | 0.9 to 1.9 s |
| Longest frame on a trip | 20.5 ms, so none was missed |
| Script memory after a visit to every stop | 6 MB |

On a slow 4G connection (`--net slow4g`) the opening screen is painted after 0.4 s and the last place is there after 3 s.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

This is a personal site, but bug reports and suggestions are welcome. File an issue, or fork the repo and open a pull request.

1. Fork the project
2. Create your feature branch (`git checkout -b feature/my-feature`)
3. Commit your changes (`git commit -m 'added my feature'`)
4. Push to the branch (`git push origin feature/my-feature`)
5. Open a pull request

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

John Mannully: [LinkedIn](https://www.linkedin.com/in/john-mannully/) &middot; [GitHub](https://github.com/teddycitrus)

Live site: [https://johnmannully.com](https://johnmannully.com/)

Project Link: [https://github.com/teddycitrus/portfolio](https://github.com/teddycitrus/portfolio)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & BADGES -->
[contributors-shield]: https://img.shields.io/github/contributors/teddycitrus/portfolio.svg?style=for-the-badge&cacheSeconds=60
[contributors-url]: https://github.com/teddycitrus/portfolio/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/teddycitrus/portfolio.svg?style=for-the-badge&cacheSeconds=60
[forks-url]: https://github.com/teddycitrus/portfolio/network/members
[stars-shield]: https://img.shields.io/github/stars/teddycitrus/portfolio.svg?style=for-the-badge&cacheSeconds=60
[stars-url]: https://github.com/teddycitrus/portfolio/stargazers
[issues-shield]: https://img.shields.io/github/issues/teddycitrus/portfolio.svg?style=for-the-badge&cacheSeconds=60
[issues-url]: https://github.com/teddycitrus/portfolio/issues
[license-shield]: https://img.shields.io/github/license/teddycitrus/portfolio.svg?style=for-the-badge&cacheSeconds=60
[license-url]: https://github.com/teddycitrus/portfolio/blob/main/LICENSE
[screenshot]: public/og.jpg

[TypeScript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[WebGL-badge]: https://img.shields.io/badge/WebGL_2-990000?style=for-the-badge&logo=webgl&logoColor=white
[WebGL-url]: https://www.khronos.org/webgl/
[Audio-badge]: https://img.shields.io/badge/Web_Audio-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black
[Audio-url]: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
[Vite-badge]: https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vitejs.dev/
[Vercel-badge]: https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white
[Vercel-url]: https://vercel.com/
