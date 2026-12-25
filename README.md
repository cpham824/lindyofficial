# Lindy preview

A private, interactive preview of the Lindy Ring Massager product page. You can look through the pictures, choose a color and quantity, add to a cart and review it. It stops there: there is no checkout, no payment and no form that collects anyone's details.

Everything runs from the files in this repository. There is nothing to install and no outside service.

![The first screen on a laptop, with the lavender ring, price, colors, quantity and Add to cart](docs/screenshots/desktop-first-screen.jpg)

## See it in your browser

1. On GitHub, open this repository and pick the branch **claude/gallant-brown-atsml4** in the branch menu at the top left of the file list.
2. Press **Code**, then the **Codespaces** tab, then **Create codespace on claude/gallant-brown-atsml4**. An editor opens in your browser after a minute or two. Codespaces uses the monthly hours in your GitHub plan, so stop it when you finish (see below).
3. In the **Terminal** panel at the bottom, type this and press Enter:

   ```bash
   npm run dev
   ```

4. Open the **Ports** tab beside the terminal. Find port **3000**, "Lindy preview", and press the globe icon. The page opens in a new tab.

The Visibility column for port 3000 should say **Private**. Leave it that way: only you can open the address while you are signed in to GitHub.

**After you edit a file**, save it and refresh the browser tab. If the edit has a mistake, the terminal says what to fix and the last working version stays up.

**To stop the preview**, click in the terminal and press `Ctrl+C`. **To stop the codespace**, go to [github.com/codespaces](https://github.com/codespaces), press the three dots beside it and choose **Stop codespace**.

On your own computer, install [Node.js](https://nodejs.org) 22 or newer (the automated checks use 24), run `npm run dev` in this folder and open <http://localhost:3000>.

## Change something

| To change                       | Open                    | Look for                                                        |
| ------------------------------- | ----------------------- | --------------------------------------------------------------- |
| Product title                   | `src/data/product.json` | `title`                                                         |
| Short description               | `src/data/product.json` | `description`                                                   |
| Price                           | `src/data/product.json` | `priceMinor` in each color, in cents: `4900` is $49.00          |
| "Preview price" label           | `src/data/product.json` | `priceNote`                                                     |
| Colors offered                  | `src/data/product.json` | `variants`: `name`, `swatch`, `available`                       |
| Color chosen first              | `src/data/product.json` | `defaultVariantId`                                              |
| Photos                          | `src/data/product.json` | `media` in each color                                           |
| Most of one color per cart      | `src/data/product.json` | `quantityRules`                                                 |
| Page colors, fonts and spacing  | `src/styles/tokens.css` | the names under `Palette`, `Type`, `Space and shape`            |
| Campaign line                   | `src/data/content.json` | `campaignLine`: `text`, and `show` to turn it on or off         |
| Product questions               | `src/data/content.json` | `questions`, `items`. A question with an empty answer is hidden |
| Grip section and its picture    | `src/data/content.json` | `story`                                                         |
| Lifestyle section (off for now) | `src/data/content.json` | `lifestyle`. Add a photo in `media`, then set `show` to `true`  |
| Shipping and returns            | `src/data/content.json` | `policies`. Empty ones are hidden                               |
| Logo                            | `src/data/content.json` | `logo`. `null` shows the name as text                           |
| Browser tab title and summary   | `src/data/content.json` | `meta`                                                          |
| Phone bar with Add to cart      | `src/data/content.json` | `stickyAddToCart`: `true` or `false`                            |

Two things to keep as they are: each color's `id`, because saved carts and `?variant=` links use it, and everything in `dist/`, because the build replaces it.

### Try one edit, then undo it

1. Open `src/data/product.json`.
2. In the lavender entry, change `"priceMinor": 4900` to `"priceMinor": 5200`. Type cents only, with no quotes, dollar sign or decimal point.
3. Save and refresh the preview. Lavender now shows $52.00 beside the picture, in the cart and in the subtotal. The other colors still show $49.00.
4. To undo it, press `Ctrl+Z` in the editor and save. If you already closed the file, this puts back the last committed version and discards every unsaved and uncommitted edit in that file:

   ```bash
   git restore src/data/product.json
   ```

### Replace an illustration with a photo

1. Put the photo in a new folder, `src/assets/photos/`. Use lowercase names with hyphens, such as `lavender-three-quarter-1600.jpg`. A 5:4 crop, at least 1600 × 1280 px, fills the frame.
2. In `src/data/product.json`, replace the matching entry in that color's `media` list:

   ```json
   {
     "src": "assets/photos/lavender-three-quarter-1600.jpg",
     "sizes": [
       { "src": "assets/photos/lavender-three-quarter-800.jpg", "width": 800 },
       { "src": "assets/photos/lavender-three-quarter-1600.jpg", "width": 1600 }
     ],
     "alt": "Lavender Lindy ring from a three-quarter angle, with the nodes along the top and the controls on the side.",
     "label": "Three-quarter view",
     "kind": "photo",
     "width": 1600,
     "height": 1280,
     "fit": "cover"
   }
   ```

`kind` controls the "Illustration" note, so use `photo` only for real photographs. `sizes` is optional and lets phones load a smaller file. The first picture in the list is the one shown in the cart. Use a photo only for the color it really shows.

## Check your changes

```bash
npm run check
```

This checks the data, builds the site, inspects the built files and runs the tests. The last lines should include `fail 0`. GitHub runs the same command each time a branch is pushed, and the result appears under the **Actions** tab.

| Command         | What it does                                             |
| --------------- | -------------------------------------------------------- |
| `npm run dev`   | Builds, shows the preview on port 3000, rebuilds on save |
| `npm run build` | Writes the finished site to `dist/`                      |
| `npm test`      | Runs the tests                                           |
| `npm run check` | Runs all of the above except the preview                 |

There is also an optional set of 50 checks in a real browser, `npm run test:browser`. It needs [Playwright](https://playwright.dev) and says so if it is missing. Nothing else depends on it. It expects the four sample colors, so update it when the final colors are decided.

## If something goes wrong

- **"Port 3000 is already in use."** The preview is running in another terminal. Go to that terminal and press `Ctrl+C`.
- **"Please fix these entries in src/data."** The lines below it name each entry and the problem.
- **"…can't be read. Look for a missing comma or quote."** Compare your edit with the entry above it. Every line inside `{ }` ends with a comma except the last.
- **"There is no file with exactly that name."** Capital letters count: `Photo.jpg` and `photo.jpg` are different files.
- **My edit doesn't show.** Check that the file is saved, that `npm run dev` is still running and that the terminal shows no message. Then refresh.
- **The page address stopped working.** The codespace went to sleep. Open it again, run `npm run dev`, and use the Ports tab.
- **Old items are in the cart.** Remove them in the cart, or clear site data for that address in your browser.

## Start from a downloaded copy

If you have the project as a ZIP and an empty GitHub repository, unzip it, then choose **uploading an existing file** on the empty repository's page and drag in these items:

`.devcontainer`, `.github`, `docs`, `scripts`, `src`, `tests`, `.gitignore`, `package.json`, `README.md`

Names that start with a dot are hidden by default. Show them with `Cmd+Shift+.` on a Mac, or **View > Show > Hidden items** in Windows. Leave out `dist`, `node_modules` and `.git`.

## What is where

```text
src/index.html      The page
src/data/           Product, price, colors and all page text
src/styles/         Look and layout. Start with tokens.css
src/scripts/        How the page behaves
src/assets/         Illustrations, icon and fonts
scripts/            Build, preview and checking tools
tests/              Automated tests and the sample data they use
docs/QA.md          What was tested and what was not
docs/HANDOFF.md     Sample values, missing photos, open questions, next steps for a developer
```

The fonts are Zen Maru Gothic and Figtree, both under the SIL Open Font License. Their license files sit beside them in `src/assets/fonts/`.
