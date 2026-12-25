// The single doorway between the page and its data. The interface only ever
// calls these methods, so a live service can replace this file later without
// touching the screens. docs/HANDOFF.md describes the contract.
//
// Every method returns a promise. Cart methods resolve to a full cart snapshot
// and reject with a CartError. Changes run one at a time, in order.

import { addLine, createSnapshot, removeLine, restoreLines, setLineQuantity } from './cart.js';

export function createStore({ catalog, storage, createId = newId, before = async () => {} }) {
  let queue = Promise.resolve();

  const inOrder = (task) => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };

  // `before` runs ahead of each operation. Tests use it to add delays and failures.
  const operation = (name, change) =>
    inOrder(async () => {
      await before(name);
      const { lines, notices } = restoreLines(storage.read(), catalog, createId);
      const next = change ? change(lines) : lines;
      if (change || notices.length > 0) storage.write(next);
      return createSnapshot(next, catalog, { notices, persistent: storage.persistent });
    });

  return {
    getProduct: async () => {
      await before('getProduct');
      return catalog.product;
    },
    getCart: () => operation('getCart'),
    addItem: ({ variantId, quantity }) =>
      operation('addItem', (lines) => addLine(lines, { variantId, quantity, lineId: createId() }, catalog)),
    setQuantity: ({ lineId, quantity }) =>
      operation('setQuantity', (lines) => setLineQuantity(lines, lineId, quantity, catalog)),
    removeItem: ({ lineId }) => operation('removeItem', (lines) => removeLine(lines, lineId)),
    onExternalChange: (listener) => storage.onExternalChange(listener),
  };
}

function newId() {
  const random =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `line-${random}`;
}
