// Writes the text of the site into index.html when it is built. The words are there before any script runs: for search
// engines, for reading mode, and for browsers that cannot draw the 3D version.
import { readFileSync } from 'node:fs';

interface Link {
  label: string;
  url: string;
  handle?: string;
}
interface Entry {
  heading?: string;
  body?: string;
  meta?: string[];
  aside?: { heading: string; facts: { label: string; value: string }[] };
  role?: string;
  period?: string;
  description?: string;
  highlights?: string[];
  stack?: string[];
  videoId?: string;
  award?: string;
  team?: boolean;
  links?: Link[];
  event?: string;
  result?: string;
  year?: string;
  project?: string;
}
interface Stop {
  id: string;
  label: string;
  kind: 'profile' | 'job' | 'project' | 'award' | 'links';
  content: Entry;
}
export interface Content {
  profile: { name: string; greeting: string; role: string; location: string; email: string; links: Link[] };
  worlds: { id: string; title: string; stops: Stop[] }[];
}

export const readContent = (): Content => JSON.parse(readFileSync(new URL('../src/content.json', import.meta.url), 'utf8')) as Content;

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const all = <T>(list: readonly T[] | undefined, each: (x: T) => string): string => (list ?? []).map(each).join('');
const away = (url: string): string => (url.startsWith('mailto:') ? '' : ' target="_blank" rel="noreferrer"');
const list = (items: readonly (string | undefined | false)[], name: string, label = ''): string => {
  const real = items.filter((x): x is string => !!x);
  return real.length ? `<ul class="${name}"${label && ` aria-label="${label}"`}>${all(real, (x) => `<li>${esc(x)}</li>`)}</ul>` : '';
};

const article = (stop: Stop, { profile, worlds }: Content): string => {
  const c = stop.content;
  const h = (text: string): string => `<h3 tabindex="-1">${esc(text)}</h3>`;
  switch (stop.kind) {
    case 'profile':
      return (
        h(c.heading!) +
        list(c.meta ?? [], 'meta') +
        `<p>${esc(c.body!)}</p>` +
        (c.aside ? `<h4>${esc(c.aside.heading)}</h4><dl>${all(c.aside.facts, (f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`)}</dl>` : '')
      );
    case 'job':
      return h(c.heading!) + list([c.role, c.period], 'meta') + list(c.highlights ?? [], 'points');
    case 'project':
      return (
        h(c.heading!) +
        list([c.period, c.team && 'Team', c.award], 'meta') +
        (c.videoId
          ? `<div class="video" data-video="${esc(c.videoId)}" data-title="${esc(c.heading!)}"><img src="./posters/${stop.id}.webp" alt="" width="800" height="450" loading="lazy" decoding="async"><a href="https://www.youtube.com/watch?v=${esc(c.videoId)}" target="_blank" rel="noreferrer" aria-label="Play ${esc(c.heading!)} demo video">Watch demo</a></div>`
          : '') +
        `<p class="links">${all(c.links, (l) => `<a href="${esc(l.url)}"${away(l.url)}>${esc(l.label)}</a>`)}</p>` +
        `<p>${esc(c.description!)}</p>` +
        list(c.highlights ?? [], 'points') +
        list(c.stack ?? [], 'stack', 'Stack')
      );
    case 'award': {
      const project = worlds.flatMap((w) => w.stops).find((s) => s.kind === 'project' && s.label === c.project);
      return (
        h(c.event!) +
        `<p class="result">${esc(c.result!)}</p>` +
        list([c.year], 'meta') +
        (c.project ? `<p class="links">Project ${project ? `<a href="#${project.id}">${esc(c.project)}</a>` : esc(c.project)}</p>` : '')
      );
    }
    case 'links':
      return (
        h(profile.name) +
        `<p>${esc(`${profile.role}, ${profile.location}`)}</p>` +
        `<ul class="contacts">${all(profile.links, (l) => `<li><a href="${esc(l.url)}"${away(l.url)}><b>${esc(l.label)}</b> <span>${esc(l.handle ?? '')}</span></a></li>`)}</ul>`
      );
  }
};

/** On the sheet with everything, the name, the ways to get in touch and the rest about John stand beside the work. */
const SIDE = ['contact', 'about'];
const WORK = ['experience', 'awards', 'projects'];

/** Fills the `<!--name-->` slots of index.html. */
export const fill = (html: string, content: Content): string => {
  const { profile, worlds } = content;
  const sections = (ids: readonly string[]): string =>
    all(ids, (id) => {
      const w = worlds.find((x) => x.id === id)!;
      return `<section id="${w.id}" aria-labelledby="${w.id}-title"><h2 id="${w.id}-title">${esc(w.title)}</h2>${all(w.stops, (s) => `<article id="${s.id}" data-label="${esc(s.label)}" data-kind="${s.kind}">${article(s, content)}</article>`)}</section>`;
    });
  const slots: Record<string, string> = {
    name: esc(profile.name),
    greeting: esc(profile.greeting),
    nav: `<ol>${all(worlds, (w) => `<li><a href="#${w.id}">${esc(w.title)}</a>${w.stops.length > 1 ? `<ol>${all(w.stops, (s) => `<li><a href="#${s.id}">${esc(s.label)}</a></li>`)}</ol>` : ''}</li>`)}</ol>`,
    side: sections(SIDE),
    work: sections(WORK),
    year: String(new Date().getFullYear()),
  };
  return html.replace(/<!--(\w+)-->/g, (whole, name: string) => slots[name] ?? whole);
};
