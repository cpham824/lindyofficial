// Color, quantity, price and Add to cart. The main button and the sticky button
// both submit the same form, so there is only one way an item gets added.

import { errorMessage } from '../messages.js';
import { startQuantity } from '../quantity.js';
import { connectStepper, markLimits } from './stepper.js';

const COOLDOWN_MS = 450;

export function createPurchaseForm({ form, catalog, selection, store, money, onAdded }) {
  const rules = catalog.product.quantityRules;
  const find = (name) => form.querySelector(`[data-${name}]`);
  const input = form.querySelector('.stepper__input');
  const stepper = form.querySelector('[data-stepper]');
  const message = find('buy-message');
  const unavailable = find('availability-note');
  const buttons = [...document.querySelectorAll('[data-submit]')];
  let lastValid = startQuantity(rules);
  let busy = false;

  function showError(text) {
    delete message.dataset.tone;
    message.textContent = text;
    input.setAttribute('aria-invalid', String(text !== ''));
    if (text) input.setAttribute('aria-describedby', message.id);
    else input.removeAttribute('aria-describedby');
  }

  function setBusy(value) {
    busy = value;
    form.setAttribute('aria-busy', String(value));
    for (const button of buttons) button.setAttribute('aria-disabled', String(value));
    if (!value) labelButtons();
  }

  function labelButtons() {
    const { variant } = selection.read();
    for (const button of buttons) button.textContent = variant.available ? 'Add to cart' : 'Unavailable';
  }

  function describeUnavailable(variant) {
    unavailable.hidden = variant.available;
    unavailable.replaceChildren();
    if (variant.available) return;
    const others = catalog.alternativesTo(variant.id);
    const text = document.createElement('p');
    text.textContent =
      others.length > 0
        ? `${variant.name} is unavailable. You can choose:`
        : `${variant.name} is unavailable right now.`;
    unavailable.append(text);
    for (const other of others) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text-button';
      button.textContent = other.name;
      button.addEventListener('click', () => {
        selection.chooseVariant(other.id);
        form.querySelector('input[name="variant"]:checked')?.focus();
      });
      unavailable.append(button);
    }
  }

  selection.subscribe(({ variant, quantityText, quantity }, reason) => {
    find('price').textContent = money(variant.priceMinor);
    find('color-name').textContent = variant.name;
    for (const radio of form.querySelectorAll('input[name="variant"]')) radio.checked = radio.value === variant.id;
    describeUnavailable(variant);
    stepper.toggleAttribute('data-off', !variant.available);
    for (const control of stepper.querySelectorAll('button, input')) control.disabled = !variant.available;
    for (const button of buttons) button.disabled = !variant.available;
    if (!busy) labelButtons();
    if (input.value !== quantityText) input.value = quantityText;
    if (quantity.ok) lastValid = quantity.value;
    markLimits(stepper, lastValid, rules);
    if (quantity.ok || reason === 'variant') showError('');
  });

  form.addEventListener('change', (event) => {
    if (event.target.name === 'variant') selection.chooseVariant(event.target.value);
    if (event.target === input) {
      const { quantity } = selection.read();
      if (!quantity.ok) showError(errorMessage(quantity.code, { rules }));
    }
  });
  input.addEventListener('input', () => selection.setQuantity(input.value));
  input.addEventListener('focus', () => input.select());

  connectStepper(stepper, {
    rules,
    current: () => lastValid,
    change: (value) => selection.setQuantity(value),
    atLimit: (code) => showError(errorMessage(code, { rules })),
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const { variant, quantity } = selection.read();
    if (!variant.available) return;
    if (!quantity.ok) {
      showError(errorMessage(quantity.code, { rules }));
      input.focus();
      return;
    }
    showError('');
    setBusy(true);
    const slow = setTimeout(() => {
      for (const button of buttons) button.textContent = 'Adding…';
    }, 250);
    try {
      const cart = await store.addItem({ variantId: variant.id, quantity: quantity.value });
      clearTimeout(slow);
      labelButtons();
      selection.resetQuantity();
      onAdded({ cart, variant, quantity: quantity.value, trigger: event.submitter ?? buttons[0] });
      // Absorb the second half of a double tap.
      await new Promise((resolve) => setTimeout(resolve, COOLDOWN_MS));
    } catch (error) {
      showError(errorMessage(error.code, { ...error.details, rules, name: variant.name }));
      message.scrollIntoView({ block: 'nearest' });
    } finally {
      clearTimeout(slow);
      setBusy(false);
    }
  });

  return {
    focusChoices() {
      const target =
        form.querySelector('input[name="variant"]:checked') ??
        buttons.find((button) => form.contains(button) && !button.disabled) ??
        document.querySelector('[data-track]');
      target.focus({ preventScroll: true });
    },
    showNote(text) {
      message.dataset.tone = 'note';
      message.textContent = text;
    },
  };
}
