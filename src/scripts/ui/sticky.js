// The compact Add to cart bar for phones. It appears only once the main button
// has scrolled out of view above the screen, and steps aside for everything
// else. Turn it off with features.stickyAddToCart in src/data/content.json.

import { isModalOpen } from './modal.js';

export function createStickyBar({ bar, mainButton, selection, money }) {
  const summary = bar.querySelector('[data-sticky-summary]');
  const price = bar.querySelector('[data-sticky-price]');
  let passed = false;
  let typing = false;

  // An on-screen keyboard shrinks the visible area without resizing the page.
  const keyboardOpen = () => {
    const view = window.visualViewport;
    return Boolean(view) && view.scale <= 1.01 && window.innerHeight - view.height > 120;
  };

  function update() {
    const visible = passed && !typing && !keyboardOpen() && !isModalOpen();
    bar.toggleAttribute('data-visible', visible);
    bar.inert = !visible;
  }

  new IntersectionObserver(([entry]) => {
    passed = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
    update();
  }).observe(mainButton);

  document.addEventListener('focusin', (event) => {
    typing = event.target.matches('input[type="text"]');
    update();
  });
  document.addEventListener('focusout', () => {
    typing = false;
    update();
  });
  window.visualViewport?.addEventListener('resize', update);

  selection.subscribe(({ variant, quantity }) => {
    summary.textContent = variant.name;
    const amount = money(variant.priceMinor);
    price.textContent = quantity.ok && quantity.value > 1 ? `${quantity.value} × ${amount}` : amount;
  });

  document.documentElement.dataset.stickyOn = '';
  bar.hidden = false;
  update();
  return { update };
}
