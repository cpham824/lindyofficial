# QA report

Last run: December 25, 2026 (UTC), in a Linux cloud workspace.

## Results

| Command                                | Where                          | Result                                                                                        |
| -------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------- |
| `npm run check`                        | Node 22.24.0                   | 45 of 45 tests pass, data and output valid                                                    |
| `npm run check`, clean copy            | Node 24.24.0                   | 45 of 45 tests pass, data and output valid                                                    |
| `npm run check`, clean copy            | Node 26.15.1                   | 45 of 45 tests pass, data and output valid                                                    |
| `npm run test:browser`                 | Chromium, Playwright 1.63.0    | 50 of 50 checks pass                                                                          |
| WebKit walkthrough, driven by a script | WebKitGTK 2.52.6               | Passed at 500 × 806 and 1366 × 862                                                            |
| axe-core accessibility scan            | Chromium, 7 states of the page | No violations                                                                                 |
| html-validate                          | The built `index.html`         | 3 notes about `role="list"`, kept on purpose (see below). Rules about code style were ignored |
| `npm run dev`                          | Clean copy                     | Serves, rebuilds, survives a mistake, reports a busy port, stops cleanly                      |

### GitHub Actions

Verified: [run 51697856108](https://github.com/cpham824/lindyofficial/actions/runs/51697856108) passed on December 25, 2026 for commit `2d0d111`, with Node 24.24.0 and 45 of 45 tests. It ran `npm run check` only, not the browser checks. Later results are under the **Actions** tab.

## The critical acceptance test

Run by clicking through the page in Chromium with test fixtures, and again as plain logic in `tests/cart.test.mjs`.

| Step                                                  | Both colors at $49.00 | Lavender $49.00, blue $53.25 |
| ----------------------------------------------------- | --------------------- | ---------------------------- |
| Add two lavender and one blue: two lines, three units | $147.00               | $151.25                      |
| Change lavender to one                                | $98.00                | $102.25                      |
| Remove blue, then refresh the page                    | $49.00                | $49.00                       |
| Empty the cart: zero items, Keep shopping works       | Passed                | Passed                       |

## What the browser checks cover

All of these passed in Chromium.

| Area               | Checked                                                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Screen sizes       | 320 × 640, 360 × 740, 390 × 844, 390 × 664, 768 × 1024, 1366 × 768, 1920 × 1080. No sideways scrolling. The whole Add to cart button is in view at every size except 320 × 640 |
| Reading and touch  | 200% zoom, 200% text size, reduced motion, every control at least 44 × 44 px                                                                                                   |
| Keyboard only      | Choose, add, review and close the cart. Focus returns to the button that opened it                                                                                             |
| Colors             | One color, several, an unavailable one, none available, a color with no pictures, a picture that fails to load                                                                 |
| Links              | Valid and unknown `?variant=` links, other parts of the address kept, Back and Forward                                                                                         |
| Quantity           | Empty, fractional, negative, text and too many. The limit when the cart already holds some. Products sold in steps                                                             |
| Adding             | A fast double tap adds once. A later tap adds again. Slow and failing carts keep the selection                                                                                 |
| Cart drawer        | Page behind is inactive, scroll position kept, closes by button, Keep shopping, Escape and tapping outside                                                                     |
| Saved cart         | Refresh, malformed data, old and unavailable items, blocked storage, a change in another tab. Only ids and quantities are saved                                                |
| Phone bar          | Appears only after the main button passes, hides for the cart, the enlarged picture and while a quantity is typed, never covers the end of the page                            |
| Scope              | No request outside the site, no broken file, no uncaught error, no link or form that leads to payment or collects details                                                      |
| Without JavaScript | Product, price, pictures and answers are readable. Controls that need JavaScript are hidden, with a short explanation                                                          |

The WebKit walkthrough covered the layout, fonts, choosing a color, quantity, adding, the $98.00 subtotal, Escape with focus returned, the phone bar and the picture viewer. WebKitGTK shares its engine with Safari but is not Safari.

## Speed

One measurement in Chromium at 390 × 844, with a slow phone connection (1.6 Mbps, 150 ms delay) and a processor slowed four times:

| Measure                            | Result                            |
| ---------------------------------- | --------------------------------- |
| First text on screen               | 0.7 s                             |
| Main picture on screen             | 0.7 s                             |
| Movement of the page while loading | 0.0003 (below 0.1 counts as good) |
| Downloaded in total                | 177 KB in 26 files                |

Real photographs will be larger than these drawings, so measure again after they are added.

## Problems found and fixed

- The message for an unavailable color was written into a color button instead of its own place.
- The phone bar could not be found once a page-wide marker shared its name, so it never appeared.
- Closing and reopening the cart very quickly could leave the page behind it unlocked.
- "Adding…" could flash after the item was already in the cart.
- A build started while the preview was rebuilding could delete the preview's work folder and fail.
- On Linux, which Codespaces uses, the preview stopped noticing a file after an editor or Git replaced it. `tests/preview.test.mjs` now covers this.
- On phones the color row wrapped unevenly, and on laptops the ring's shadow was cut off at the frame.
- Over the black ring's close view, the gallery arrows almost disappeared and the labels turned gray. They now sit on a near-white backing.
- The phone bar had no name for screen readers, and the picture viewer had an image without a source.

## Remaining issues

- No failing checks.
- Every picture is an illustration. The shape, nodes, buttons and display need comparing with the real product. See [HANDOFF.md](HANDOFF.md).
- At 320 × 640, the smallest size tested, the shopper scrolls a little to reach Add to cart. Nothing is cut off or hidden.
- axe can't measure contrast for the two small labels over the pictures, because the background is an image. A separate test works it out for the worst case, a pure black picture, and requires at least 4.5 to 1.
- html-validate calls `role="list"` redundant. It stays because Safari with VoiceOver stops announcing a list once its bullets are removed.

## Not tested

- A real iPhone, iPad or Android phone, including the on-screen keyboard
- Safari itself, Firefox, and Edge
- A screen reader such as VoiceOver, TalkBack or NVDA. Names, roles and announcements were checked by script only
- Opening the project in a GitHub Codespace. The setup file is included, but no codespace was created, because that uses the account's hours
- The page with real photographs

## Screenshots

Taken in Chromium by `npm run test:browser -- screenshots`.

| Phone, 390 × 844                                           | Laptop, 1366 × 768                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------- |
| ![Phone, first screen](screenshots/phone-first-screen.jpg) | ![Laptop, first screen](screenshots/desktop-first-screen.jpg) |
| ![Phone, cart](screenshots/phone-cart.jpg)                 | ![Laptop, cart](screenshots/desktop-cart.jpg)                 |

Full pages: [phone](screenshots/phone-full-page.jpg), [laptop](screenshots/desktop-full-page.jpg).
