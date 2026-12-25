import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { build } from '../scripts/build.mjs';
import { loadData } from '../scripts/lib/data.mjs';
import { SRC } from '../scripts/lib/paths.mjs';
import { createPreviewServer } from '../scripts/lib/server.mjs';
import { fillTemplate } from '../scripts/lib/template.mjs';
import { verifyOutput } from '../scripts/lib/verify.mjs';
import { createMoneyFormatter } from '../src/scripts/money.js';
import * as fixtures from './fixtures/products.mjs';

let folder;
let site;
let real;
before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'lindy-test-'));
  real = await loadData();
  site = await build({ out: path.join(folder, 'site') });
});
after(() => rm(folder, { recursive: true, force: true }));

const page = async (options) => {
  const { out } = await build({ out: path.join(folder, `page-${Math.random().toString(36).slice(2)}`), ...options });
  return readFile(path.join(out, 'index.html'), 'utf8');
};
const fingerprint = async ({ out, files }) => {
  const hash = createHash('sha256');
  for (const name of files) hash.update(name).update(await readFile(path.join(out, name)));
  return hash.digest('hex');
};
const visibleText = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

test('the real data is valid and the site passes its own checks', async () => {
  assert.deepEqual(real.problems, []);
  assert.deepEqual((await verifyOutput(site.out)).problems, []);
});

test('two builds from the same files are identical', async () => {
  const again = await build({ out: path.join(folder, 'again') });
  assert.deepEqual(again.files, site.files);
  assert.equal(await fingerprint(again), await fingerprint(site));
});

test('the page is complete before any script runs', async () => {
  const html = await readFile(path.join(site.out, 'index.html'), 'utf8');
  const { product, content } = real;
  const chosen = product.variants.find((variant) => variant.id === product.defaultVariantId);
  const text = visibleText(html);
  const price = createMoneyFormatter(content.locale, product.currency)(chosen.priceMinor);
  for (const part of [product.title, product.description, chosen.name, price, content.notices.purchase])
    assert.ok(text.includes(part), part);
  for (const media of chosen.media) assert.ok(html.includes(`src="${media.src}"`), media.src);
});

test('the first price and picture follow the data', async () => {
  const product = fixtures.unequalPrices();
  product.defaultVariantId = 'blue';
  const html = await page({ product });
  assert.match(html, /data-price>\$53\.25</);
  assert.match(html, /<li class="gallery__slide"><img [^>]*pale-blue-three-quarter\.svg/);
  assert.doesNotMatch(visibleText(html), /\$49\.00/);
});

test('no price or color is written by hand in the template or scripts', async () => {
  const template = await readFile(path.join(SRC, 'index.html'), 'utf8');
  assert.doesNotMatch(template, /\$\s?\d/);
  for (const { name } of real.product.variants) assert.ok(!template.includes(name), name);
});

test('one color: no choice is shown and the closing link changes', async () => {
  const html = await page({ product: fixtures.oneColor() });
  assert.doesNotMatch(html, /role="radiogroup"/);
  assert.match(html, /Back to the product<\/a>/);
  assert.doesNotMatch(html, /Choose your color/);
});

test('empty answers, policies and switched-off sections leave no trace', async () => {
  const { product, content } = structuredClone(real);
  const before = await page({ product, content });
  for (const item of content.sections.questions.items.filter((entry) => entry.answer === '')) {
    assert.ok(!before.includes(item.question), item.question);
  }
  assert.doesNotMatch(before, />Shipping<|>Returns</);
  assert.ok(!before.includes(content.sections.lifestyle.heading));

  content.policies.returns = 'Example return text.';
  assert.match(await page({ product, content }), />Returns<svg[\s\S]*Example return text\./);

  content.policies.returns = '';
  content.sections.questions.items.forEach((item) => (item.answer = ''));
  content.campaignLine.show = false;
  content.sections.story.show = false;
  const quiet = await page({ product, content });
  assert.ok(!quiet.includes(content.sections.questions.heading));
  assert.ok(!quiet.includes(content.campaignLine.text));
  assert.ok(!quiet.includes(content.sections.story.heading));
});

test('text from the data can never become code', async () => {
  const product = fixtures.samePrice();
  product.title = '</script><img src=x onerror=alert(1)>"\'&';
  product.variants[0].name = '<b>Lavender</b>';
  const html = await page({ product });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<b>Lavender'));
  assert.equal(html.match(/<\/script>/g).length, 2);
  const data = JSON.parse(html.match(/id="page-data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.product.title, product.title);
});

test('a photo with several sizes becomes a responsive image', async () => {
  const product = fixtures.oneColor();
  const [first] = product.variants[0].media;
  first.sizes = [
    { src: first.src, width: 640 },
    { src: first.src, width: 1280 },
  ];
  assert.match(await page({ product }), new RegExp(`srcset="${first.src} 640w, ${first.src} 1280w" sizes="[^"]+"`));
});

test('bad data stops the build and keeps the last good site', async () => {
  const out = path.join(folder, 'kept');
  await build({ out });
  const product = fixtures.samePrice();
  product.variants[0].media[0].src = 'assets/illustrations/Lavender-Three-Quarter.svg';
  await assert.rejects(build({ out, product }), /no file with exactly that name/);
  assert.deepEqual((await verifyOutput(out)).problems, []);
});

test('the output check catches real breakage', async () => {
  const breakIt = async (change) => {
    const copy = path.join(folder, `broken-${Math.random().toString(36).slice(2)}`);
    await cp(site.out, copy, { recursive: true });
    await change(copy);
    return (await verifyOutput(copy)).problems.join('\n');
  };
  const edit = (name, from, to) => async (root) => {
    const file = path.join(root, name);
    const text = await readFile(file, 'utf8');
    assert.ok(text.includes(from), `${name} no longer contains ${from}`);
    await writeFile(file, text.replace(from, to));
  };
  assert.match(await breakIt((root) => rm(path.join(root, 'scripts/cart.js'))), /cart\.js does not exist/);
  assert.match(
    await breakIt((root) => rename(path.join(root, 'assets/icon.svg'), path.join(root, 'assets/Icon.svg'))),
    /icon\.svg does not exist/,
  );
  assert.match(
    await breakIt(edit('index.html', 'src="scripts/main.js"', 'src="https://cdn.example.com/a.js"')),
    /outside address/,
  );
  assert.match(
    await breakIt(edit('index.html', 'src="scripts/main.js"', 'src="/scripts/main.js"')),
    /starts with a slash/,
  );
  assert.match(
    await breakIt(edit('index.html', 'href="#product"', 'href="#gone"')),
    /nothing on the page has the id #gone/,
  );
  assert.match(
    await breakIt(edit('index.html', '<form class="buy"', '<form action="order" class="buy"')),
    /private preview must not have/,
  );
  assert.match(
    await breakIt(edit('styles/main.css', '../assets/fonts/figtree', '../assets/fonts/missing')),
    /does not exist/,
  );
  assert.match(await breakIt((root) => writeFile(path.join(root, 'notes.md'), 'private')), /does not belong/);
  assert.match(await breakIt((root) => writeFile(path.join(root, '.env'), 'A=1')), /hidden files/);
});

test('unused pictures and test data are not published', () => {
  assert.ok(site.files.every((name) => !/fixture|\.test\.|\.json$|\.md$/.test(name)));
});

test('the template refuses names it does not know', () => {
  assert.equal(fillTemplate('{{a.b}} {{#a.b}}yes{{/a.b}}{{#c}}no{{/c}}', { a: { b: '<' }, c: '' }), '&lt; yes');
  assert.throws(() => fillTemplate('{{typo}}', {}), /typo/);
});

test('public copy avoids claims the brand has not approved', async () => {
  const html = await readFile(path.join(site.out, 'index.html'), 'utf8');
  const claims =
    /\b(?:slim(?:s|ming)?|weight[- ]loss|lose weight|fat|cellulite|lymph\w*|drainage|bloat\w*|detox\w*|cures?|heals?|healing|treats?|treatment|therap\w+|pain|relie(?:f|ves?)|clinical\w*|doctor\w*|FDA|certified|guarantee\w*|warranty|reviews?|rated|bestsell\w*|sale|discount|free shipping)\b/gi;
  assert.deepEqual(html.match(claims) ?? [], []);
});

test('text colors stay readable after a palette change', async () => {
  const css = await readFile(path.join(SRC, 'styles/tokens.css'), 'utf8');
  const color = (name) => css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1];
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  const contrast = (a, b) => ratio(color(a), color(b));
  const text = [
    ...['page', 'surface', 'tint', 'tint-warm'].flatMap((back) => [
      ['text', back],
      ['text-soft', back],
      ['action', back],
    ]),
    ['on-action', 'action'],
    ['on-action', 'action-hover'],
    ['on-action', 'action-press'],
    ['text-soft', 'off'],
    ['problem', 'page'],
    ['problem', 'surface'],
  ];
  for (const [front, back] of text)
    assert.ok(contrast(front, back) >= 4.5, `${front} on ${back} is ${contrast(front, back).toFixed(2)}, below 4.5`);
  for (const back of ['page', 'surface']) assert.ok(contrast('control', back) >= 3, `control outline on ${back}`);

  // Labels and buttons on a picture must be readable even over pure black.
  const opacity = Number(css.match(/--color-over-picture:\s*rgb\(255 255 255 \/ ([\d.]+)\)/)[1]);
  const overBlack = `#${Math.round(opacity * 255)
    .toString(16)
    .repeat(3)}`;
  assert.ok(ratio(color('text-soft'), overBlack) >= 4.5, 'picture labels over a black picture');
  assert.ok(ratio(color('action'), overBlack) >= 4.5, 'picture buttons over a black picture');
});

test('the preview server exposes only the finished site, read-only', async () => {
  const server = createPreviewServer(site.out);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const { request } = await import('node:http');
  // Sends the path exactly as written. fetch() would tidy up ".." first.
  const ask = (url, method = 'GET') =>
    new Promise((resolve, reject) => {
      request({ port, host: '127.0.0.1', path: url, method }, (response) => {
        response.resume().on('end', () => resolve(response));
      })
        .on('error', reject)
        .end();
    });
  try {
    const home = await ask('/?variant=blue');
    assert.equal(home.statusCode, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.equal(home.headers['cache-control'], 'no-store');
    assert.match(home.headers['x-robots-tag'], /noindex/);
    assert.match((await ask('/scripts/main.js')).headers['content-type'], /javascript/);
    for (const url of [
      '/../package.json',
      '/..%2fpackage.json',
      '/%2e%2e/package.json',
      '/scripts/..%5c..%5cpackage.json',
      '/.git/config',
      '/assets/',
      '/missing.js',
      '/%',
      '/%00',
    ]) {
      assert.equal((await ask(url)).statusCode, 404, url);
    }
    assert.equal((await ask('/', 'POST')).statusCode, 405);
    assert.equal((await ask('/', 'HEAD')).statusCode, 200);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
