// Saves the cart in this browser. If the browser refuses (private mode, blocked
// or full storage), the cart keeps working in memory until the page closes.

export const CART_KEY = 'lindy:preview-cart:v1';

// `getBackend` is a function because reading window.localStorage can throw.
export function createCartStorage(getBackend, events = null) {
  let memory = null;
  let persistent = true;

  return {
    get persistent() {
      return persistent;
    },
    // Returns the saved cart, null when there is none, or {} when unreadable.
    read() {
      if (!persistent) return memory;
      let text;
      try {
        text = getBackend().getItem(CART_KEY);
      } catch {
        persistent = false;
        return memory;
      }
      if (text === null || text === undefined) return null;
      try {
        return JSON.parse(text) ?? {};
      } catch {
        return {};
      }
    },
    write(lines) {
      memory = { version: 1, lines };
      if (!persistent) return;
      try {
        getBackend().setItem(CART_KEY, JSON.stringify(memory));
      } catch {
        persistent = false;
      }
    },
    // Tells this tab when another tab changes the cart.
    onExternalChange(listener) {
      events?.addEventListener('storage', (event) => {
        if (event.key === CART_KEY || event.key === null) listener();
      });
    },
  };
}
