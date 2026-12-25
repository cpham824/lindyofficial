// Builds the finished site into dist/. The new version is written next to the
// old one and swapped in only after it passes every check, so a mistake never
// leaves a broken preview behind.

import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { collectMedia, loadData } from './lib/data.mjs';
import { DIST, ROOT, SRC } from './lib/paths.mjs';
import { renderPage } from './lib/render.mjs';
import { verifyOutput } from './lib/verify.mjs';

const STYLES = ['tokens.css', 'base.css', 'layout.css', 'components.css'];

class BuildError extends Error {}

const listProblems = (title, problems) =>
  new BuildError(`${title}\n${problems.map((text) => `  - ${text}`).join('\n')}`);

// Another build may swap in its own copy at the same moment, for example when
// the preview is running and a check starts in a second terminal. Try again.
async function swapIn(work, out, triesLeft = 5) {
  await rm(out, { recursive: true, force: true });
  try {
    await rename(work, out);
  } catch (error) {
    if (triesLeft === 0 || !['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
    await swapIn(work, out, triesLeft - 1);
  }
}

// Removes work folders left by builds that were interrupted, never by ones
// that are still running.
async function clearLeftovers() {
  for (const name of await readdir(ROOT)) {
    const pid = Number(name.match(/^dist\.tmp-(\d+)$/)?.[1]);
    if (!pid) continue;
    try {
      process.kill(pid, 0);
    } catch {
      await rm(path.join(ROOT, name), { recursive: true, force: true });
    }
  }
}

export async function build({ out = DIST, ...override } = {}) {
  const { product, content, problems } = await loadData(override);
  if (problems.length > 0) throw listProblems('Please fix these entries in src/data:', problems);

  const work = `${out}.tmp-${process.pid}`;
  await rm(work, { recursive: true, force: true });
  try {
    const write = async (name, text) => {
      await mkdir(path.dirname(path.join(work, name)), { recursive: true });
      await writeFile(path.join(work, name), text);
    };
    const copy = async (name) => {
      await mkdir(path.dirname(path.join(work, name)), { recursive: true });
      await cp(path.join(SRC, name), path.join(work, name), { recursive: true });
    };

    const styles = await Promise.all(STYLES.map((name) => readFile(path.join(SRC, 'styles', name), 'utf8')));
    const themeColor = styles[0].match(/--color-page:\s*(#[0-9a-f]{6})/i)?.[1] ?? '#ffffff';
    const template = await readFile(path.join(SRC, 'index.html'), 'utf8');

    await write('index.html', renderPage({ template, product, content, themeColor }));
    await write('styles/main.css', styles.join('\n'));
    await copy('styles/noscript.css');
    await copy('scripts');
    await copy('assets/fonts');
    await copy('assets/icon.svg');
    // Only pictures the data uses are published, so unused drafts stay private.
    for (const file of collectMedia(product, content)) await copy(file);

    const result = await verifyOutput(work);
    if (result.problems.length > 0) throw listProblems('The built site has problems:', result.problems);

    await swapIn(work, out);
    return { out, files: result.files };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await clearLeftovers();
    const { out, files } = await build();
    console.log(`Built ${files.length} files into ${path.relative(process.cwd(), out) || out}`);
  } catch (error) {
    console.error(error instanceof BuildError ? `\n${error.message}\n` : error);
    process.exitCode = 1;
  }
}
