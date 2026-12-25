# Handoff

What is real, what is a stand-in, what is still needed, and how a developer can connect live data later.

## Sample values on the page

None of these is a confirmed offer. The page labels the price "Preview price", and the questions section says the price, colors and illustrations are examples.

| Value                    | Now                                | Where                                           |
| ------------------------ | ---------------------------------- | ----------------------------------------------- |
| Price                    | $49.00 for every color             | `src/data/product.json`, `priceMinor`           |
| Colors                   | Lavender, Pale Blue, Black, Peach  | `src/data/product.json`, `variants`             |
| Availability             | Every color available              | `src/data/product.json`, `available`            |
| Limit of 10 of one color | A limit for the preview, not stock | `src/data/product.json`, `quantityRules`        |
| Campaign line            | Take comfort into your own hands.  | `src/data/content.json`, `campaignLine`         |
| Wordmark                 | "Lindy" set in the heading font    | `src/data/content.json`, `brand.logo` is `null` |
| Page colors              | The provisional palette            | `src/styles/tokens.css`                         |

When these are approved, also update the "Are the price and colors final?" answer and the footer note in `src/data/content.json`, and set `priceNote` to `""`.

## Who can see this

The preview page is private to whoever runs it, and nothing is published. The repository itself was public when this was written, so anyone can read these files. To keep the project private, the owner can change that on GitHub under **Settings > General > Danger Zone > Change repository visibility**.

## Product facts used

These came from the project brief. No product document or photo was supplied to confirm them.

- A handheld vibrating massager
- Palm-sized, in the shape of a rounded rectangular loop with a large open grip
- Raised massage nodes along the top
- Controls on one short side

## Pictures

No product photo was supplied, so every picture is a drawing made for this preview and marked "Illustration". The drawings guess these details, which need checking against the real product:

- Five nodes, all the same size
- Two buttons and a small dark display on the side, with a power symbol on the upper button
- The thickness of the ring, the size of the opening and the finish
- The size of the ring next to a hand

Photos needed, in order:

| Photo                                                      | Colors                          | Goes in                                        |
| ---------------------------------------------------------- | ------------------------------- | ---------------------------------------------- |
| True-color three-quarter view: opening, nodes and controls | Each color, from the same angle | First `media` entry of each color              |
| In a hand, showing size and grip                           | One is enough                   | `sections.story.media` in `content.json`       |
| Sharp close view of the actual controls                    | Each color if possible          | Fourth `media` entry of each color             |
| Everything in the box, laid flat                           | One                             | Add to `media` once the contents are confirmed |
| Optional: the ring in a calm home setting                  | One                             | `sections.lifestyle.media`, then `show: true`  |

A 5:4 crop at 1600 × 1280 px or larger fills the gallery frame. The README has an example entry. Keep the originals somewhere safe outside this repository.

A short product video would need a small addition to the page: the grip section takes a still picture today.

## Questions only you can answer

- [ ] Selling price, and whether it differs by color
- [ ] Final colors and their exact names
- [ ] Number of nodes and buttons, what each button does and what the display shows
- [ ] Size and weight
- [ ] What comes in the box
- [ ] How to clean and store it
- [ ] Approved directions, and any warnings the manufacturer requires
- [ ] Shipping and returns terms
- [ ] A support contact
- [ ] An approved logo file

Box contents, cleaning and use already have questions waiting in `src/data/content.json`. They stay hidden until an answer is filled in. Shipping and returns work the same way under `policies`.

## For the developer who connects live data

### The boundary

No part of the interface reads browser storage or adds up money. Every cart change goes through one object, defined in `src/scripts/store.js` and created in `src/scripts/main.js`:

| Method                              | Resolves to                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `getProduct()`                      | The product, in the shape of `src/data/product.json`                              |
| `getCart()`                         | A cart snapshot                                                                   |
| `addItem({ variantId, quantity })`  | A cart snapshot. Adding a color already in the cart raises that line              |
| `setQuantity({ lineId, quantity })` | A cart snapshot                                                                   |
| `removeItem({ lineId })`            | A cart snapshot                                                                   |
| `onExternalChange(listener)`        | Nothing. Calls `listener` when the cart changes elsewhere, such as in another tab |

Cart methods run one at a time and in order. A refused change rejects with a `CartError` whose `code` is one of `unknown-variant`, `unavailable`, `unknown-line`, `not-whole`, `below-min`, `above-max`, `wrong-step` or `over-limit`. `src/scripts/messages.js` turns the code into the words a shopper sees. Any other code or error becomes a general "please try again" message, and the shopper's selection is kept.

### A cart snapshot

```json
{
  "lines": [
    {
      "lineId": "line-6f1c…",
      "productId": "lindy-ring-massager",
      "variantId": "lavender",
      "title": "Lindy Ring Massager",
      "variantName": "Lavender",
      "media": { "src": "assets/illustrations/lavender-three-quarter.svg", "alt": "…", "width": 1000, "height": 800 },
      "quantity": 2,
      "quantityRules": { "min": 1, "max": 10, "step": 1 },
      "available": true,
      "unitPriceMinor": 4900,
      "linePriceMinor": 9800
    }
  ],
  "itemCount": 2,
  "subtotalMinor": 9800,
  "currency": "USD",
  "checkoutAvailable": false,
  "persistent": true,
  "notices": []
}
```

- Money is always in whole minor units (cents). Only `src/scripts/money.js` formats it.
- `lineId` identifies a cart line and is separate from the color. Do not build one from the other.
- An unavailable line stays visible but is left out of `itemCount` and `subtotalMinor`.
- `notices` lists what changed since the last visit: `cart-reset`, `items-removed` or `quantity-adjusted`.
- `persistent` is `false` when the browser blocks storage and the cart will not survive a refresh.

The browser saves only `{ lineId, productId, variantId, quantity }`, under the key `lindy:preview-cart:v1`.

### What to replace

1. **Catalog.** The build reads `src/data/product.json`. Produce the same shape from the live catalog at build time, so the first thing on screen has a real price. The page starts from the copy the build places in it and does not call `getProduct()` yet. Call it in `start()` in `src/scripts/main.js` when prices or stock can change between builds.
2. **Cart.** Write a new `createStore` with the methods above that calls the cart service. The screens and messages stay as they are. `src/scripts/cart.js` and `src/scripts/storage.js` are then no longer needed in the page, and their tests go with them.
3. **Network rule.** The `Content-Security-Policy` line in `src/index.html` blocks every outside request and form. Allow only the address you need. `scripts/lib/verify.mjs` enforces the same rule and needs the matching change.
4. **Checkout.** `checkoutAvailable` is always `false` here, and no checkout button exists in the page. Add one only when the service says a cart can be bought.

The subtotal in the browser is for display. Prices, stock, limits and totals must be worked out again by the service that takes the order, never accepted from the page.

### Example: one lavender item

The names on the left are placeholders for whatever the later service uses.

| Live record                            | Preview field            | Value                           |
| -------------------------------------- | ------------------------ | ------------------------------- |
| Product reference, `prod_123`          | `product.id`             | `lindy-ring-massager`           |
| Variant reference, `var_456`           | `variant.id`             | `lavender`                      |
| Option value, "Lavender"               | `variant.name`           | `Lavender`                      |
| Price, `"49.00"` with currency `"USD"` | `priceMinor`, `currency` | `4900`, `USD`                   |
| In stock, `true`                       | `variant.available`      | `true`                          |
| Image address, alt text, width, height | `variant.media[0]`       | `src`, `alt`, `width`, `height` |
| Cart line reference, `cartline_789`    | `lineId`                 | `cartline_789`                  |

Keep `lavender` as the public id and store the live reference beside it, in a lookup inside the new store:

```js
const liveVariantIds = { lavender: 'var_456' };

const toMinorUnits = (amount) => {
  const [whole, cents = ''] = amount.split('.');
  return Number(whole) * 100 + Number(cents.padEnd(2, '0'));
};

// "49.00" becomes 4900 without rounding errors.
toMinorUnits('49.00');
```

That way links such as `?variant=lavender` and saved carts keep working if the live reference changes.

### Before the site goes public

Outside the scope of this preview, and listed so nothing is missed: remove the `noindex` line in `src/index.html` (and the rule in `scripts/lib/verify.mjs` that requires it), remove the "Preview only" notices, add the approved policies and support contact, and have product claims and directions reviewed.
