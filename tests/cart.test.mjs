import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCatalog } from '../src/scripts/catalog.js';
import { createMoneyFormatter } from '../src/scripts/money.js';
import { fitQuantity, parseQuantity, startQuantity, stepQuantity } from '../src/scripts/quantity.js';
import { CART_KEY, createCartStorage } from '../src/scripts/storage.js';
import { createStore } from '../src/scripts/store.js';
import * as fixtures from './fixtures/products.mjs';
import { blockedStorage, fakeStorage, fullStorage } from './fixtures/storage.mjs';

const dollars = createMoneyFormatter('en-US', 'USD');

function open(product, { backend = fakeStorage(), before } = {}) {
  let next = 0;
  const catalog = createCatalog(product);
  const storage = createCartStorage(typeof backend === 'function' ? backend : () => backend);
  const store = createStore({ catalog, storage, before, createId: () => `line-${(next += 1)}` });
  return { store, backend, catalog };
}

const summary = (cart) => [
  cart.lines.map((line) => [line.variantId, line.quantity]),
  cart.itemCount,
  dollars(cart.subtotalMinor),
];
const saved = (lines, version = 1) => fakeStorage({ [CART_KEY]: JSON.stringify({ version, lines }) });
const line = (variantId, quantity, extra = {}) => ({
  lineId: `saved-${variantId}`,
  productId: 'test-ring',
  variantId,
  quantity,
  ...extra,
});
const failsWith = (code) => (error) => error.name === 'CartError' && error.code === code;

// Runs the same shopping trip and compares each total with the catalog prices.
async function shoppingTrip(product, expected) {
  const { store, backend } = open(product);
  await store.addItem({ variantId: 'lavender', quantity: 2 });
  let cart = await store.addItem({ variantId: 'blue', quantity: 1 });
  assert.deepEqual(summary(cart), [
    [
      ['lavender', 2],
      ['blue', 1],
    ],
    3,
    expected.full,
  ]);

  const [lavender, blue] = cart.lines;
  cart = await store.setQuantity({ lineId: lavender.lineId, quantity: 1 });
  assert.deepEqual(summary(cart), [
    [
      ['lavender', 1],
      ['blue', 1],
    ],
    2,
    expected.oneEach,
  ]);

  await store.removeItem({ lineId: blue.lineId });
  const reopened = open(product, { backend }).store;
  cart = await reopened.getCart();
  assert.deepEqual(summary(cart), [[['lavender', 1]], 1, expected.lavenderOnly]);

  cart = await reopened.removeItem({ lineId: cart.lines[0].lineId });
  assert.deepEqual(summary(cart), [[], 0, '$0.00']);
}

test('acceptance: two colors at the same price', () =>
  shoppingTrip(fixtures.samePrice(), { full: '$147.00', oneEach: '$98.00', lavenderOnly: '$49.00' }));

test('acceptance: two colors at different prices', () =>
  shoppingTrip(fixtures.unequalPrices(), { full: '$151.25', oneEach: '$102.25', lavenderOnly: '$49.00' }));

test('adding the same color again increases its line', async () => {
  const { store } = open(fixtures.samePrice());
  const first = await store.addItem({ variantId: 'lavender', quantity: 1 });
  const second = await store.addItem({ variantId: 'lavender', quantity: 2 });
  assert.equal(second.lines.length, 1);
  assert.equal(second.lines[0].quantity, 3);
  assert.equal(second.lines[0].lineId, first.lines[0].lineId);
  assert.notEqual(second.lines[0].lineId, second.lines[0].variantId);
});

test('refuses quantities outside the rules and leaves the cart alone', async () => {
  const { store } = open(fixtures.samePrice());
  await store.addItem({ variantId: 'lavender', quantity: 9 });
  const cases = [
    [0, 'below-min'],
    [-1, 'below-min'],
    [1.5, 'not-whole'],
    [11, 'above-max'],
    [NaN, 'not-whole'],
    ['2', 'not-whole'],
    [2, 'over-limit'],
  ];
  for (const [quantity, code] of cases) {
    await assert.rejects(store.addItem({ variantId: 'lavender', quantity }), failsWith(code), `${quantity}`);
  }
  await assert.rejects(
    store.addItem({ variantId: 'lavender', quantity: 2 }),
    (error) => error.details.room === 1 && error.details.inCart === 9,
  );
  const cart = await store.getCart();
  const { lineId } = cart.lines[0];
  await assert.rejects(store.setQuantity({ lineId, quantity: 0 }), failsWith('below-min'));
  await assert.rejects(store.setQuantity({ lineId: 'gone', quantity: 1 }), failsWith('unknown-line'));
  assert.deepEqual(summary(await store.getCart()), [[['lavender', 9]], 9, '$441.00']);
});

test('refuses unknown and unavailable colors', async () => {
  const { store } = open(fixtures.oneUnavailable());
  await assert.rejects(store.addItem({ variantId: 'blue', quantity: 1 }), failsWith('unavailable'));
  await assert.rejects(store.addItem({ variantId: 'teal', quantity: 1 }), failsWith('unknown-variant'));
  assert.equal((await store.getCart()).lines.length, 0);
});

test('respects a minimum and a step', async () => {
  const { store } = open(fixtures.soldInPairs());
  await assert.rejects(store.addItem({ variantId: 'lavender', quantity: 1 }), failsWith('below-min'));
  await assert.rejects(store.addItem({ variantId: 'lavender', quantity: 3 }), failsWith('wrong-step'));
  await store.addItem({ variantId: 'lavender', quantity: 2 });
  assert.equal((await store.addItem({ variantId: 'lavender', quantity: 4 })).itemCount, 6);
});

test('saves only ids and quantities, and prices come from today’s catalog', async () => {
  const { store, backend } = open(fixtures.samePrice());
  await store.addItem({ variantId: 'blue', quantity: 2 });
  const stored = JSON.parse(backend.getItem(CART_KEY));
  assert.deepEqual(Object.keys(stored.lines[0]).sort(), ['lineId', 'productId', 'quantity', 'variantId']);

  const later = open(fixtures.unequalPrices(), { backend });
  assert.equal(dollars((await later.store.getCart()).subtotalMinor), '$106.50');
});

test('a tampered price or name in saved data is ignored', async () => {
  const { store } = open(fixtures.samePrice(), { backend: saved([line('blue', 1, { priceMinor: 1, title: 'Free' })]) });
  const cart = await store.getCart();
  assert.equal(cart.subtotalMinor, 4900);
  assert.equal(cart.lines[0].title, 'Test Ring');
});

test('unreadable saved carts start empty and say so', async () => {
  for (const text of ['{not json', '"text"', '[]', '42', 'null', '{"version":2,"lines":[]}', '{"version":1}']) {
    const backend = fakeStorage({ [CART_KEY]: text });
    const { store } = open(fixtures.samePrice(), { backend });
    const cart = await store.getCart();
    assert.deepEqual([cart.lines.length, cart.notices], [0, ['cart-reset']], text);
    assert.deepEqual((await store.getCart()).notices, [], 'the notice appears once');
    assert.equal((await store.addItem({ variantId: 'blue', quantity: 1 })).itemCount, 1);
  }
});

test('drops saved lines that make no sense and keeps the good ones', async () => {
  const backend = saved([
    line('teal', 1),
    line('lavender', 1.5),
    line('lavender', -2),
    line('lavender', '3'),
    line('lavender', 1, { productId: 'other' }),
    null,
    line('__proto__', 1),
    line('blue', 2),
  ]);
  const { store } = open(fixtures.samePrice(), { backend });
  const cart = await store.getCart();
  assert.deepEqual(summary(cart), [[['blue', 2]], 2, '$98.00']);
  assert.deepEqual(cart.notices, ['items-removed']);
});

test('merges repeated lines and lowers quantities above the limit', async () => {
  const backend = saved([line('blue', 4), line('blue', 3), line('lavender', 5000, { lineId: 'saved-blue' })]);
  const cart = await open(fixtures.samePrice(), { backend }).store.getCart();
  assert.deepEqual(summary(cart), [
    [
      ['blue', 7],
      ['lavender', 10],
    ],
    17,
    '$833.00',
  ]);
  assert.deepEqual(cart.notices, ['quantity-adjusted']);
  assert.equal(new Set(cart.lines.map((item) => item.lineId)).size, 2);
});

test('an item that became unavailable stays visible but is not counted', async () => {
  const backend = saved([line('lavender', 1), line('blue', 2)]);
  const { store } = open(fixtures.oneUnavailable(), { backend });
  const cart = await store.getCart();
  assert.deepEqual([cart.lines.length, cart.itemCount, cart.subtotalMinor], [2, 1, 4900]);
  await assert.rejects(store.setQuantity({ lineId: 'saved-blue', quantity: 1 }), failsWith('unavailable'));
  assert.equal((await store.removeItem({ lineId: 'saved-blue' })).lines.length, 1);
});

test('keeps working in memory when storage is blocked or full', async () => {
  for (const backend of [blockedStorage, fullStorage()]) {
    const { store } = open(fixtures.samePrice(), { backend });
    await store.addItem({ variantId: 'lavender', quantity: 1 });
    const cart = await store.addItem({ variantId: 'blue', quantity: 1 });
    assert.equal(cart.itemCount, 2);
    assert.equal(cart.persistent, false);
  }
  assert.equal((await open(fixtures.samePrice()).store.getCart()).persistent, true);
});

test('picks up a change made in another tab', async () => {
  const backend = fakeStorage();
  const here = open(fixtures.samePrice(), { backend }).store;
  const there = open(fixtures.samePrice(), { backend }).store;
  await here.addItem({ variantId: 'lavender', quantity: 1 });
  await there.addItem({ variantId: 'blue', quantity: 1 });
  assert.equal((await here.getCart()).itemCount, 2);
});

test('slow operations run in order and none are lost', async () => {
  const delays = [30, 1, 10];
  const { store } = open(fixtures.samePrice(), {
    before: () => new Promise((resolve) => setTimeout(resolve, delays.shift() ?? 0)),
  });
  const results = await Promise.all([1, 2, 3].map((quantity) => store.addItem({ variantId: 'lavender', quantity })));
  assert.deepEqual(
    results.map((cart) => cart.itemCount),
    [1, 3, 6],
  );
});

test('a rejected operation changes nothing and does not block the next one', async () => {
  let fail = true;
  const before = async (name) => {
    if (name === 'addItem' && fail) throw new Error('offline');
  };
  const { store } = open(fixtures.samePrice(), { before });
  await assert.rejects(store.addItem({ variantId: 'lavender', quantity: 1 }), /offline/);
  assert.equal((await store.getCart()).itemCount, 0);
  fail = false;
  assert.equal((await store.addItem({ variantId: 'lavender', quantity: 1 })).itemCount, 1);
});

test('checkout is always switched off, and snapshots cannot be edited', async () => {
  const { store } = open(fixtures.samePrice());
  const cart = await store.addItem({ variantId: 'lavender', quantity: 1 });
  assert.equal(cart.checkoutAvailable, false);
  assert.throws(() => (cart.subtotalMinor = 0), TypeError);
  assert.throws(() => cart.lines.push({}), TypeError);
  assert.throws(() => (cart.lines[0].quantity = 5), TypeError);
});

test('quantity: reads typed text strictly', () => {
  const rules = { min: 1, max: 10, step: 1 };
  const code = (text) => {
    const result = parseQuantity(text, rules);
    return result.ok ? result.value : result.code;
  };
  const cases = [
    ['3', 3],
    [' 7 ', 7],
    ['007', 7],
    ['10', 10],
    ['', 'empty'],
    ['   ', 'empty'],
    [null, 'empty'],
    ['0', 'below-min'],
    ['-2', 'below-min'],
    ['11', 'above-max'],
    ['9'.repeat(40), 'above-max'],
    ['1.5', 'not-whole'],
    ['1,5', 'not-whole'],
    ['.5', 'not-whole'],
    ['abc', 'not-a-number'],
    ['1e3', 'not-a-number'],
    ['0x2', 'not-a-number'],
    ['two', 'not-a-number'],
  ];
  for (const [text, expected] of cases) assert.equal(code(text), expected, JSON.stringify(text));
});

test('quantity: start, step and fit follow the rules', () => {
  const singles = { min: 1, max: 3, step: 1 };
  const pairs = { min: 2, max: 7, step: 2 };
  assert.equal(startQuantity(singles), 1);
  assert.equal(startQuantity(pairs), 2);
  assert.equal(stepQuantity(3, 1, singles), null);
  assert.equal(stepQuantity(1, -1, singles), null);
  assert.equal(stepQuantity(4, 1, pairs), 6);
  assert.equal(stepQuantity(6, 1, pairs), null);
  assert.equal(fitQuantity(99, pairs), 6);
  assert.equal(fitQuantity(5, pairs), 4);
  assert.equal(fitQuantity(1, pairs), null);
});
