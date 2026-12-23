declare module '*.bin' {
  const url: string;
  export default url;
}

interface Window {
  /** the world file, on its way since the top of the page: see vite.config.ts */
  world?: Promise<Response>;
  /** what was clicked before the program was there: see index.html */
  early?: HTMLElement;
}
