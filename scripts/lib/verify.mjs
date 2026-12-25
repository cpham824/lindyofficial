// Checks a finished build the way a browser would use it: every file it asks
// for must exist, and nothing may point outside the site.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { existsExactly } from './data.mjs';

const ALLOWED_TYPES = new Set([
  '.html',
  '.css',
  '.js',
  '.svg',
  '.woff2',
  '.txt',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.mp4',
  '.webm',
  '.vtt',
]);
const TEXT_TYPES = new Set(['.html', '.css', '.js', '.svg']);

async function listFiles(root, folder = '') {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const name = path.posix.join(folder, entry.name);
      return entry.isDirectory() ? listFiles(root, name) : [name];
    }),
  );
  return nested.flat().sort();
}

// Every local reference in a file, as written.
function findReferences(name, text) {
  const all = (pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
  if (name.endsWith('.html')) {
    const srcsets = all(/\ssrcset="([^"]*)"/g).flatMap((set) =>
      set.split(',').map((part) => part.trim().split(/\s+/)[0]),
    );
    return [...all(/\s(?:src|href|poster|action)="([^"]*)"/g), ...srcsets];
  }
  if (name.endsWith('.css')) return all(/url\(\s*["']?([^"')]+)["']?\s*\)/g);
  if (name.endsWith('.js')) {
    return [
      ...all(/^(?:import|export)\s+(?:[\w*{}\s,]+\s+from\s+)?['"]([^'"]+)['"]/gm),
      ...all(/\bimport\(\s*['"]([^'"]+)['"]/g),
    ];
  }
  if (name.endsWith('.svg')) return all(/\s(?:xlink:)?href="([^"]*)"/g);
  return [];
}

export async function verifyOutput(root) {
  const problems = [];
  const files = await listFiles(root).catch(() => []);
  if (!files.includes('index.html')) return { files, problems: ['index.html is missing'] };

  for (const name of files) {
    const type = path.extname(name).toLowerCase();
    if (name.split('/').some((part) => part.startsWith('.')))
      problems.push(`${name}: hidden files must not be published`);
    if (!ALLOWED_TYPES.has(type)) problems.push(`${name}: this type of file does not belong in the site`);
    if (!TEXT_TYPES.has(type)) continue;

    const text = await readFile(path.join(root, name), 'utf8');
    const withoutNamespaces = text.replace(/xmlns(?::\w+)?="[^"]*"/g, '');
    for (const [address] of withoutNamespaces.matchAll(
      /(?:https?:|wss?:)?\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s"')]*/gi,
    )) {
      problems.push(`${name}: refers to an outside address (${address})`);
    }

    for (const reference of findReferences(name, text)) {
      if (/^[a-z][a-z\d+.-]*:/i.test(reference)) {
        problems.push(`${name}: "${reference}" is not a file in this site`);
      } else if (reference.startsWith('/')) {
        problems.push(`${name}: "${reference}" starts with a slash, so it would break under a subfolder`);
      } else if (reference.startsWith('#')) {
        if (!new RegExp(`\\sid="${reference.slice(1)}"`).test(text))
          problems.push(`${name}: nothing on the page has the id ${reference}`);
      } else {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(name), reference.split(/[?#]/)[0]));
        if (target.startsWith('..') || !(await existsExactly(root, target)))
          problems.push(`${name}: ${reference} does not exist`);
      }
    }
  }

  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  ids
    .filter((id, i) => ids.indexOf(id) !== i)
    .forEach((id) => problems.push(`index.html: the id "${id}" is used twice`));
  if (html.includes('{{')) problems.push('index.html: a template tag was left unfilled');
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) problems.push('index.html: there must be exactly one main heading');
  if (!/<meta name="robots" content="noindex/.test(html))
    problems.push('index.html: the preview must stay out of search engines');
  if (/rel="canonical"|application\/ld\+json|<iframe|<form[^>]*\saction=/i.test(html)) {
    problems.push(
      'index.html: contains something a private preview must not have (canonical link, offer data, frame or form address)',
    );
  }
  for (const tag of html.match(/<img\b[^>]*>/g) ?? []) {
    if (!/\salt="/.test(tag)) problems.push(`index.html: a picture has no alt text (${tag.slice(0, 80)})`);
  }
  return { files, problems };
}
