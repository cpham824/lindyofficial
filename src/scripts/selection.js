// The one place that knows which color and quantity are chosen. The gallery,
// the form, the address bar and the sticky button all listen to it.

import { parseQuantity, startQuantity } from './quantity.js';

export function createSelection(catalog, initialVariant) {
  const rules = catalog.product.quantityRules;
  const listeners = new Set();
  let variant = initialVariant;
  let quantityText = String(startQuantity(rules));

  const read = () => ({ variant, quantityText, quantity: parseQuantity(quantityText, rules) });
  const announce = (reason) => listeners.forEach((listener) => listener(read(), reason));

  return {
    read,
    subscribe(listener) {
      listeners.add(listener);
      listener(read(), 'start');
    },
    chooseVariant(id) {
      const next = catalog.getVariant(id);
      if (!next || next === variant) return;
      variant = next;
      announce('variant');
    },
    setQuantity(text) {
      quantityText = String(text);
      announce('quantity');
    },
    resetQuantity() {
      quantityText = String(startQuantity(rules));
      announce('quantity');
    },
  };
}
