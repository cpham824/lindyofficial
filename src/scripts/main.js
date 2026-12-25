// Starts the page: reads the data the build placed in it, connects the store
// and hands each part of the interface only what it needs.

import { createCatalog } from './catalog.js';
import { addressFor, resolveVariant } from './links.js';
import { cartLabel, unknownVariantMessage } from './messages.js';
import { createMoneyFormatter } from './money.js';
import { createSelection } from './selection.js';
import { createCartStorage } from './storage.js';
import { createStore } from './store.js';
import { createDrawer } from './ui/drawer.js';
import { createGallery } from './ui/gallery.js';
import { createPurchaseForm } from './ui/purchase.js';
import { createStickyBar } from './ui/sticky.js';

const find = (selector) => document.querySelector(selector);

async function start() {
  const { product, settings } = JSON.parse(find('#page-data').textContent);
  const catalog = createCatalog(product);
  const money = createMoneyFormatter(settings.locale, catalog.product.currency);
  const store = createStore({ catalog, storage: createCartStorage(() => window.localStorage, window) });

  const opening = resolveVariant(catalog, window.location.href);
  const selection = createSelection(catalog, opening.variant);
  const setAddress = (id) => history.replaceState(history.state, '', addressFor(window.location.href, id));
  if (opening.status === 'unknown') setAddress(null);

  const cartButton = find('[data-open-cart]');
  let sticky = null;
  const onModalChange = () => sticky?.update();

  // Controls are written as disabled so nothing looks usable before it works.
  for (const control of document.querySelectorAll('[data-wait]')) {
    control.disabled = false;
    control.removeAttribute('data-wait');
  }

  const drawer = createDrawer({
    dialog: find('[data-cart]'),
    store,
    money,
    fallbackMedia: catalog.product.fallbackMedia,
    fallbackFocus: cartButton,
    onModalChange,
    onCart(cart) {
      find('[data-cart-count]').textContent = cart.itemCount;
      cartButton.setAttribute('aria-label', cartLabel(cart.itemCount));
    },
  });

  createGallery({
    root: find('[data-gallery]'),
    viewer: find('[data-viewer]'),
    catalog,
    selection,
    enlargedView: settings.enlargedView,
    fallbackFocus: cartButton,
    onModalChange,
  });

  const purchase = createPurchaseForm({
    form: find('#buy'),
    catalog,
    selection,
    store,
    money,
    onAdded(result) {
      drawer.draw(result.cart);
      drawer.open(result.trigger);
      drawer.announceAdded(result);
    },
  });
  if (opening.status === 'unknown') purchase.showNote(unknownVariantMessage(opening.variant.name));

  if (settings.stickyAddToCart) {
    sticky = createStickyBar({ bar: find('[data-sticky]'), mainButton: find('#buy [data-submit]'), selection, money });
  }

  // Keep the address shareable without filling up the Back button.
  selection.subscribe(({ variant }, reason) => {
    if (reason === 'variant' && resolveVariant(catalog, window.location.href).variant !== variant)
      setAddress(variant.id);
  });
  window.addEventListener('popstate', () =>
    selection.chooseVariant(resolveVariant(catalog, window.location.href).variant.id),
  );

  cartButton.addEventListener('click', () => drawer.open(cartButton));
  for (const link of document.querySelectorAll('[data-choose]')) {
    link.addEventListener('click', () => requestAnimationFrame(() => purchase.focusChoices()));
  }

  const refreshCart = async () => drawer.draw(await store.getCart());
  store.onExternalChange(refreshCart);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refreshCart();
  });
  await refreshCart();
  document.documentElement.dataset.ready = '';
}

start().catch((error) => {
  console.error(error);
  const message = find('[data-buy-message]');
  if (message) message.textContent = 'The interactive preview didn’t load. Refresh the page to try again.';
  for (const control of document.querySelectorAll('[data-open-cart], #buy button, #buy input')) control.disabled = true;
});
