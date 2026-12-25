// The minus, number, plus control. The form and each cart line use the same one.

import { stepQuantity } from '../quantity.js';

// `current` returns the last valid quantity. `change` receives a new number.
// At a limit the buttons stay focusable, and pressing one explains the limit.
export function connectStepper(root, { rules, current, change, atLimit }) {
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-step]');
    if (!button) return;
    const direction = Number(button.dataset.step);
    const value = current();
    const next = stepQuantity(value, direction, rules);
    if (next === null) atLimit(direction > 0 ? 'above-max' : 'below-min');
    else change(next);
  });
}

export function markLimits(root, value, rules) {
  for (const button of root.querySelectorAll('[data-step]')) {
    const next = stepQuantity(value, Number(button.dataset.step), rules);
    button.setAttribute('aria-disabled', String(next === null));
  }
}
