import { defineConfig } from 'vite';

import { existsSync, readFileSync, statSync } from 'node:fs';
import { parseCard, maxBytes } from './src/personalization/schema.ts';

function readCard() {
  const path = 'config/christmas.local.json';
  if (statSync(path).size > maxBytes) throw Error('Card exceeds the size limit');
  const input = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
  return JSON.stringify(parseCard(input));
}

const assets = [
  ...'coco-soft coco explore forest gift-close gift-open greeting hearth lights purr ribbon score star ui wind'
    .split(' ')
    .map((id) => 'audio/' + id + '.mp3'),
  'models/coco-low.glb',
  'models/coco.glb',
];

export default defineConfig(({ mode, command }) => {
  const personal = command === 'build' && mode === 'private';
  const model = personal && existsSync('assets-private/coco.glb');
  const local = personal && existsSync('config/christmas.local.json');
  return {
    envDir: false,
    envPrefix: 'MERRY_PUBLIC_',
    publicDir: command === 'build' ? false : 'public',
    server: {
      fs: {
        deny: [
          '.env*',
          '*.{crt,pem}',
          '**/.git/**',
          '**/assets-private/**',
          '**/config/*.local.json',
          '**/dist-private/**',
          '**/output/private/**',
        ],
      },
    },
    define: {
      'import.meta.env.COCO_OVERRIDE': model ? JSON.stringify('./models/custom.glb') : 'undefined',
      'import.meta.env.CARD_DATA': local ? JSON.stringify(readCard()) : 'undefined',
    },
    plugins: [
      {
        name: 'christmas-distribution',
        apply: 'build',
        generateBundle() {
          for (const fileName of assets)
            this.emitFile({ type: 'asset', fileName, source: readFileSync('public/' + fileName) });
          if (model)
            this.emitFile({
              type: 'asset',
              fileName: 'models/custom.glb',
              source: readFileSync('assets-private/coco.glb'),
            });
        },
      },
    ],
    base: './',
    build: {
      outDir: personal ? 'dist-private' : 'dist',
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/ },
              { name: 'three-webgl', test: /[\\/]three[\\/]build[\\/]three\.module\.js$/ },
            ],
          },
        },
      },
    },
  };
});
