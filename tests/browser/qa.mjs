// Real-browser checks. Optional: they need Playwright and a Chromium browser,
// which this project does not install. `npm run check` never depends on them.
//
//   npm run test:browser                 run every check
//   npm run test:browser -- screenshots  also refresh docs/screenshots/

import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

import { build } from '../../scripts/build.mjs';
import { loadData } from '../../scripts/lib/data.mjs';
import { ROOT } from '../../scripts/lib/paths.mjs';
import { createPreviewServer } from '../../scripts/lib/server.mjs';
import * as fixtures from '../fixtures/products.mjs';

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('Skipped: Playwright is not installed here. These checks are optional.');
  process.exit(0);
}

const CART_KEY = 'lindy:preview-cart:v1';
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1366, height: 768 } };

const folder = await mkdtemp(path.join(tmpdir(), 'lindy-qa-'));
const servers = [];
const { product: realProduct, content: realContent } = await loadData();
const quiet = structuredClone(realContent);
quiet.features.stickyAddToCart = false;
quiet.features.enlargedView = false;

async function host(name, options = {}) {
  const { out } = await build({ out: path.join(folder, name), ...options });
  const server = createPreviewServer(out);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return `http://localhost:${server.address().port}/`;
}

const sites = {
  real: await host('real'),
  same: await host('same', { product: fixtures.samePrice() }),
  unequal: await host('unequal', { product: fixtures.unequalPrices() }),
  one: await host('one', { product: fixtures.oneColor() }),
  unavailable: await host('unavailable', { product: fixtures.oneUnavailable() }),
  none: await host('none', { product: fixtures.noneAvailable() }),
  missing: await host('missing', { product: fixtures.missingMedia() }),
  pairs: await host('pairs', { product: fixtures.soldInPairs() }),
  long: await host('long', { product: fixtures.longNames() }),
  quiet: await host('quiet', { content: quiet }),
};

const browser = await chromium.launch();
const tasks = [];

// Opens a page and watches it. Any script error, console error, failed file or
// request to another address fails the check, unless the check allows it.
async function open(url, { init, slowStore, allow = [], ...context } = {}) {
  const session = await browser.newContext({ ...DESKTOP, ...context });
  session.setDefaultTimeout(8000);
  const page = await session.newPage();
  const trouble = [];
  const report = (text) => {
    if (!allow.some((pattern) => pattern.test(text))) trouble.push(text);
  };
  page.on('pageerror', (error) => report(`script error: ${error.message}`));
  page.on(
    'console',
    (message) => ['error', 'warning'].includes(message.type()) && report(`console: ${message.text()}`),
  );
  page.on('request', (request) => {
    if (!request.url().startsWith(new URL(url).origin) && !request.url().startsWith('data:'))
      report(`outside request: ${request.url()}`);
  });
  page.on('response', (response) => response.status() >= 400 && report(`${response.status()} for ${response.url()}`));
  if (slowStore) {
    // Swap in a store whose operations the check can delay or reject.
    await page.route('**/scripts/store.js', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        'before = async () => {}',
        'before = (name) => window.__before?.(name)',
      );
      await route.fulfill({ response, body });
    });
  }
  if (init) await page.addInitScript(init);
  await page.goto(url);
  if (context.javaScriptEnabled !== false) await page.waitForSelector('html[data-ready]');
  return { page, trouble, close: () => session.close() };
}

// Checks are independent of each other, so several run at once.
const section = (title) => tasks.push({ title });
const check = (name, url, options, run) => tasks.push({ name, url, options, run });

async function runTask({ name, url, options, run }) {
  let session;
  try {
    session = await open(url, options);
    await run(session.page, session);
    assert.deepEqual(session.trouble, [], 'the page reported problems');
    return `ok      ${name}`;
  } catch (error) {
    return `FAILED  ${name}\n        ${String(error.message).split('\n').slice(0, 12).join('\n        ')}`;
  } finally {
    await session?.close();
  }
}

const text = (page, selector) => page.locator(selector).innerText();
const add = (page) => page.locator('#buy [data-submit]').click();
const pick = (page, id) => page.locator(`#buy input[value="${id}"]`).check();
const settle = (page) => page.waitForTimeout(520);
const cartOpen = (page) => page.locator('dialog[data-cart][open]').waitFor();
const cartClosed = (page) => page.waitForFunction(() => !document.querySelector('dialog[open]'));
const focused = (page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return (
      element.getAttribute('aria-label') ??
      (element.value !== undefined && element.type === 'radio' ? `radio ${element.value}` : element.textContent.trim())
    );
  });
async function keepShopping(page) {
  await settle(page);
  await page.locator('[data-keep-shopping]').click();
  await cartClosed(page);
  await settle(page);
}
async function cart(page) {
  return page.evaluate(() => ({
    lines: [...document.querySelectorAll('.line')].map((line) => [
      line.querySelector('.line__color').textContent,
      Number(line.querySelector('input').value),
      line.querySelector('[data-line-price]').textContent,
    ]),
    count: document.querySelector('[data-cart-count]').textContent,
    subtotal: document.querySelector('[data-subtotal]').textContent,
  }));
}

// ---------------------------------------------------------------------------
section('Layout');

for (const [width, height, needsButton] of [
  [320, 640, false],
  [360, 740, true],
  [390, 844, true],
  [390, 664, true],
  [768, 1024, true],
  [1366, 768, true],
  [1920, 1080, true],
]) {
  check(
    `${width} x ${height}: no sideways scroll${needsButton ? ', whole button in view' : ''}`,
    sites.real,
    { ...(width < 800 ? PHONE : {}), viewport: { width, height } },
    async (page) => {
      for (const { id } of realProduct.variants) {
        await pick(page, id);
        const box = await page.locator('#buy [data-submit]').boundingBox();
        if (needsButton) assert.ok(box.y >= 0 && box.y + box.height <= height, `button ends at ${box.y + box.height}`);
        assert.ok(box.height >= 50, 'button height');
      }
      const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      assert.equal(extra, 0);
      const header = await page.locator('.site-header').boundingBox();
      if (width < 500) assert.ok(header.height >= 52 && header.height <= 64, `header is ${header.height}px`);
    },
  );
}

check('every control is at least 44 x 44 px, page and drawer', sites.real, PHONE, async (page) => {
  const small = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('button, a[href], input, summary')]
        .filter(
          (element) =>
            element.checkVisibility({ visibilityProperty: true }) &&
            !element.closest('[inert]') &&
            !element.matches('.skip-link'),
        )
        .map((element) => [element, element.getBoundingClientRect()])
        .filter(([, box]) => box.width > 0 && (box.width < 43.9 || box.height < 43.9))
        .map(
          ([element, box]) =>
            `${element.className || element.tagName} ${Math.round(box.width)}x${Math.round(box.height)}`,
        ),
    );
  assert.deepEqual(await small(), []);
  await add(page);
  await cartOpen(page);
  assert.deepEqual(await small(), []);
});

check('choosing a color does not move the page', sites.real, PHONE, async (page) => {
  const top = async () => (await page.locator('#buy [data-submit]').boundingBox()).y;
  const start = await top();
  for (const { id } of realProduct.variants) {
    await pick(page, id);
    assert.equal(await top(), start, id);
  }
});

check(
  'long names and prices still fit at 320 px, page and drawer',
  `${sites.long}?variant=blue`,
  { ...PHONE, viewport: { width: 320, height: 640 } },
  async (page) => {
    const extra = (selector) =>
      page.evaluate((s) => document.querySelector(s).scrollWidth - document.querySelector(s).clientWidth, selector);
    assert.equal(await extra('html'), 0);
    await pick(page, 'lavender');
    await add(page);
    await cartOpen(page);
    assert.equal(await extra('.cart'), 0);
    assert.equal(await extra('.cart__body'), 0);
  },
);

check(
  '200% zoom on a laptop, and 200% text size',
  sites.real,
  { viewport: { width: 683, height: 384 }, deviceScaleFactor: 2 },
  async (page) => {
    const extra = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(await extra(), 0);
    await add(page);
    await cartOpen(page);
    await settle(page);
    await page.locator('[data-keep-shopping]').scrollIntoViewIfNeeded();
    await page.locator('[data-keep-shopping]').click();
    await cartClosed(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    assert.equal(await extra(), 0);
    assert.doesNotMatch(
      await page.locator('meta[name=viewport]').getAttribute('content'),
      /maximum-scale|user-scalable/,
    );
  },
);

check(
  'reduced motion removes transitions and smooth scrolling',
  sites.real,
  { reducedMotion: 'reduce' },
  async (page) => {
    const moving = await page.evaluate(() => {
      const seconds = (value) => Math.max(...value.split(',').map(parseFloat));
      return [...document.querySelectorAll('*')].filter(
        (element) => seconds(getComputedStyle(element).transitionDuration) > 0,
      ).length;
    });
    assert.equal(moving, 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
    await add(page);
    await cartOpen(page);
  },
);

// ---------------------------------------------------------------------------
section('Choosing and adding');

for (const [site, totals] of [
  ['same', ['$147.00', '$98.00', '$49.00']],
  ['unequal', ['$151.25', '$102.25', '$49.00']],
]) {
  check(`acceptance trip, ${site} prices: ${totals.join(', ')}, empty`, sites[site], {}, async (page) => {
    await page.locator('#quantity').fill('2');
    await add(page);
    await cartOpen(page);
    await keepShopping(page);
    await pick(page, 'blue');
    await add(page);
    await cartOpen(page);
    let now = await cart(page);
    assert.deepEqual(
      [now.lines.map((l) => l.slice(0, 2)), now.count, now.subtotal],
      [
        [
          ['Lavender', 2],
          ['Blue', 1],
        ],
        '3',
        totals[0],
      ],
    );

    await settle(page);
    await page.getByRole('button', { name: 'Decrease quantity, Lavender' }).click();
    await page.waitForFunction((total) => document.querySelector('[data-subtotal]').textContent === total, totals[1]);
    await page.getByRole('button', { name: 'Remove Blue' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.line').length === 1);

    await page.reload();
    await page.waitForSelector('html[data-ready]');
    assert.equal(await text(page, '[data-cart-count]'), '1');
    await page.locator('[data-open-cart]').click();
    now = await cart(page);
    assert.deepEqual([now.lines, now.count, now.subtotal], [[['Lavender', 1, '$49.00']], '1', totals[2]]);

    await settle(page);
    await page.getByRole('button', { name: 'Remove Lavender' }).click();
    await page.getByText('Your cart is empty.').waitFor();
    assert.equal(await text(page, '[data-cart-count]'), '0');
    assert.equal(await focused(page), 'Keep shopping');
    await page.locator('[data-keep-shopping]').click();
    await cartClosed(page);
  });
}

check('picture, alt text, name, price, address and sticky bar change together', sites.unequal, PHONE, async (page) => {
  const state = () =>
    page.evaluate(() => ({
      image: document.querySelector('.gallery__image').getAttribute('src'),
      alt: document.querySelector('.gallery__image').alt,
      name: document.querySelector('[data-color-name]').textContent,
      price: document.querySelector('[data-price]').textContent,
      sticky: [
        document.querySelector('[data-sticky-summary]').textContent,
        document.querySelector('[data-sticky-price]').textContent,
      ],
      id: new URL(location.href).searchParams.get('variant'),
    }));
  await add(page);
  await cartOpen(page);
  await keepShopping(page);
  await pick(page, 'blue');
  await page.locator('#buy [data-step="1"]').click();
  assert.deepEqual(await state(), {
    image: 'assets/illustrations/pale-blue-three-quarter.svg',
    alt: 'Blue ring',
    name: 'Blue',
    price: '$53.25',
    sticky: ['Blue', '2 × $53.25'],
    id: 'blue',
  });
  assert.deepEqual((await cart(page)).lines, [['Lavender', 1, '$49.00']], 'the cart line did not change');
});

check('rejects empty, fractional, negative, text and excessive quantities', sites.real, {}, async (page) => {
  for (const [value, message] of [
    ['', 'Enter a quantity from 1 to 10.'],
    ['1.5', 'Enter a whole number, such as 1 or 2.'],
    ['-3', 'The smallest quantity is 1.'],
    ['0', 'The smallest quantity is 1.'],
    ['two', 'Use numbers only, from 1 to 10.'],
    ['11', 'This preview allows up to 10 of each color.'],
  ]) {
    await page.locator('#quantity').fill(value);
    await add(page);
    assert.equal(await text(page, '#buy-message'), message);
    assert.equal(await page.locator('#quantity').inputValue(), value, 'the entry is kept');
    assert.equal(await page.locator('#quantity').getAttribute('aria-invalid'), 'true');
    assert.equal(await page.locator('#quantity').getAttribute('aria-describedby'), 'buy-message');
    assert.equal(await page.locator('dialog[open]').count(), 0);
  }
  await page.locator('#quantity').fill('3');
  assert.equal(await page.locator('#buy-message').textContent(), '');
  await add(page);
  await cartOpen(page);
  assert.equal((await cart(page)).count, '3');
});

check('explains the limit when the cart already holds some', sites.real, {}, async (page) => {
  await page.locator('#quantity').fill('9');
  await add(page);
  await cartOpen(page);
  await keepShopping(page);
  await page.locator('#quantity').fill('2');
  await add(page);
  assert.equal(
    await text(page, '#buy-message'),
    'Your cart already has 9 in Lavender. This preview allows 10 of each color, so you can add 1 more.',
  );
  assert.equal(await page.locator('#quantity').inputValue(), '2');
  assert.equal((await cart(page)).count, '9');
});

check('a rapid double tap adds once, a later tap adds again', sites.real, PHONE, async (page) => {
  const box = await page.locator('#buy [data-submit]').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await cartOpen(page);
  await settle(page);
  assert.equal((await cart(page)).count, '1');
  assert.equal(await page.locator('dialog[data-cart][open]').count(), 1, 'the second tap must not close the cart');
  await keepShopping(page);
  await add(page);
  await cartOpen(page);
  assert.deepEqual((await cart(page)).lines, [['Lavender', 2, '$98.00']]);
});

check('a double click beside the drawer does not close it by accident', sites.real, {}, async (page) => {
  await page.locator('#buy [data-submit]').dblclick({ position: { x: 20, y: 20 } });
  await cartOpen(page);
  await settle(page);
  assert.equal(await page.locator('dialog[data-cart][open]').count(), 1);
  assert.equal((await cart(page)).count, '1');
});

check('a slow cart shows progress and ignores repeat presses', sites.real, { slowStore: true }, async (page) => {
  await page.evaluate(() => (window.__before = () => new Promise((resolve) => setTimeout(resolve, 900))));
  await add(page);
  await page.waitForFunction(() => document.querySelector('#buy [data-submit]').textContent === 'Adding…');
  assert.equal(await page.locator('#buy').getAttribute('aria-busy'), 'true');
  // Marked as disabled for assistive technology, but a finger can still land on it.
  await page.locator('#buy [data-submit]').click({ force: true });
  await page.locator('#buy [data-submit]').click({ force: true });
  await cartOpen(page);
  await page.waitForTimeout(1200);
  assert.equal((await cart(page)).count, '1');
  assert.equal(await page.locator('#buy [data-submit]').textContent(), 'Add to cart');
});

check('a failed cart keeps the selection and recovers', sites.real, { slowStore: true }, async (page) => {
  await pick(page, 'peach');
  await page.locator('#quantity').fill('4');
  await page.evaluate(() => (window.__before = () => Promise.reject(new Error('offline'))));
  await add(page);
  await page.getByText('That didn’t go through.').waitFor();
  assert.equal(await page.locator('#quantity').inputValue(), '4');
  assert.equal(await text(page, '[data-color-name]'), 'Peach');
  await page.evaluate(() => (window.__before = undefined));
  await add(page);
  await cartOpen(page);
  assert.deepEqual((await cart(page)).lines, [['Peach', 4, '$196.00']]);

  await settle(page);
  await page.evaluate(() => (window.__before = () => Promise.reject(new Error('offline'))));
  await page.getByRole('button', { name: 'Increase quantity, Peach' }).click();
  await page.locator('.line .message').getByText('That didn’t go through.').waitFor();
  assert.deepEqual((await cart(page)).lines, [['Peach', 4, '$196.00']]);
});

check('products sold in steps start and move by the rule', sites.pairs, {}, async (page) => {
  assert.equal(await page.locator('#quantity').inputValue(), '2');
  await page.locator('#buy [data-step="1"]').click();
  assert.equal(await page.locator('#quantity').inputValue(), '4');
  await page.locator('#quantity').fill('5');
  await add(page);
  assert.equal(await text(page, '#buy-message'), 'Choose a quantity in steps of 2, starting at 2.');
});

// ---------------------------------------------------------------------------
section('Links and availability');

check('a valid color link opens on that color', `${sites.real}?ref=mail&variant=black#product`, {}, async (page) => {
  assert.equal(await text(page, '[data-color-name]'), 'Black');
  assert.equal(
    await page.locator('.gallery__image').first().getAttribute('src'),
    'assets/illustrations/black-three-quarter.svg',
  );
  assert.match(page.url(), /\?ref=mail&variant=black#product$/);
});

check(
  'an unknown color link falls back and keeps the rest of the address',
  `${sites.real}?ref=mail&variant=teal#product`,
  {},
  async (page) => {
    assert.equal(await text(page, '[data-color-name]'), 'Lavender');
    assert.match(page.url(), /\?ref=mail#product$/);
    assert.match(await text(page, '#buy-message'), /Showing Lavender instead/);
  },
);

check('Back and Forward restore the color for each step', sites.real, {}, async (page) => {
  await pick(page, 'pale-blue');
  await page.locator('[data-choose]').click();
  await page.waitForFunction(() => document.activeElement.value === 'pale-blue');
  await pick(page, 'peach');
  await page.goBack();
  assert.equal(await text(page, '[data-color-name]'), 'Pale Blue');
  await page.goForward();
  assert.equal(await text(page, '[data-color-name]'), 'Peach');
});

check('an unavailable color can be viewed but not added', `${sites.unavailable}?variant=blue`, PHONE, async (page) => {
  assert.equal(await text(page, '[data-color-name]'), 'Blue');
  const button = page.locator('#buy [data-submit]');
  assert.ok(await button.isDisabled());
  assert.equal(await button.textContent(), 'Unavailable');
  assert.ok(await page.locator('[data-sticky] button').isDisabled());
  assert.ok(await page.locator('#quantity').isDisabled());
  assert.equal(await page.getByRole('radio', { name: 'Blue, unavailable' }).count(), 1);
  assert.match(await text(page, '.unavailable'), /Blue is unavailable\. You can choose:\s*Lavender\s*Black/);
  await page.locator('.unavailable').getByRole('button', { name: 'Black' }).click();
  assert.equal(await text(page, '[data-color-name]'), 'Black');
  assert.ok(await button.isEnabled());
  assert.equal(await page.evaluate(() => document.activeElement.value), 'black');
});

check('nothing available: clear disabled state', sites.none, {}, async (page) => {
  assert.ok(await page.locator('#buy [data-submit]').isDisabled());
  assert.match(await text(page, '.unavailable'), /unavailable right now/);
  await page.locator('[data-open-cart]').click();
  await page.getByText('Your cart is empty.').waitFor();
});

check('one color: no selector, and the closing link returns to the button', sites.one, {}, async (page) => {
  assert.equal(await page.getByRole('radio').count(), 0);
  await page.getByRole('link', { name: 'Back to the product' }).click();
  await page.waitForFunction(() => document.activeElement.textContent === 'Add to cart');
});

// ---------------------------------------------------------------------------
section('Pictures');

check('phone: arrows, position and swipe', sites.real, PHONE, async (page) => {
  assert.equal(await text(page, '[data-position]'), '1 of 4');
  await page.getByRole('button', { name: 'Next picture' }).click();
  await page.getByText('2 of 4').first().waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() =>
    document
      .querySelector('[data-track]')
      .scrollBy({ left: document.querySelector('[data-track]').clientWidth, behavior: 'smooth' }),
  );
  await page.getByText('3 of 4').first().waitFor();
  await pick(page, 'black');
  assert.equal(await text(page, '[data-position]'), '1 of 4');
  assert.equal(await page.evaluate(() => document.querySelector('[data-track]').scrollLeft), 0);
  assert.ok(!(await page.locator('.gallery__thumbs').isVisible()));
});

check('desktop: thumbnails, arrow keys and enlarged view', sites.real, {}, async (page) => {
  await page.getByRole('button', { name: /Show picture 3 of 4/ }).click();
  await page.waitForFunction(() => document.querySelector('[data-thumb="2"]').getAttribute('aria-current') === 'true');
  await page.locator('[data-track]').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[data-thumb="3"]').getAttribute('aria-current') === 'true');
  await page.getByRole('button', { name: 'Enlarge picture' }).click();
  assert.equal(await text(page, '[data-viewer-title]'), 'Lavender, side controls');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await text(page, '[data-viewer-title]'), 'Lavender, raised nodes');
  await page.keyboard.press('Escape');
  await cartClosed(page);
  assert.equal(await focused(page), 'Enlarge picture');
  assert.equal(await page.locator('[data-thumb="2"]').getAttribute('aria-current'), 'true');
});

check(
  'a color without pictures shows the labeled outline drawing',
  `${sites.missing}?variant=green`,
  {},
  async (page) => {
    assert.match(await page.locator('.gallery__image').getAttribute('src'), /no-picture-yet/);
    assert.equal(await text(page, '[data-note]'), 'Outline drawing. No picture in Green yet.');
    assert.ok(!(await page.locator('.gallery__thumbs').isVisible()));
    await add(page);
    await cartOpen(page);
    assert.match(await page.locator('.line img').getAttribute('src'), /no-picture-yet/);
  },
);

{
  const allow = [/404/, /500/, /Failed to load/];
  check('a picture that fails to load is replaced', sites.real, { allow }, async (page) => {
    await page.route('**/peach-*.svg', (route) => route.fulfill({ status: 404, body: '' }));
    await pick(page, 'peach');
    await page.waitForFunction(() => /no-picture-yet/.test(document.querySelector('.gallery__image').src));
    assert.equal(await text(page, '[data-note]'), 'Outline drawing. No picture in Peach yet.');
  });
}

// ---------------------------------------------------------------------------
section('Cart, focus and keyboard');

check('keyboard only: choose, add, review, close, with focus returned', sites.real, {}, async (page) => {
  const tabTo = async (name) => {
    for (let i = 0; i < 40; i += 1) {
      if ((await focused(page)) === name) return;
      await page.keyboard.press('Tab');
    }
    assert.fail(`could not reach "${name}" with Tab`);
  };
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'Skip to the product');
  await tabTo('Lavender');
  await page.keyboard.press('ArrowRight');
  assert.equal(await text(page, '[data-color-name]'), 'Pale Blue');
  const ring = await page.evaluate(
    () => getComputedStyle(document.querySelector('.swatch__input:focus-visible + .swatch__face')).outlineStyle,
  );
  assert.equal(ring, 'solid');
  await tabTo('Increase quantity');
  await page.keyboard.press('Enter');
  await tabTo('Add to cart');
  await page.keyboard.press('Enter');
  await cartOpen(page);
  assert.equal(await focused(page), 'Cart');
  // Focus must stay inside the drawer for a full lap (the browser itself may take a turn).
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    assert.ok(
      await page.evaluate(
        () => document.activeElement === document.body || document.activeElement.closest('dialog[data-cart]') !== null,
      ),
    );
  }
  assert.equal((await cart(page)).lines[0][1], 2);
  await page.keyboard.press('Escape');
  await cartClosed(page);
  assert.equal(await focused(page), 'Add to cart');
});

check(
  'drawer: background inactive, scroll kept, closes four ways',
  sites.real,
  { viewport: { width: 1366, height: 500 } },
  async (page) => {
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
    const openCart = async () => {
      await page.evaluate(() => document.querySelector('[data-open-cart]').click());
      await cartOpen(page);
      await settle(page);
    };
    for (const close of [
      () => page.keyboard.press('Escape'),
      () => page.getByRole('button', { name: 'Close cart' }).click(),
      () => page.getByRole('button', { name: 'Keep shopping' }).click(),
      () => page.mouse.click(100, 200),
    ]) {
      await openCart();
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflow), 'hidden');
      assert.equal(await page.evaluate(() => document.querySelector('dialog[data-cart]').matches(':modal')), true);
      await close();
      await cartClosed(page);
      assert.equal(await page.evaluate(() => window.scrollY), 300);
    }
  },
);

check('cart quantity: typed errors keep the last amount, and changes are announced', sites.real, {}, async (page) => {
  await add(page);
  await cartOpen(page);
  await page.waitForFunction(
    () => document.querySelector('[data-cart-live]').textContent === '1 in Lavender added. Your cart has 1 item.',
  );
  const input = page.getByRole('textbox', { name: 'Quantity, Lavender' });
  await input.fill('2.5');
  await input.press('Enter');
  assert.equal(await input.inputValue(), '1');
  assert.equal(await text(page, '.line .message'), 'Enter a whole number, such as 1 or 2. The quantity is still 1.');
  await input.fill('10');
  await input.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-subtotal]').textContent === '$490.00');
  await settle(page);
  assert.equal(await page.locator('.line .message').textContent(), '');
  await page.getByRole('button', { name: 'Increase quantity, Lavender' }).click({ force: true });
  assert.match(await text(page, '.line .message'), /up to 10/);
  await page.waitForFunction(() =>
    /quantity is now 10. Subtotal \$490.00/.test(document.querySelector('[data-cart-live]').textContent),
  );
});

check('removing a line moves focus to the next one', sites.real, {}, async (page) => {
  for (const id of ['lavender', 'pale-blue', 'black']) {
    await pick(page, id);
    await add(page);
    await cartOpen(page);
    await keepShopping(page);
  }
  await page.locator('[data-open-cart]').click();
  await settle(page);
  await page.getByRole('button', { name: 'Remove Pale Blue' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.line').length === 2);
  assert.equal(await focused(page), 'Remove Black');
});

// ---------------------------------------------------------------------------
section('Saved carts');

const seeded = (value) =>
  `if (!sessionStorage.seeded) { localStorage.setItem('${CART_KEY}', ${JSON.stringify(value)}); sessionStorage.seeded = 1; }`;
const savedLine = (variantId, quantity) => ({
  lineId: `old-${variantId}`,
  productId: realProduct.id,
  variantId,
  quantity,
});

check('a malformed saved cart starts fresh and says so once', sites.real, { init: seeded('{broken') }, async (page) => {
  await page.locator('[data-open-cart]').click();
  assert.match(await text(page, '[data-cart-notes]'), /couldn’t be read/);
  await page.keyboard.press('Escape');
  await cartClosed(page);
  await page.locator('[data-open-cart]').click();
  assert.ok(!(await page.locator('[data-cart-notes]').isVisible()));
});

check(
  'stale and unavailable saved items are handled',
  sites.unavailable,
  {
    init: seeded(
      JSON.stringify({
        version: 1,
        lines: [
          ['teal', 1],
          ['blue', 2],
          ['lavender', 1],
        ].map(([id, n]) => ({ ...savedLine(id, n), productId: 'test-ring' })),
      }),
    ),
  },
  async (page) => {
    await page.locator('[data-open-cart]').click();
    assert.match(await text(page, '[data-cart-notes]'), /no longer part of this preview/);
    const now = await cart(page);
    assert.deepEqual(
      [now.lines, now.count, now.subtotal],
      [
        [
          ['Blue', 2, 'Unavailable'],
          ['Lavender', 1, '$49.00'],
        ],
        '1',
        '$49.00',
      ],
    );
    assert.ok(await page.getByRole('textbox', { name: 'Quantity, Blue' }).isDisabled());
    await settle(page);
    await page.getByRole('button', { name: 'Remove Blue' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.line').length === 1);
  },
);

check(
  'blocked storage: the cart works and says it is not saved',
  sites.real,
  {
    init: `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } });`,
  },
  async (page) => {
    await add(page);
    await cartOpen(page);
    assert.equal((await cart(page)).count, '1');
    assert.match(await text(page, '[data-cart-notes]'), /isn’t saving your cart/);
  },
);

check('a change in another tab appears here', sites.real, {}, async (page) => {
  const other = await page.context().newPage();
  await other.goto(sites.real);
  await other.waitForSelector('html[data-ready]');
  await add(other);
  await page.waitForFunction(() => document.querySelector('[data-cart-count]').textContent === '1');
});

check('only ids and quantities are saved', sites.real, {}, async (page) => {
  await add(page);
  await cartOpen(page);
  const saved = await page.evaluate(() => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
    cookies: document.cookie,
  }));
  assert.deepEqual(Object.keys(saved.local), [CART_KEY]);
  const [line] = JSON.parse(saved.local[CART_KEY]).lines;
  assert.deepEqual(Object.keys(line).sort(), ['lineId', 'productId', 'quantity', 'variantId']);
  assert.deepEqual([saved.session, saved.cookies], [{}, '']);
});

// ---------------------------------------------------------------------------
section('Sticky bar');

const stickyShown = (page) => page.evaluate(() => document.querySelector('[data-sticky]').hasAttribute('data-visible'));

check('appears only after the main button passes, adds the same item, steps aside', sites.real, PHONE, async (page) => {
  assert.equal(await stickyShown(page), false);
  await pick(page, 'peach');
  await page.locator('#quantity').fill('2');
  await page.locator('#quantity').blur();
  await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
  await page.waitForFunction(() => document.querySelector('[data-sticky]').hasAttribute('data-visible'));
  await page.locator('[data-sticky] button').click();
  await cartOpen(page);
  assert.equal(await stickyShown(page), false, 'hidden behind the drawer');
  assert.deepEqual((await cart(page)).lines, [['Peach', 2, '$98.00']]);
  await settle(page);
  await page.keyboard.press('Escape');
  await cartClosed(page);
  assert.equal(await stickyShown(page), true);
  assert.equal(
    await page.evaluate(() => document.activeElement.closest('[data-sticky]') !== null),
    true,
    'focus returns to the sticky button',
  );

  // It also steps aside while someone types a quantity or looks at a large picture.
  await page.evaluate(() => document.querySelector('#quantity').focus({ preventScroll: true }));
  assert.equal(await stickyShown(page), false, 'hidden while typing');
  await page.evaluate(() => document.activeElement.blur());
  assert.equal(await stickyShown(page), true);
  await page.evaluate(() => document.querySelector('[data-enlarge]').click());
  assert.equal(await stickyShown(page), false, 'hidden behind the enlarged picture');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-viewer]').open);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForFunction(() => !document.querySelector('[data-sticky]').hasAttribute('data-visible'));
});

check('never covers the end of the page', sites.real, PHONE, async (page) => {
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await page.waitForFunction(() => document.querySelector('[data-sticky]').hasAttribute('data-visible'));
  await page.waitForTimeout(400);
  const [footer, bar] = [
    await page.locator('.site-footer p').last().boundingBox(),
    await page.locator('[data-sticky]').boundingBox(),
  ];
  assert.ok(footer.y + footer.height <= bar.y, `text ends at ${footer.y + footer.height}, bar starts at ${bar.y}`);
});

check('both optional features can be switched off', sites.quiet, PHONE, async (page) => {
  await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
  await page.waitForTimeout(300);
  assert.ok(!(await page.locator('[data-sticky]').isVisible()));
  assert.ok(!(await page.getByRole('button', { name: 'Enlarge picture' }).isVisible()));
});

for (const viewport of [DESKTOP.viewport, { width: 740, height: 360 }]) {
  check(`absent at ${viewport.width} x ${viewport.height}`, sites.real, { viewport }, async (page) => {
    await page.evaluate(() => window.scrollTo({ top: 1400, behavior: 'instant' }));
    await page.waitForTimeout(300);
    assert.ok(!(await page.locator('[data-sticky]').isVisible()));
  });
}

// ---------------------------------------------------------------------------
section('Scope and resilience');

check(
  'without JavaScript the page still informs and offers no dead controls',
  sites.real,
  { javaScriptEnabled: false },
  async (page) => {
    const body = await page.locator('body').innerText();
    for (const part of [
      realProduct.title,
      realProduct.description,
      '$49.00',
      'Preview price',
      'This page needs JavaScript',
      'Pale Blue',
    ])
      assert.ok(body.includes(part), part);
    for (const button of await page.locator('button').all()) assert.equal(await button.isVisible(), false);
    assert.ok(await page.locator('.gallery__image').first().isVisible());
    await page.locator('summary').first().click();
    assert.ok(await page.locator('.question p').first().isVisible());
  },
);

check('works under a subfolder address', sites.real, {}, async (page) => {
  const { out } = await build({ out: path.join(folder, 'nested', 'some', 'folder') });
  const server = createPreviewServer(path.join(out, '..', '..'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const second = await open(`http://localhost:${server.address().port}/some/folder/?variant=black`);
  assert.equal(await text(second.page, '[data-color-name]'), 'Black');
  assert.deepEqual(second.trouble, []);
  await second.close();
});

check('no path to payment, orders or personal details', sites.real, {}, async (page) => {
  await add(page);
  await cartOpen(page);
  assert.match(await text(page, 'dialog[data-cart]'), /Checkout is unavailable in this preview\./);
  const found = await page.evaluate(() => ({
    actions: [...document.forms].map((form) => form.getAttribute('action')),
    links: [...document.links].map((link) => link.getAttribute('href')).filter((href) => !href.startsWith('#')),
    fields: [...document.querySelectorAll('input, select, textarea')]
      .map((field) => field.name || field.className)
      .filter((name) => !['variant', 'stepper__input'].includes(name)),
    buttons: [...document.querySelectorAll('button')]
      .map((button) => button.textContent)
      .filter((label) => /check ?out|pay|buy|order/i.test(label)),
  }));
  assert.deepEqual(found, { actions: [null], links: [], fields: [], buttons: [] });
});

check('no layout shift while loading', sites.real, PHONE, async (page) => {
  const shift = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => list.getEntries().forEach((entry) => (total += entry.value))).observe({
          type: 'layout-shift',
          buffered: true,
        });
        setTimeout(() => resolve(total), 600);
      }),
  );
  assert.ok(shift < 0.02, `layout shift ${shift}`);
});

// ---------------------------------------------------------------------------

const reports = new Map();
const waiting = tasks.filter((task) => task.run);
await Promise.all(
  Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
    for (let task = waiting.shift(); task; task = waiting.shift()) reports.set(task, await runTask(task));
  }),
);
for (const task of tasks) console.log(task.title ? `\n${task.title}` : reports.get(task));

if (process.argv.includes('screenshots')) {
  const shots = path.join(ROOT, 'docs', 'screenshots');
  const shoot = async (name, options, prepare = async () => {}, settings = {}) => {
    const { page, close } = await open(sites.real, { deviceScaleFactor: 2, ...options });
    await prepare(page);
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, `${name}.jpg`), type: 'jpeg', quality: 82, ...settings });
    await close();
  };
  const fill = async (page) => {
    await page.locator('#quantity').fill('2');
    await add(page);
    await cartOpen(page);
    await keepShopping(page);
    await pick(page, 'pale-blue');
    await add(page);
    await cartOpen(page);
  };
  await shoot('phone-first-screen', PHONE);
  await shoot('phone-full-page', PHONE, undefined, { fullPage: true });
  await shoot('phone-cart', PHONE, fill);
  await shoot('desktop-first-screen', DESKTOP);
  await shoot('desktop-full-page', { ...DESKTOP, deviceScaleFactor: 1 }, undefined, { fullPage: true });
  await shoot('desktop-cart', DESKTOP, fill);
  section('Screenshots saved in docs/screenshots/');
}

await browser.close();
for (const server of servers) {
  server.closeAllConnections();
  server.close();
}
await rm(folder, { recursive: true, force: true });

const failed = [...reports.values()].filter((report) => report.startsWith('FAILED'));
console.log(`\n${reports.size - failed.length} of ${reports.size} browser checks passed.`);
process.exitCode = failed.length > 0 ? 1 : 0;
