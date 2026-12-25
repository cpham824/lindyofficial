// Reads and checks the two data files. Used by the build and by `npm run validate`.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { findMediaProblems, findProductProblems } from '../../src/scripts/catalog.js';
import { CONTENT_FILE, PRODUCT_FILE, SRC } from './paths.mjs';

const isText = (value) => typeof value === 'string';
const isFilled = (value) => isText(value) && value.trim() !== '';

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new Error(`${path.basename(file)} can’t be read. Look for a missing comma or quote. ${error.message}`);
  }
}

// True only when every folder and letter case matches, because GitHub's Linux
// machines treat Photo.jpg and photo.jpg as different files.
export async function existsExactly(root, relative) {
  let folder = root;
  for (const part of relative.split('/')) {
    const names = await readdir(folder).catch(() => []);
    if (!names.includes(part)) return false;
    folder = path.join(folder, part);
  }
  return true;
}

export function collectMedia(product, content) {
  const entries = [
    product.fallbackMedia,
    ...product.variants.flatMap((variant) => variant.media ?? []),
    content.sections.story.show ? content.sections.story.media : null,
    content.sections.lifestyle.show ? content.sections.lifestyle.media : null,
  ].filter(Boolean);
  const files = entries.flatMap((media) => [media.src, ...(media.sizes ?? []).map((size) => size.src)]);
  if (content.brand.logo) files.push(content.brand.logo.src);
  return [...new Set(files)];
}

export function findContentProblems(content) {
  const problems = [];
  const needText = (value, name) => {
    if (!isFilled(value)) problems.push(`${name} needs some text`);
  };
  try {
    new Intl.NumberFormat(content.locale);
    if (!isFilled(content.locale)) throw new Error();
  } catch {
    problems.push('locale must be a language code such as en-US');
  }
  needText(content.brand?.name, 'brand.name');
  const logo = content.brand?.logo;
  if (logo && !(isFilled(logo.src) && logo.width > 0 && logo.height > 0)) {
    problems.push('brand.logo needs src, width and height, or null for the text wordmark');
  }
  needText(content.meta?.title, 'meta.title');
  needText(content.meta?.description, 'meta.description');
  needText(content.notices?.purchase, 'notices.purchase');
  needText(content.notices?.checkout, 'notices.checkout');
  for (const name of ['stickyAddToCart', 'enlargedView']) {
    if (typeof content.features?.[name] !== 'boolean') problems.push(`features.${name} must be true or false`);
  }
  for (const name of ['shipping', 'returns']) {
    if (!isText(content.policies?.[name])) problems.push(`policies.${name} must be text, or "" to hide it`);
  }
  if (typeof content.campaignLine?.show !== 'boolean') problems.push('campaignLine.show must be true or false');
  if (content.campaignLine?.show) needText(content.campaignLine.text, 'campaignLine.text');

  for (const name of ['story', 'lifestyle', 'questions', 'closing']) {
    const section = content.sections?.[name];
    if (typeof section?.show !== 'boolean') {
      problems.push(`sections.${name}.show must be true or false`);
      continue;
    }
    if (!section.show || name === 'closing') continue;
    needText(section.heading, `sections.${name}.heading`);
    if (name === 'questions') {
      if (!Array.isArray(section.items)) problems.push('sections.questions.items must be a list');
      else {
        section.items.forEach((item, i) => {
          needText(item?.question, `sections.questions.items[${i}].question`);
          if (!isText(item?.answer))
            problems.push(`sections.questions.items[${i}].answer must be text, or "" to hide it`);
        });
      }
    } else {
      needText(section.body, `sections.${name}.body`);
      problems.push(...findMediaProblems(section.media, `sections.${name}.media`));
    }
  }
  if (!Array.isArray(content.footer?.links)) problems.push('footer.links must be a list, or [] for none');
  else {
    content.footer.links.forEach((link, i) => {
      needText(link?.label, `footer.links[${i}].label`);
      if (!/^#[\w-]+$/.test(link?.href ?? ''))
        problems.push(`footer.links[${i}].href must point to a part of this page, such as #product`);
    });
  }
  return problems;
}

// Tests can pass their own product or content instead of the real files.
export async function loadData(override = {}) {
  const product = override.product ?? (await readJson(PRODUCT_FILE));
  const content = override.content ?? (await readJson(CONTENT_FILE));
  const problems = [
    ...findProductProblems(product).map((text) => `product.json: ${text}`),
    ...findContentProblems(content).map((text) => `content.json: ${text}`),
  ];
  if (problems.length === 0) {
    for (const file of collectMedia(product, content)) {
      if (!(await existsExactly(SRC, file))) {
        problems.push(`${file} is listed in the data but there is no file with exactly that name in src/`);
      }
    }
  }
  return { product, content, problems };
}
