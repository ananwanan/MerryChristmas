import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  // SwiftShader uses the runner's CPU for WebGL rendering.
  workers: process.env.CI ? 1 : 2,
  retries: process.env.CI ? 1 : 0,
  timeout: process.env.CI ? 60000 : 30000,
  expect: { timeout: process.env.CI ? 15000 : 5000 },
  globalSetup: './tests/preview.ts',
  use: {
    baseURL: 'http://127.0.0.1:' + (process.env.PLAYWRIGHT_PREVIEW_PORT ?? '4180'),
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
});
