// Turns the product and content data into the finished index.html.

import { createCatalog } from '../../src/scripts/catalog.js';
import {
  colorOption,
  escapeHtml,
  galleryThumbs,
  gallerySlides,
  icons,
  picture,
  pictureNote,
  stepper,
} from '../../src/scripts/markup.js';
import { createMoneyFormatter } from '../../src/scripts/money.js';
import { startQuantity } from '../../src/scripts/quantity.js';
import { fillTemplate } from './template.mjs';

// Text for a <script> element must not contain anything that could end it.
const scriptJson = (value) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028|\u2029/g, '');

const listOf = (names) => new Intl.ListFormat('en-US', { type: 'conjunction' }).format(names);

const questionRow = ({ question, answer }) =>
  `<details class="question"><summary>${escapeHtml(question)}${icons.next}</summary><p>${escapeHtml(answer)}</p></details>`;

export function renderPage({ template, product, content, themeColor }) {
  const catalog = createCatalog(product);
  const variant = catalog.defaultVariant;
  const { variants, quantityRules, fallbackMedia } = catalog.product;
  const { story, lifestyle, questions, closing } = content.sections;
  const money = createMoneyFormatter(content.locale, catalog.product.currency);

  const hasChoices = variants.length > 1;
  const note = pictureNote(variant.media[0], variant.name, fallbackMedia);
  const hiddenUnless = (condition) => (condition ? '' : ' hidden');
  const rows = [
    ...(questions.items ?? []),
    { question: 'Shipping', answer: content.policies.shipping },
    { question: 'Returns', answer: content.policies.returns },
  ].filter((item) => item.answer.trim() !== '');
  const { logo, name } = content.brand;

  return fillTemplate(template, {
    ...content,
    product: { priceNote: '', ...catalog.product },
    variant,
    lang: content.locale,
    themeColor,
    icons,
    wordmark: logo
      ? `<img src="${escapeHtml(logo.src)}" alt="${escapeHtml(name)}" width="${logo.width}" height="${logo.height}">`
      : escapeHtml(name),

    slides: gallerySlides(variant.media),
    thumbs: galleryThumbs(variant.media, { waiting: true }),
    pictureCount: variant.media.length,
    manyHidden: hiddenUnless(variant.media.length > 1),
    note,
    noteHidden: hiddenUnless(note !== ''),

    viewerPicture: picture({ ...variant.media[0], fit: 'contain', sizes: undefined }, { className: 'viewer__image' }),

    price: money(variant.priceMinor),
    hasChoices,
    colorOptions: variants.map((item) => colorOption(item, { selected: item === variant, waiting: true })).join(''),
    quantityStepper: stepper({
      id: 'quantity',
      value: startQuantity(quantityRules),
      rules: quantityRules,
      waiting: true,
    }),
    colorSentence: hasChoices ? `Sample colors are ${listOf(variants.map((item) => item.name))}.` : '',

    story: story.show,
    storyPicture: story.show ? picture(story.media, { display: '(min-width: 56rem) 35rem, 100vw' }) : '',
    storyCaption: story.show
      ? [story.media.kind === 'illustration' && 'Illustration', story.media.label]
          .filter(Boolean)
          .join(', ')
          .replace(', S', ', s')
      : '',
    lifestyle: lifestyle.show,
    lifestylePicture: lifestyle.show ? picture(lifestyle.media, { display: '100vw' }) : '',
    questions: questions.show && rows.length > 0,
    questionRows: rows.map(questionRow).join(''),
    closing: closing.show,
    campaign: content.campaignLine.show,
    closingLink: hasChoices ? 'Choose your color' : 'Back to the product',
    footerLinks:
      content.footer.links.length > 0
        ? `<ul role="list">${content.footer.links.map((link) => `<li><a class="text-link" href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`).join('')}</ul>`
        : '',

    pageData: scriptJson({
      product,
      settings: { locale: content.locale, ...content.features },
    }),
  });
}
