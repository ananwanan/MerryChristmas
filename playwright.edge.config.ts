import base from './playwright.config';

// Optional desktop comparison. CI continues using the default SwiftShader profile.
export default {
  ...base,
  workers: 1,
  retries: 0,
  use: { ...base.use, channel: 'msedge', launchOptions: { args: ['--use-angle=d3d11'] } },
};
