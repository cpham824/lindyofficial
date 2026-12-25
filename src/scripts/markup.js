// Small pieces of HTML used in two places: the build writes them into the page,
// and the browser uses the same functions when a choice changes. Keeping them
// here means the first paint and the live page can never drift apart.
//
// Every value from the data files goes through escapeHtml.

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);

const icon = (path, size = 20) =>
  `<svg class="icon" viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const icons = {
  minus: icon('M4.5 10h11'),
  plus: icon('M4.5 10h11M10 4.5v11'),
  previous: icon('M12.5 4.5 7 10l5.5 5.5'),
  next: icon('M7.5 4.5 13 10l-5.5 5.5'),
  close: icon('m5 5 10 10M15 5 5 15'),
  enlarge: icon('M12 4h4v4M8 16H4v-4M16 4l-5 5M4 16l5-5'),
};

// One <img>. `sizes` in the data becomes srcset, so a phone gets a smaller photo.
export function picture(media, { className = '', priority = 'lazy', display = '100vw', decorative = false } = {}) {
  const attributes = [
    className && `class="${className}"`,
    `src="${escapeHtml(media.src)}"`,
    media.sizes?.length > 0 &&
      `srcset="${escapeHtml(media.sizes.map((size) => `${size.src} ${size.width}w`).join(', '))}" sizes="${display}"`,
    `alt="${decorative ? '' : escapeHtml(media.alt)}"`,
    `width="${media.width}" height="${media.height}"`,
    media.fit === 'cover' && 'data-fit="cover"',
    priority === 'high' ? 'fetchpriority="high"' : priority === 'lazy' && 'loading="lazy"',
    'decoding="async"',
  ];
  return `<img ${attributes.filter(Boolean).join(' ')}>`;
}

const GALLERY_DISPLAY = '(min-width: 56rem) 38rem, 100vw';

export const gallerySlides = (media, { firstPriority = 'high' } = {}) =>
  media
    .map(
      (item, index) =>
        `<li class="gallery__slide">${picture(item, {
          className: 'gallery__image',
          priority: index === 0 ? firstPriority : 'lazy',
          display: GALLERY_DISPLAY,
        })}</li>`,
    )
    .join('');

export const galleryThumbs = (media, { waiting = false } = {}) =>
  media
    .map(
      (item, index) =>
        `<li><button type="button" class="thumb" data-thumb="${index}" aria-label="Show picture ${index + 1} of ${media.length}: ${escapeHtml(item.label)}"${index === 0 ? ' aria-current="true"' : ''}${waiting ? ' data-wait disabled' : ''}>${picture(item, { decorative: true, display: '6rem' })}</button></li>`,
    )
    .join('');

export function pictureNote(media, variantName, fallbackMedia) {
  if (media.src === fallbackMedia.src) return `Outline drawing. No picture in ${variantName} yet.`;
  return media.kind === 'illustration' ? 'Illustration' : '';
}

// A color choice, drawn as a tiny ring instead of a plain dot.
export function colorOption(variant, { selected, waiting = false }) {
  const mark = variant.swatch
    ? `<svg class="swatch__ring" viewBox="0 0 36 28" width="36" height="28" aria-hidden="true" focusable="false"><rect x="4.5" y="4.5" width="27" height="19" rx="8.5" fill="none" stroke="${escapeHtml(variant.swatch)}" stroke-width="7"/></svg>`
    : `<span class="swatch__text" aria-hidden="true">${escapeHtml(variant.name)}</span>`;
  const label = variant.available ? variant.name : `${variant.name}, unavailable`;
  return (
    `<label class="swatch" title="${escapeHtml(label)}"${variant.available ? '' : ' data-unavailable'}>` +
    `<input class="swatch__input" type="radio" name="variant" value="${escapeHtml(variant.id)}" aria-label="${escapeHtml(label)}"${selected ? ' checked' : ''}${waiting ? ' data-wait disabled' : ''}>` +
    `<span class="swatch__face">${mark}</span></label>`
  );
}

export function stepper({ id, label, value, rules, waiting = false }) {
  const wait = waiting ? ' data-wait disabled' : '';
  const suffix = label ? `, ${escapeHtml(label)}` : '';
  return (
    `<div class="stepper" data-stepper>` +
    `<button type="button" class="stepper__button" data-step="-1" aria-label="Decrease quantity${suffix}"${wait}>${icons.minus}</button>` +
    `<input class="stepper__input" id="${escapeHtml(id)}" type="text" inputmode="numeric" autocomplete="off" maxlength="6" value="${value}"${label ? ` aria-label="Quantity${suffix}"` : ''} data-min="${rules.min}" data-max="${rules.max}"${wait}>` +
    `<button type="button" class="stepper__button" data-step="1" aria-label="Increase quantity${suffix}"${wait}>${icons.plus}</button>` +
    `</div>`
  );
}

export function cartLine(line) {
  const name = escapeHtml(line.variantName);
  const id = escapeHtml(line.lineId);
  return (
    `<li class="line" data-line="${id}">` +
    `<div class="line__media">${picture(line.media, { display: '6rem', priority: 'auto' })}</div>` +
    `<div class="line__name"><p class="line__title">${escapeHtml(line.title)}</p><p class="line__color">${name}</p></div>` +
    `<p class="line__price"><span class="visually-hidden">Price: </span><span data-line-price></span></p>` +
    `<div class="line__controls">${stepper({ id: `quantity-${line.lineId}`, label: line.variantName, value: line.quantity, rules: line.quantityRules })}` +
    `<button type="button" class="text-button" data-remove>Remove<span class="visually-hidden"> ${name}</span></button></div>` +
    `<p class="message" id="message-${id}" data-line-message role="alert"></p>` +
    `</li>`
  );
}
