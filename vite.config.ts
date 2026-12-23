import { type Plugin, defineConfig } from 'vite';
import { fill, readContent } from './tools/page.ts';

/** Puts the words into the page, and in the build also the styles and an early start for the world file. */
const page = (): Plugin => ({
  name: 'page',
  transformIndexHtml: {
    order: 'post',
    handler: (html, { bundle }) => {
      let out = fill(html, readContent());
      if (!bundle) return out;
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset') continue;
        if (file.fileName.endsWith('.css')) {
          // paths in the styles were relative to the styles
          const css = String(file.source).trim().replace(/url\(\.\//g, 'url(./assets/');
          out = out.replace(new RegExp(`<link[^>]*${file.fileName.replace(/[.]/g, '\\.')}[^>]*>`), () => `<style>${css}</style>`);
          delete bundle[file.fileName];
        }
        // the world is asked for by a line of script: Safari would load a preloaded file a second time for fetch()
        const early = file.fileName.endsWith('.bin') ? `<script>var world = fetch('./${file.fileName}');</script>` : file.fileName.endsWith('.woff2') ? `<link rel="preload" href="./${file.fileName}" as="font" crossorigin />` : '';
        if (early) out = out.replace('</title>', () => `</title>\n    ${early}`);
      }
      return out;
    },
  },
  configureServer: (server) => {
    server.watcher.add('src/content.json');
    server.watcher.on('change', (f) => f.endsWith('content.json') && server.ws.send({ type: 'full-reload' }));
  },
});

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.bin'],
  build: { target: 'es2022', modulePreload: false, assetsInlineLimit: 0 },
  plugins: [page()],
});
