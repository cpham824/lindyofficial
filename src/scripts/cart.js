// Cart rules with no browser code in them. Each function takes the current
// lines and returns new ones. A saved line holds only ids and a quantity:
//
//   { lineId, productId, variantId, quantity }
//
// Names, pictures and prices always come from the catalog.

import { checkQuantity, fitQuantity } from './quantity.js';

export class CartError extends Error {
  constructor(code, details = {}) {
    super(`Cart error: ${code}`);
    this.name = 'CartError';
    this.code = code;
    this.details = details;
  }
}

export function addLine(lines, { variantId, quantity, lineId }, catalog) {
  const variant = catalog.getVariant(variantId);
  if (!variant) throw new CartError('unknown-variant', { variantId });
  if (!variant.available) throw new CartError('unavailable', { variantId });

  const rules = catalog.product.quantityRules;
  const problem = checkQuantity(quantity, rules);
  if (problem) throw new CartError(problem, { variantId });

  const existing = lines.find((line) => line.variantId === variantId);
  if (!existing) return [...lines, { lineId, productId: catalog.product.id, variantId, quantity }];

  const total = existing.quantity + quantity;
  if (total > rules.max) {
    throw new CartError('over-limit', { variantId, inCart: existing.quantity, room: rules.max - existing.quantity });
  }
  if (checkQuantity(total, rules)) throw new CartError('wrong-step', { variantId });
  return lines.map((line) => (line === existing ? { ...line, quantity: total } : line));
}

export function setLineQuantity(lines, lineId, quantity, catalog) {
  const target = lines.find((line) => line.lineId === lineId);
  if (!target) throw new CartError('unknown-line', { lineId });
  if (!catalog.getVariant(target.variantId)?.available)
    throw new CartError('unavailable', { variantId: target.variantId });
  const problem = checkQuantity(quantity, catalog.product.quantityRules);
  if (problem) throw new CartError(problem, { lineId });
  return lines.map((line) => (line === target ? { ...line, quantity } : line));
}

// Removing something that is already gone is not an error.
export function removeLine(lines, lineId) {
  return lines.filter((line) => line.lineId !== lineId);
}

// Checks saved data before trusting it. Anything unusable is dropped, and
// `notices` says what changed so the shopper can be told.
export function restoreLines(saved, catalog, createId) {
  if (saved === null || saved === undefined) return { lines: [], notices: [] };
  if (saved.version !== 1 || !Array.isArray(saved.lines)) return { lines: [], notices: ['cart-reset'] };

  const notices = new Set();
  const lines = [];
  const usedIds = new Set();
  for (const entry of saved.lines) {
    const variant = entry?.productId === catalog.product.id ? catalog.getVariant(entry.variantId) : null;
    const wanted = entry?.quantity;
    if (!variant || !Number.isSafeInteger(wanted) || wanted < 1) {
      notices.add('items-removed');
      continue;
    }
    const twin = lines.find((line) => line.variantId === variant.id);
    const quantity = fitQuantity(wanted + (twin?.quantity ?? 0), catalog.product.quantityRules);
    if (quantity === null) {
      notices.add('items-removed');
      continue;
    }
    if (quantity !== wanted + (twin?.quantity ?? 0)) notices.add('quantity-adjusted');
    if (twin) {
      twin.quantity = quantity;
      continue;
    }
    const keepId = typeof entry.lineId === 'string' && entry.lineId !== '' && !usedIds.has(entry.lineId);
    const lineId = keepId ? entry.lineId : createId();
    usedIds.add(lineId);
    lines.push({ lineId, productId: catalog.product.id, variantId: variant.id, quantity });
  }
  return { lines, notices: [...notices] };
}

// The one description of the cart that every part of the page reads.
// Unavailable items stay visible but are left out of the count and subtotal.
export function createSnapshot(lines, catalog, { notices = [], persistent = true } = {}) {
  const items = lines.map((line) => {
    const variant = catalog.getVariant(line.variantId);
    return Object.freeze({
      lineId: line.lineId,
      productId: line.productId,
      variantId: line.variantId,
      title: catalog.product.title,
      variantName: variant.name,
      media: variant.media[0],
      quantity: line.quantity,
      quantityRules: catalog.product.quantityRules,
      available: variant.available,
      unitPriceMinor: variant.priceMinor,
      linePriceMinor: variant.priceMinor * line.quantity,
    });
  });
  const counted = items.filter((item) => item.available);
  return Object.freeze({
    lines: Object.freeze(items),
    itemCount: counted.reduce((sum, item) => sum + item.quantity, 0),
    subtotalMinor: counted.reduce((sum, item) => sum + item.linePriceMinor, 0),
    currency: catalog.product.currency,
    checkoutAvailable: false,
    persistent,
    notices: Object.freeze([...notices]),
  });
}
