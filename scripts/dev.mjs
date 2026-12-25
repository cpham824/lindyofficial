// Builds the site, serves it on port 3000 and rebuilds when a file in src/ is
// saved. Refresh the browser to see the change. Press Ctrl+C to stop.

import { spawn } from 'node:child_process';
import { readdirSync, watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { DIST, SRC } from './lib/paths.mjs';
import { createPreviewServer } from './lib/server.mjs';

const PORT = Number(process.env.PORT ?? 3000);
const BUILD = fileURLToPath(new URL('./build.mjs', import.meta.url));

// A fresh process each time, so edited scripts are read again.
const build = () =>
  new Promise((resolve) => {
    spawn(process.execPath, [BUILD], { stdio: 'inherit' }).on('close', (code) => resolve(code === 0));
  });

if (!(await build())) process.exit(1);

const server = createPreviewServer(DIST);
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `\nPort ${PORT} is already in use. The preview may be running in another terminal. Stop that one with Ctrl+C, then try again.\n`
      : error,
  );
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `\nLindy preview: http://localhost:${PORT}\nSave a file in src/, then refresh the browser. Press Ctrl+C to stop.\n`,
  );
});

let timer = null;
let running = false;
let again = false;
async function rebuild() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  if (!(await build()))
    console.log('The last working version is still showing. Fix the problem above and save again.\n');
  running = false;
  if (again) {
    again = false;
    rebuild();
  }
}

// Each folder gets its own watcher. Watching all of src/ at once loses track of
// a file on Linux when an editor or Git replaces it instead of writing into it.
const watchers = new Map();
function watchFolders() {
  const folders = readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(entry.parentPath, entry.name));
  for (const [folder, watcher] of watchers) {
    if (folder === SRC || folders.includes(folder)) continue;
    watcher.close();
    watchers.delete(folder);
  }
  for (const folder of [SRC, ...folders]) {
    if (!watchers.has(folder))
      watchers.set(
        folder,
        watch(folder, onChange).on('error', () => {}),
      );
  }
}
function onChange() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    watchFolders();
    rebuild();
  }, 120);
}
watchFolders();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\nPreview stopped.');
    process.exit(0);
  });
}
