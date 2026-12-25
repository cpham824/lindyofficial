// Runs the real preview command on a copy of the project, so edits made here
// never touch your files.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { ROOT } from '../scripts/lib/paths.mjs';

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function waitFor(what, check) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`Waited too long for: ${what}`);
}

test('the preview rebuilds after every kind of save and survives a mistake', async (t) => {
  const copy = await mkdtemp(path.join(tmpdir(), 'lindy-preview-'));
  for (const name of ['src', 'scripts', 'package.json']) {
    await cp(path.join(ROOT, name), path.join(copy, name), { recursive: true });
  }
  const port = await freePort();
  const preview = spawn(process.execPath, ['scripts/dev.mjs'], { cwd: copy, env: { ...process.env, PORT: port } });
  let output = '';
  preview.stdout.on('data', (text) => (output += text));
  preview.stderr.on('data', (text) => (output += text));
  const stopped = new Promise((resolve) => preview.on('exit', resolve));
  t.after(async () => {
    preview.kill('SIGKILL');
    await stopped;
    await rm(copy, { recursive: true, force: true });
  });

  const get = (address) => fetch(`http://127.0.0.1:${port}${address}`);
  const page = async () => (await get('/')).text();
  const shows = (text) => async () => (await page()).includes(text);
  const file = path.join(copy, 'src/data/product.json');
  const original = await readFile(file, 'utf8');
  const { title } = JSON.parse(original);
  const renamed = (name) => original.replace(JSON.stringify(title), JSON.stringify(name));
  // Many editors, and Git, save by putting a new file in place of the old one.
  const replaceFile = async (text) => {
    await writeFile(`${file}.new`, text);
    await rename(`${file}.new`, file);
  };

  await waitFor('the first page', shows(title));

  await replaceFile(renamed('First edit'));
  await waitFor('an edit saved by replacing the file', shows('First edit'));
  await replaceFile(renamed('Second edit'));
  await waitFor('a second edit saved the same way', shows('Second edit'));
  await writeFile(file, renamed('Third edit'));
  await waitFor('an edit written into the file', shows('Third edit'));

  await writeFile(file, original.replace(/"priceMinor": \d+/, '"priceMinor": "49.00"'));
  await waitFor('a message about the wrong price', async () => /priceMinor/.test(output));
  await waitFor('the note about the last version', async () => /last working version/.test(output));
  assert.ok((await page()).includes('Third edit'), 'the last working version stays up');

  await writeFile(file, original);
  await waitFor('the repaired page', shows(title));

  // A folder added while the preview runs is watched too.
  await mkdir(path.join(copy, 'src/assets/photos'));
  await waitFor('a rebuild after adding a folder', shows(title));

  for (const address of ['/package.json', '/.git/HEAD', '/src/data/product.json', '/..%2fpackage.json']) {
    assert.equal((await get(address)).status, 404, address);
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/`, { method: 'POST' })).status, 405);

  preview.kill('SIGINT');
  assert.equal(await stopped, 0, 'Ctrl+C stops it cleanly');
});
