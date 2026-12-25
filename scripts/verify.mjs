// Checks the finished site in dist/.

import { DIST } from './lib/paths.mjs';
import { verifyOutput } from './lib/verify.mjs';

const { files, problems } = await verifyOutput(DIST);
if (problems.length > 0) {
  console.error(`\nThe built site has problems:\n${problems.map((text) => `  - ${text}`).join('\n')}\n`);
  process.exitCode = 1;
} else {
  console.log(`Output is valid: ${files.length} files, every reference resolves, nothing points outside the site`);
}
