const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  testMatch: 'qnexusai-composer.spec.cjs',
  fullyParallel: true,
  reporter: 'list',
  use: { browserName: 'chromium', headless: true },
  projects: [
    { name: 'pc-1440x900-esm-sh-blocked', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-390x844', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }
  ],
  webServer: {
    command: 'cd ../.. && python3 -m http.server 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000
  }
});
