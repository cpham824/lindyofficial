// Reads and writes the ?variant= part of the address. Everything else in the
// address, including other parameters and the #anchor, is left alone.

const PARAM = 'variant';

export function requestedVariantId(address) {
  return new URL(address).searchParams.get(PARAM);
}

export function addressFor(address, variantId) {
  const url = new URL(address);
  if (variantId === null) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, variantId);
  return url.href;
}

// Decides what to show for an address. An unavailable color is still a valid
// request. An unknown one falls back to the default.
export function resolveVariant(catalog, address) {
  const requested = requestedVariantId(address);
  if (requested === null) return { variant: catalog.defaultVariant, status: 'default' };
  const variant = catalog.getVariant(requested);
  return variant ? { variant, status: 'found' } : { variant: catalog.defaultVariant, status: 'unknown' };
}
