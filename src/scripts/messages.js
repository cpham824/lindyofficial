// Every sentence the page can show while someone is shopping.

const units = (count) => `${count} ${count === 1 ? 'item' : 'items'}`;

export const cartLabel = (count) => `Cart, ${units(count)}`;

export function errorMessage(code, { rules, name = '', inCart = 0, room = 0 } = {}) {
  switch (code) {
    case 'empty':
      return `Enter a quantity from ${rules.min} to ${rules.max}.`;
    case 'not-a-number':
      return `Use numbers only, from ${rules.min} to ${rules.max}.`;
    case 'not-whole':
      return 'Enter a whole number, such as 1 or 2.';
    case 'below-min':
      return `The smallest quantity is ${rules.min}.`;
    case 'above-max':
      return `This preview allows up to ${rules.max} of each color.`;
    case 'wrong-step':
      return `Choose a quantity in steps of ${rules.step}, starting at ${rules.min}.`;
    case 'over-limit':
      return room > 0
        ? `Your cart already has ${inCart} in ${name}. This preview allows ${rules.max} of each color, so you can add ${room} more.`
        : `Your cart already has ${inCart} in ${name}, the most this preview allows.`;
    case 'unavailable':
      return `${name || 'This color'} is unavailable.`;
    default:
      return 'That didn’t go through. Nothing was changed, so please try again.';
  }
}

export const addedMessage = (quantity, name, count) => `${quantity} in ${name} added. Your cart has ${units(count)}.`;
export const quantityChangedMessage = (name, quantity, subtotal) =>
  `${name} quantity is now ${quantity}. Subtotal ${subtotal}.`;
export const removedMessage = (name, count) => `${name} removed. Your cart has ${units(count)}.`;
export const keptMessage = (reason, quantity) => `${reason} The quantity is still ${quantity}.`;

export const unknownVariantMessage = (name) => `That link was for a color we don’t have here. Showing ${name} instead.`;

const NOTICES = {
  'cart-reset': 'Your saved cart couldn’t be read, so this one starts empty.',
  'items-removed': 'Something in your saved cart is no longer part of this preview, so it was removed.',
  'quantity-adjusted': 'A quantity in your saved cart was above the preview limit, so it was lowered.',
};

export const noticeMessage = (code) => NOTICES[code] ?? '';
export const notSavedMessage = 'This browser isn’t saving your cart. It will be empty if you refresh the page.';
