import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CatalogError, createCatalog, findProductProblems } from '../src/scripts/catalog.js';
import { addressFor, resolveVariant } from '../src/scripts/links.js';
import { createMoneyFormatter } from '../src/scripts/money.js';
import * as fixtures from './fixtures/products.mjs';

test('looks up colors by id, never by position', () => {
  const catalog = createCatalog(fixtures.samePrice());
  assert.equal(catalog.getVariant('blue').name, 'Blue');
  for (const id of [1, '1', 'Blue', '', null, undefined, '__proto__', 'constructor'])
    assert.equal(catalog.getVariant(id), null);
});

test('starts on the default color, or the first one that can be bought', () => {
  assert.equal(createCatalog(fixtures.samePrice()).defaultVariant.id, 'lavender');

  const soldOutDefault = fixtures.oneUnavailable();
  soldOutDefault.defaultVariantId = 'blue';
  assert.equal(createCatalog(soldOutDefault).defaultVariant.id, 'lavender');

  assert.equal(createCatalog(fixtures.noneAvailable()).defaultVariant.id, 'lavender');
});

test('a color without pictures gets the neutral drawing, not another color', () => {
  const catalog = createCatalog(fixtures.missingMedia());
  assert.deepEqual(catalog.getVariant('green').media, [catalog.product.fallbackMedia]);
});

test('offers only colors that can be bought as alternatives', () => {
  const catalog = createCatalog(fixtures.oneUnavailable());
  assert.deepEqual(
    catalog.alternativesTo('blue').map((v) => v.id),
    ['lavender', 'black'],
  );
  assert.deepEqual(
    catalog.alternativesTo('lavender').map((v) => v.id),
    ['black'],
  );
  assert.deepEqual(createCatalog(fixtures.noneAvailable()).alternativesTo('blue'), []);
});

test('the catalog cannot be changed by the page', () => {
  const source = fixtures.samePrice();
  const catalog = createCatalog(source);
  assert.throws(() => (catalog.getVariant('blue').priceMinor = 1), TypeError);
  source.variants[1].priceMinor = 1;
  assert.equal(catalog.getVariant('blue').priceMinor, 4900);
});

test('explains mistakes in the product data', () => {
  const broken = (change) => {
    const data = fixtures.samePrice();
    change(data);
    return findProductProblems(data).join('\n');
  };
  assert.equal(findProductProblems(fixtures.samePrice()).length, 0);
  assert.match(
    broken((p) => (p.variants[0].priceMinor = 49.5)),
    /priceMinor must be whole cents/,
  );
  assert.match(
    broken((p) => (p.variants[0].priceMinor = '4900')),
    /priceMinor/,
  );
  assert.match(
    broken((p) => (p.variants[1].id = 'lavender')),
    /used twice/,
  );
  assert.match(
    broken((p) => (p.variants[1].id = 'Pale Blue')),
    /lowercase/,
  );
  assert.match(
    broken((p) => (p.variants[0].available = 'yes')),
    /true or false/,
  );
  assert.match(
    broken((p) => (p.defaultVariantId = 'gone')),
    /does not match/,
  );
  assert.match(
    broken((p) => (p.quantityRules.max = 0)),
    /quantityRules/,
  );
  assert.match(
    broken((p) => (p.variants[0].media[0].alt = ' ')),
    /alt needs/,
  );
  assert.match(
    broken((p) => (p.variants[0].media[0].src = 'https://example.com/a.jpg')),
    /inside src/,
  );
  assert.match(
    broken((p) => (p.variants[0].media[0].src = '../private/a.jpg')),
    /inside src/,
  );
  assert.match(
    broken((p) => (p.variants = [])),
    /at least one color/,
  );
  assert.throws(() => createCatalog({}), CatalogError);
});

test('links: honors a known color, even when it is unavailable', () => {
  const catalog = createCatalog(fixtures.oneUnavailable());
  const at = (query) => {
    const { variant, status } = resolveVariant(catalog, `https://example.test/shop/${query}`);
    return [variant.id, status];
  };
  assert.deepEqual(at(''), ['lavender', 'default']);
  assert.deepEqual(at('?variant=black'), ['black', 'found']);
  assert.deepEqual(at('?variant=blue'), ['blue', 'found']);
  assert.deepEqual(at('?variant=teal'), ['lavender', 'unknown']);
  assert.deepEqual(at('?variant='), ['lavender', 'unknown']);
});

test('links: changing the color keeps every other part of the address', () => {
  const start = 'https://example.test/shop/?ref=mail&variant=teal&size=a%26b#product';
  assert.equal(addressFor(start, null), 'https://example.test/shop/?ref=mail&size=a%26b#product');
  assert.equal(addressFor(start, 'blue'), 'https://example.test/shop/?ref=mail&variant=blue&size=a%26b#product');
});

test('money: formats whole minor units for the currency in use', () => {
  const dollars = createMoneyFormatter('en-US', 'USD');
  assert.equal(dollars(4900), '$49.00');
  assert.equal(dollars(123456789), '$1,234,567.89');
  assert.equal(dollars(5), '$0.05');
  assert.equal(createMoneyFormatter('en-US', 'JPY')(4900), '¥4,900');
});
