// A small preview server. It can only read files inside the folder it is given,
// so the repository, its history and the test data are never reachable.

import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createGzip } from 'node:zlib';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.svg', '.txt', '.vtt']);

async function findFile(root, address) {
  let name;
  try {
    name = decodeURIComponent(address.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  if (name.includes('\0') || name.includes('\\')) return null;
  const parts = name.split('/').filter(Boolean);
  if (parts.some((part) => part.startsWith('.'))) return null;
  if (name.endsWith('/') || parts.length === 0) parts.push('index.html');
  try {
    const base = await realpath(root);
    const file = await realpath(path.join(base, ...parts));
    const inside = file.startsWith(base + path.sep);
    const details = await stat(file);
    return inside && details.isFile() && TYPES[path.extname(file).toLowerCase()] ? { file, size: details.size } : null;
  } catch {
    return null;
  }
}

export function createPreviewServer(root) {
  return createServer(async (request, response) => {
    const headers = {
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    };
    const plain = (status, text, extra = {}) =>
      response
        .writeHead(status, { ...headers, ...extra, 'Content-Type': 'text/plain; charset=utf-8' })
        .end(request.method === 'HEAD' ? '' : text);

    if (request.method !== 'GET' && request.method !== 'HEAD')
      return plain(405, 'This preview is read-only.', { Allow: 'GET, HEAD' });
    const found = await findFile(root, request.url ?? '/');
    if (!found) return plain(404, 'Not found.');

    const type = path.extname(found.file).toLowerCase();
    const compress = COMPRESSIBLE.has(type) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
    response.writeHead(200, {
      ...headers,
      'Content-Type': TYPES[type],
      Vary: 'Accept-Encoding',
      ...(compress ? { 'Content-Encoding': 'gzip' } : { 'Content-Length': found.size }),
    });
    if (request.method === 'HEAD') return response.end();
    const stream = createReadStream(found.file).on('error', () => response.destroy());
    return compress ? stream.pipe(createGzip()).pipe(response) : stream.pipe(response);
  });
}
