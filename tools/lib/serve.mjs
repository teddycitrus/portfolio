// Static server that compresses like the host does, so measured transfer sizes are real.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { brotliCompressSync, constants } from 'node:zlib';
import { extname, join, normalize } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
};
const PACKED = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.xml', '.webmanifest', '.wasm', '.bin']);

export const serve = (root, port = 0) =>
  new Promise((resolve) => {
    const cache = new Map();
    const server = createServer(async (req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = normalize(join(root, path));
      try {
        if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
        const type = extname(file);
        let hit = cache.get(file);
        if (!hit) {
          const raw = await readFile(file);
          const body = PACKED.has(type) ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : raw;
          hit = { body, br: PACKED.has(type) };
          cache.set(file, hit);
        }
        res.writeHead(200, {
          'content-type': TYPES[type] ?? 'application/octet-stream',
          'content-length': hit.body.length,
          'cache-control': 'public, max-age=3600',
          ...(hit.br ? { 'content-encoding': 'br' } : {}),
        });
        res.end(hit.body);
      } catch {
        res.writeHead(404);
        res.end('not found');
      }
    });
    server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }));
  });
