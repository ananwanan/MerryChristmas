import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 2,
  globalSetup: './tests/preview.ts',
  use: {
    baseURL: 'http://127.0.0.1:4180',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
});
