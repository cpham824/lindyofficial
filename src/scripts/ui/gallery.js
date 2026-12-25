// Product pictures: swipe or arrows on a phone, thumbnails on a wide screen,
// and an enlarged view. Swiping uses normal browser scrolling.

import { galleryThumbs, gallerySlides, pictureNote } from '../markup.js';
import { createModal } from './modal.js';

const byData = (root, name) => root.querySelector(`[data-${name}]`);
const calmMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createGallery({ root, viewer, catalog, selection, enlargedView, fallbackFocus, onModalChange }) {
  const track = byData(root, 'track');
  const thumbs = byData(root, 'thumbs');
  const position = byData(root, 'position');
  const note = byData(root, 'note');
  const previous = byData(root, 'previous');
  const next = byData(root, 'next');
  const enlarge = byData(root, 'enlarge');
  const { fallbackMedia } = catalog.product;

  let media = [];
  let shown = [];
  let variant = null;
  let index = 0;

  const setText = (element, text) => {
    if (element.textContent !== text) element.textContent = text;
  };

  function update() {
    const many = media.length > 1;
    for (const element of [previous, next, position, thumbs]) element.hidden = !many;
    previous.setAttribute('aria-disabled', String(index === 0));
    next.setAttribute('aria-disabled', String(index === media.length - 1));
    setText(position, `${index + 1} of ${media.length}`);
    const text = pictureNote(shown[index], variant.name, fallbackMedia);
    setText(note, text);
    note.hidden = text === '';
    thumbs.querySelectorAll('[data-thumb]').forEach((button, i) => {
      if (i === index) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    if (viewer.open) updateViewer();
  }

  function show(target, { instant = false } = {}) {
    const goal = Math.min(media.length - 1, Math.max(0, target));
    index = goal;
    track.scrollTo({ left: goal * track.clientWidth, behavior: instant || calmMotion() ? 'instant' : 'smooth' });
    update();
  }

  function render(nextVariant, isFirst) {
    variant = nextVariant;
    media = variant.media;
    shown = [...media];
    index = 0;
    // The build already wrote the default color into the page. Keep it.
    const inPage = [...track.querySelectorAll('img')].map((image) => image.getAttribute('src'));
    const isSame = inPage.length === media.length && media.every((item, i) => item.src === inPage[i]);
    if (!isSame) {
      track.innerHTML = gallerySlides(media, { firstPriority: 'high' });
      thumbs.innerHTML = galleryThumbs(media);
    }
    if (!isSame || !isFirst) show(0, { instant: true });
    else update();
  }

  // A picture that fails to load is swapped for the neutral outline drawing.
  function repair(image) {
    const slides = [...track.querySelectorAll('img')];
    const at = slides.indexOf(image);
    if (at === -1 || image.dataset.repaired !== undefined) return;
    image.dataset.repaired = '';
    image.removeAttribute('srcset');
    image.removeAttribute('data-fit');
    image.src = fallbackMedia.src;
    image.alt = fallbackMedia.alt;
    shown[at] = fallbackMedia;
    update();
  }
  track.addEventListener('error', (event) => repair(event.target), { capture: true });
  thumbs.addEventListener(
    'error',
    (event) => {
      if (event.target.dataset.repaired !== undefined) return;
      event.target.dataset.repaired = '';
      event.target.removeAttribute('data-fit');
      event.target.src = fallbackMedia.src;
    },
    { capture: true },
  );
  // Catch a picture that failed before this script started.
  for (const image of track.querySelectorAll('img')) {
    if (image.complete && image.naturalWidth === 0 && image.loading !== 'lazy') queueMicrotask(() => repair(image));
  }

  let settling = 0;
  track.addEventListener(
    'scroll',
    () => {
      clearTimeout(settling);
      settling = setTimeout(() => {
        const at = Math.min(media.length - 1, Math.max(0, Math.round(track.scrollLeft / (track.clientWidth || 1))));
        if (at !== index) {
          index = at;
          update();
        }
      }, 80);
    },
    { passive: true },
  );
  new ResizeObserver(() => {
    if (Math.abs(track.scrollLeft - index * track.clientWidth) > 1) {
      track.scrollTo({ left: index * track.clientWidth, behavior: 'instant' });
    }
  }).observe(track);

  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  track.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    show(index + step);
  });
  thumbs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-thumb]');
    if (button) show(Number(button.dataset.thumb));
  });

  // Fetch the other pictures once the page is quiet, so a swipe never lands on a blank.
  const warmUp = () => track.querySelectorAll('img[loading="lazy"]').forEach((image) => (image.loading = 'eager'));
  const whenQuiet = window.requestIdleCallback ?? ((task) => setTimeout(task, 600));
  const warmUpSoon = () => whenQuiet(warmUp);
  if (document.readyState === 'complete') warmUpSoon();
  else window.addEventListener('load', warmUpSoon, { once: true });

  // --- Enlarged view -------------------------------------------------------
  const modal = createModal(viewer, { fallbackFocus, onChange: onModalChange });
  const big = viewer.querySelector('.viewer__image');
  const bigPrevious = byData(viewer, 'viewer-previous');
  const bigNext = byData(viewer, 'viewer-next');

  function updateViewer() {
    const item = shown[index];
    if (big.getAttribute('src') !== item.src) {
      big.src = item.src;
      big.width = item.width;
      big.height = item.height;
    }
    big.alt = item.alt;
    const text = pictureNote(item, variant.name, fallbackMedia);
    byData(viewer, 'viewer-title').textContent = `${variant.name}, ${item.label.toLowerCase()}`;
    byData(viewer, 'viewer-note').textContent = [text, media.length > 1 ? `${index + 1} of ${media.length}` : '']
      .filter(Boolean)
      .join(', ');
    bigPrevious.hidden = bigNext.hidden = media.length < 2;
    bigPrevious.setAttribute('aria-disabled', String(index === 0));
    bigNext.setAttribute('aria-disabled', String(index === media.length - 1));
  }

  if (enlargedView) {
    const openViewer = () => {
      updateViewer();
      modal.open(enlarge, byData(viewer, 'close'));
    };
    enlarge.addEventListener('click', openViewer);
    track.addEventListener('click', (event) => {
      if (event.target.closest('img')) openViewer();
    });
    root.dataset.zoomable = '';
    byData(viewer, 'close').addEventListener('click', modal.close);
    bigPrevious.addEventListener('click', () => show(index - 1, { instant: true }));
    bigNext.addEventListener('click', () => show(index + 1, { instant: true }));
    viewer.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step) show(index + step, { instant: true });
    });
  } else {
    enlarge.hidden = true;
  }

  selection.subscribe((state, reason) => {
    if (reason === 'start' || reason === 'variant') render(state.variant, reason === 'start');
    if (reason === 'variant') warmUpSoon();
  });
}
