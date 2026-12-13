import { mkdtempSync, cpSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const sandbox = mkdtempSync(resolve('.privacy-test-'));
const marker = 'M11_CANARY';
try {
  const files = [
    'src',
    'config/christmas.example.json',
    'index.html',
    'package.json',
    'vite.config.ts',
    ...execFileSync('git', ['ls-files', 'public'], { encoding: 'utf8' }).trim().split(/\r?\n/),
  ];
  for (const path of files) cpSync(path, join(sandbox, path), { recursive: true });
  mkdirSync(join(sandbox, 'assets-private'));
  const card = JSON.parse(readFileSync('config/christmas.example.json'));
  writeFileSync(join(sandbox, 'config/christmas.local.json'), JSON.stringify({ ...card, recipient: marker }));
  writeFileSync(join(sandbox, 'assets-private/coco.glb'), marker);
  writeFileSync(join(sandbox, 'public/extra.png'), marker);
  writeFileSync(join(sandbox, '.env.production'), 'VITE_PRIVATE_COCO_URL=https://invalid.test/' + marker);
  for (const mode of ['production', 'private']) {
    execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--mode', mode], {
      cwd: sandbox,
      env: { ...process.env, VITE_PRIVATE_COCO_URL: 'https://invalid.test/' + marker },
    });
    const dir = join(sandbox, mode === 'private' ? 'dist-private' : 'dist');
    const hits = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(
      (f) => f.isFile() && readFileSync(join(f.parentPath, f.name)).includes(marker),
    );
    assert.equal(hits.length, mode === 'private' ? 2 : 0);
  }
  console.log('Synthetic isolation passed');
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
