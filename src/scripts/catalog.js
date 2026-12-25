// Turns src/data/product.json into a read-only catalog the rest of the page can
// trust. The build runs the same checks, so mistakes show up before the browser.

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isCount = (value) => Number.isSafeInteger(value) && value > 0;

export class CatalogError extends Error {
  constructor(problems) {
    super(`The product data has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
    this.name = 'CatalogError';
    this.problems = problems;
  }
}

export function findMediaProblems(media, where) {
  if (media === null || typeof media !== 'object') return [`${where} must be a picture entry`];
  const problems = [];
  if (!isText(media.src)) problems.push(`${where}.src needs a file path`);
  else if (/^(?:[a-z]+:|\/|\\)|(?:^|\/)\.\.(?:\/|$)/i.test(media.src)) {
    problems.push(`${where}.src must be a file inside src/, such as assets/photo.jpg (found "${media.src}")`);
  }
  if (!isText(media.alt)) problems.push(`${where}.alt needs a short description of the picture`);
  if (!isText(media.label)) problems.push(`${where}.label needs a short name, such as Front view`);
  if (!['photo', 'illustration'].includes(media.kind)) problems.push(`${where}.kind must be "photo" or "illustration"`);
  if (!isCount(media.width) || !isCount(media.height)) problems.push(`${where} needs width and height in pixels`);
  if (media.fit !== undefined && !['contain', 'cover'].includes(media.fit)) {
    problems.push(`${where}.fit must be "contain" or "cover"`);
  }
  if (media.sizes !== undefined) {
    if (!Array.isArray(media.sizes)) problems.push(`${where}.sizes must be a list`);
    else if (!media.sizes.every((size) => isText(size?.src) && isCount(size?.width))) {
      problems.push(`${where}.sizes entries need src and width`);
    }
  }
  return problems;
}

export function findProductProblems(product) {
  if (product === null || typeof product !== 'object') return ['The product must be an object'];
  const problems = [];
  for (const key of ['title', 'description']) {
    if (!isText(product[key])) problems.push(`${key} needs some text`);
  }
  if (!ID.test(product.id ?? '')) problems.push('id must use lowercase letters, numbers and hyphens');
  if (!/^[A-Z]{3}$/.test(product.currency ?? '')) problems.push('currency must be a three-letter code such as USD');

  const rules = product.quantityRules;
  if (!isCount(rules?.min) || !isCount(rules?.max) || !isCount(rules?.step) || rules.max < rules.min) {
    problems.push('quantityRules needs whole numbers for min, max and step, with max at least min');
  }
  problems.push(...findMediaProblems(product.fallbackMedia, 'fallbackMedia'));

  if (!Array.isArray(product.variants) || product.variants.length === 0) {
    return [...problems, 'variants needs at least one color'];
  }
  const seen = new Set();
  product.variants.forEach((variant, index) => {
    const where = `variants[${index}]${isText(variant?.id) ? ` (${variant.id})` : ''}`;
    if (!ID.test(variant?.id ?? '')) problems.push(`${where}.id must use lowercase letters, numbers and hyphens`);
    else if (seen.has(variant.id)) problems.push(`${where}.id is used twice`);
    seen.add(variant?.id);
    if (!isText(variant?.name)) problems.push(`${where}.name needs some text`);
    if (typeof variant?.available !== 'boolean') problems.push(`${where}.available must be true or false`);
    if (!isCount(variant?.priceMinor))
      problems.push(`${where}.priceMinor must be whole cents, such as 4900 for $49.00`);
    if (variant?.swatch !== undefined && !/^#[0-9a-f]{6}$/i.test(variant.swatch)) {
      problems.push(`${where}.swatch must be a hex color such as #b6a7d9`);
    }
    if (variant?.media !== undefined && !Array.isArray(variant.media)) problems.push(`${where}.media must be a list`);
    else
      (variant?.media ?? []).forEach((media, i) => problems.push(...findMediaProblems(media, `${where}.media[${i}]`)));
  });
  if (product.defaultVariantId !== undefined && !seen.has(product.defaultVariantId)) {
    problems.push(`defaultVariantId "${product.defaultVariantId}" does not match any variant id`);
  }
  return problems;
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

export function createCatalog(source) {
  const problems = findProductProblems(source);
  if (problems.length > 0) throw new CatalogError(problems);

  const { variants, fallbackMedia, ...details } = structuredClone(source);
  const product = deepFreeze({
    ...details,
    fallbackMedia,
    variants: variants.map((variant) => ({
      ...variant,
      currency: details.currency,
      // A color without its own pictures gets the neutral outline drawing.
      media: variant.media?.length > 0 ? variant.media : [fallbackMedia],
    })),
  });
  const byId = new Map(product.variants.map((variant) => [variant.id, variant]));
  const preferred = byId.get(product.defaultVariantId);
  const fallback = preferred?.available
    ? preferred
    : (product.variants.find((v) => v.available) ?? preferred ?? product.variants[0]);

  return Object.freeze({
    product,
    defaultVariant: fallback,
    getVariant: (id) => byId.get(id) ?? null,
    alternativesTo: (id) => product.variants.filter((variant) => variant.available && variant.id !== id),
  });
}
