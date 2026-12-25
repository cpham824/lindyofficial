// Rules for how many units can be chosen. Used by the product form and the cart.
//
// `rules` looks like { min: 1, max: 10, step: 1 }. In this preview the maximum
// is a demo limit. It says nothing about real stock.

export function startQuantity(rules) {
  return checkQuantity(1, rules) === null ? 1 : rules.min;
}

// Returns null when the number is allowed, or a short code for the problem.
export function checkQuantity(value, rules) {
  if (!Number.isSafeInteger(value)) return 'not-whole';
  if (value < rules.min) return 'below-min';
  if (value > rules.max) return 'above-max';
  if ((value - rules.min) % rules.step !== 0) return 'wrong-step';
  return null;
}

// Reads what someone typed. Never guesses: "1.5" is an error, not 1 or 2.
export function parseQuantity(input, rules) {
  const text = String(input ?? '').trim();
  if (text === '') return { ok: false, code: 'empty' };
  if (/^[+-]?\d*[.,]\d+$/.test(text)) return { ok: false, code: 'not-whole' };
  if (!/^[+-]?\d+$/.test(text)) return { ok: false, code: 'not-a-number' };
  const value = Number(text);
  if (value > rules.max) return { ok: false, code: 'above-max' };
  const code = checkQuantity(value, rules);
  return code ? { ok: false, code } : { ok: true, value };
}

// The next allowed quantity up or down, or null when there is none.
export function stepQuantity(value, direction, rules) {
  const next = value + direction * rules.step;
  return checkQuantity(next, rules) === null ? next : null;
}

// The closest allowed quantity at or below a number, or null when none fits.
export function fitQuantity(value, rules) {
  const capped = Math.min(value, rules.max);
  if (!Number.isSafeInteger(capped) || capped < rules.min) return null;
  return capped - ((capped - rules.min) % rules.step);
}
