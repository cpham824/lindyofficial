// Money is stored as a whole number of minor units (4900 means $49.00) and is
// only turned into text here, so every amount on the page is formatted alike.

export function createMoneyFormatter(locale, currency) {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits;
  return (minorUnits) => format.format(minorUnits / 10 ** digits);
}
