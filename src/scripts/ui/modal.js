// Shared behavior for the cart drawer and the picture viewer, built on the
// browser's own <dialog>. The browser keeps focus inside and the rest inactive.

// A second tap that lands just after opening should not close the window again.
const SETTLE_MS = 450;

export const isModalOpen = () => document.querySelector('dialog[open]') !== null;

// The control that opened a window can be gone or hidden by the time it closes.
const canFocus = (element) =>
  Boolean(element?.isConnected) &&
  !element.disabled &&
  !element.closest('[inert]') &&
  element.getClientRects().length > 0;

export function createModal(dialog, { fallbackFocus, onChange = () => {} }) {
  let returnTo = null;
  let openedAt = 0;
  let pressedOutside = false;

  const isOutside = (event) => {
    const box = dialog.getBoundingClientRect();
    return (
      event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
    );
  };

  dialog.addEventListener('pointerdown', (event) => {
    pressedOutside = event.target === dialog && isOutside(event);
  });
  dialog.addEventListener('click', (event) => {
    const settled = performance.now() - openedAt > SETTLE_MS;
    if (pressedOutside && event.target === dialog && isOutside(event) && settled) dialog.close();
  });
  dialog.addEventListener(
    'click',
    (event) => {
      if (event.detail > 0 && performance.now() - openedAt < SETTLE_MS) event.stopPropagation();
    },
    { capture: true },
  );
  dialog.addEventListener('close', () => {
    // The browser reports closing a moment late. Ignore it if already reopened.
    if (dialog.open) return;
    delete document.documentElement.dataset.modalOpen;
    onChange();
    (canFocus(returnTo) ? returnTo : fallbackFocus)?.focus({ preventScroll: true });
    returnTo = null;
  });

  return {
    open(trigger, focusTarget) {
      if (isModalOpen()) return;
      returnTo = trigger ?? document.activeElement;
      openedAt = performance.now();
      const scrollbar = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--scrollbar', `${scrollbar}px`);
      document.documentElement.dataset.modalOpen = '';
      dialog.showModal();
      focusTarget?.focus({ preventScroll: true });
      onChange();
    },
    close: () => dialog.close(),
    get isOpen() {
      return dialog.open;
    },
  };
}
