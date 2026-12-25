// The cart drawer. It draws whatever snapshot the store returns and never adds
// up money itself.

import { cartLine } from '../markup.js';
import {
  addedMessage,
  errorMessage,
  keptMessage,
  notSavedMessage,
  noticeMessage,
  quantityChangedMessage,
  removedMessage,
} from '../messages.js';
import { parseQuantity } from '../quantity.js';
import { createModal } from './modal.js';
import { connectStepper, markLimits } from './stepper.js';

export function createDrawer({ dialog, store, money, fallbackMedia, fallbackFocus, onCart, onModalChange }) {
  const find = (name) => dialog.querySelector(`[data-${name}]`);
  const heading = find('cart-title');
  const list = find('cart-lines');
  const notes = find('cart-notes');
  const live = find('cart-live');
  const keepShopping = find('keep-shopping');
  const modal = createModal(dialog, { fallbackFocus, onChange: onModalChange });
  const seenNotices = new Set();
  let cart = null;
  let busy = false;

  // Screen readers can miss text that changes while a dialog is opening.
  const say = (text) => {
    live.textContent = '';
    setTimeout(() => (live.textContent = text), 120);
  };

  const lineById = (id) => cart.lines.find((line) => line.lineId === id);

  function drawLine(element, line) {
    const input = element.querySelector('.stepper__input');
    if (document.activeElement !== input || input.getAttribute('aria-invalid') !== 'true') input.value = line.quantity;
    element.toggleAttribute('data-unavailable', !line.available);
    element.querySelector('[data-line-price]').textContent = line.available
      ? money(line.linePriceMinor)
      : 'Unavailable';
    for (const control of element.querySelectorAll('[data-stepper] button, [data-stepper] input'))
      control.disabled = !line.available;
    markLimits(element, line.quantity, line.quantityRules);
  }

  function lineMessage(element, text) {
    const input = element.querySelector('.stepper__input');
    element.querySelector('[data-line-message]').textContent = text;
    if (text) input.setAttribute('aria-describedby', element.querySelector('[data-line-message]').id);
    else input.removeAttribute('aria-describedby');
  }

  function addLineElement(line) {
    list.insertAdjacentHTML('beforeend', cartLine(line));
    const element = list.lastElementChild;
    const input = element.querySelector('.stepper__input');
    const image = element.querySelector('img');
    image.addEventListener('error', () => {
      if (image.getAttribute('src') === fallbackMedia.src) return;
      image.src = fallbackMedia.src;
      image.alt = fallbackMedia.alt;
    });

    const change = async (quantity) => {
      if (busy || quantity === lineById(line.lineId)?.quantity) return;
      busy = true;
      try {
        draw(await store.setQuantity({ lineId: line.lineId, quantity }));
        lineMessage(element, '');
        say(quantityChangedMessage(line.variantName, quantity, money(cart.subtotalMinor)));
      } catch (error) {
        input.value = lineById(line.lineId).quantity;
        lineMessage(element, errorMessage(error.code, { rules: line.quantityRules, name: line.variantName }));
      } finally {
        busy = false;
      }
    };

    connectStepper(element, {
      rules: line.quantityRules,
      current: () => lineById(line.lineId).quantity,
      change,
      atLimit: (code) =>
        lineMessage(
          element,
          code === 'below-min'
            ? 'To take this out of your cart, choose Remove.'
            : errorMessage(code, { rules: line.quantityRules }),
        ),
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('change', () => {
      const parsed = parseQuantity(input.value, line.quantityRules);
      const kept = lineById(line.lineId).quantity;
      if (parsed.ok) {
        lineMessage(element, '');
        change(parsed.value);
        return;
      }
      input.value = kept;
      lineMessage(element, keptMessage(errorMessage(parsed.code, { rules: line.quantityRules }), kept));
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') input.blur();
    });

    element.querySelector('[data-remove]').addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const neighbor = element.nextElementSibling ?? element.previousElementSibling;
      try {
        draw(await store.removeItem({ lineId: line.lineId }));
        (neighbor?.querySelector('[data-remove]') ?? keepShopping).focus();
        say(removedMessage(line.variantName, cart.itemCount));
      } catch (error) {
        lineMessage(element, errorMessage(error.code));
      } finally {
        busy = false;
      }
    });
    return element;
  }

  function drawNotes() {
    const texts = [...seenNotices].map(noticeMessage).filter(Boolean);
    if (!cart.persistent) texts.push(notSavedMessage);
    notes.hidden = texts.length === 0;
    notes.replaceChildren(
      ...texts.map((text) => {
        const paragraph = document.createElement('p');
        paragraph.textContent = text;
        return paragraph;
      }),
    );
  }

  function draw(snapshot) {
    cart = snapshot;
    cart.notices.forEach((code) => seenNotices.add(code));
    const existing = new Map([...list.children].map((element) => [element.dataset.line, element]));
    for (const line of cart.lines) {
      drawLine(existing.get(line.lineId) ?? addLineElement(line), line);
      existing.delete(line.lineId);
    }
    existing.forEach((element) => element.remove());

    const empty = cart.lines.length === 0;
    list.hidden = empty;
    find('cart-empty').hidden = !empty;
    find('cart-summary').hidden = empty;
    find('subtotal').textContent = money(cart.subtotalMinor);
    find('checkout-note').hidden = cart.checkoutAvailable;
    drawNotes();
    onCart(cart);
  }

  find('close').addEventListener('click', modal.close);
  keepShopping.addEventListener('click', modal.close);
  dialog.addEventListener('close', () => {
    // Saved-cart notes have been read once the drawer closes.
    seenNotices.clear();
    drawNotes();
    live.textContent = '';
    list.querySelectorAll('.line').forEach((element) => lineMessage(element, ''));
  });

  return {
    draw,
    open(trigger) {
      modal.open(trigger, heading);
      list.scrollTop = 0;
    },
    announceAdded: ({ quantity, variant }) => say(addedMessage(quantity, variant.name, cart.itemCount)),
  };
}
