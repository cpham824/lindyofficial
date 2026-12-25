// Checks src/data/product.json and src/data/content.json without building.

import { loadData } from './lib/data.mjs';

try {
  const { product, content, problems } = await loadData();
  if (problems.length > 0) {
    console.error(`\nPlease fix these entries in src/data:\n${problems.map((text) => `  - ${text}`).join('\n')}\n`);
    process.exitCode = 1;
  } else {
    const hidden = content.sections.questions.items.filter((item) => item.answer.trim() === '').length;
    console.log(
      `Data is valid: ${product.variants.length} color(s), ${hidden} unanswered question(s) hidden from the page`,
    );
  }
} catch (error) {
  console.error(`\n${error.message}\n`);
  process.exitCode = 1;
}
