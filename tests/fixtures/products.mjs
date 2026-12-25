// Made-up products for tests. None of these prices, colors or stock states are
// real, and none of this folder is ever published.

const lavender = 'assets/illustrations/lavender-three-quarter.svg';
const blue = 'assets/illustrations/pale-blue-three-quarter.svg';
const outline = 'assets/illustrations/no-picture-yet.svg';

const media = (src, alt, extra = {}) => ({
  src,
  alt,
  label: 'Front view',
  kind: 'illustration',
  width: 1000,
  height: 800,
  ...extra,
});

const variant = (id, name, priceMinor, extra = {}) => ({
  id,
  name,
  swatch: '#b6a7d9',
  available: true,
  priceMinor,
  ...extra,
});

// Copied each time, so one test can change a product without affecting another.
const product = (variants, extra = {}) =>
  structuredClone({
    schemaVersion: 1,
    id: 'test-ring',
    title: 'Test Ring',
    description: 'A ring used in tests.',
    currency: 'USD',
    priceNote: 'Preview price',
    defaultVariantId: variants[0].id,
    quantityRules: { min: 1, max: 10, step: 1 },
    fallbackMedia: media(outline, 'Outline drawing. No picture yet.'),
    variants,
    ...extra,
  });

const lavenderMedia = [
  media(lavender, 'Lavender ring'),
  media('assets/illustrations/lavender-front.svg', 'Lavender ring, front'),
];
const blueMedia = [media(blue, 'Blue ring')];

export const samePrice = () =>
  product([
    variant('lavender', 'Lavender', 4900, { media: lavenderMedia }),
    variant('blue', 'Blue', 4900, { media: blueMedia }),
  ]);

export const unequalPrices = () =>
  product([
    variant('lavender', 'Lavender', 4900, { media: lavenderMedia }),
    variant('blue', 'Blue', 5325, { media: blueMedia }),
  ]);

export const oneColor = () => product([variant('lavender', 'Lavender', 4900, { media: lavenderMedia })]);

export const oneUnavailable = () =>
  product([
    variant('lavender', 'Lavender', 4900, { media: lavenderMedia }),
    variant('blue', 'Blue', 4900, { media: blueMedia, available: false }),
    variant('black', 'Black', 4900, {
      swatch: '#2c2832',
      media: [media('assets/illustrations/black-three-quarter.svg', 'Black ring')],
    }),
  ]);

export const noneAvailable = () =>
  product([
    variant('lavender', 'Lavender', 4900, { media: lavenderMedia, available: false }),
    variant('blue', 'Blue', 4900, { media: blueMedia, available: false }),
  ]);

export const missingMedia = () =>
  product([
    variant('lavender', 'Lavender', 4900, { media: lavenderMedia }),
    variant('green', 'Green', 4900, { swatch: '#9cc3a5' }),
  ]);

export const soldInPairs = () =>
  product([variant('lavender', 'Lavender', 4900, { media: lavenderMedia })], {
    quantityRules: { min: 2, max: 8, step: 2 },
  });

export const longNames = () =>
  product(
    [
      variant('lavender', 'Lavender fields at first light', 129900, { media: lavenderMedia }),
      variant('blue', 'Winter morning over the harbor', 4900, { media: blueMedia, swatch: undefined }),
      variant('black', 'Black', 4900, { media: [] }),
    ],
    { title: 'Test Ring With A Considerably Longer Product Name' },
  );
