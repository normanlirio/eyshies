import { defineConfig, devices } from '@playwright/test';
import { envConfig } from './src/config/environment.config';

const config = envConfig.getConfig();

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 4 : 6,
  globalSetup: './src/config/global-setup.ts',
  globalTeardown: './src/config/global-teardown.ts',
  expect:{
    timeout: 30000
  },
  // In CI, each matrix job emits a `blob` report (binary, mergeable). A
  // dedicated `merge-reports` job then combines all blobs into one consolidated
  // HTML report so the Actions UI shows a single `playwright-report` artifact.
  // Locally we keep the HTML + Allure reporters for convenience.
  reporter: process.env.CI
    ? [
        ['list'],
        ['blob', { outputFile: process.env.BLOB_OUTPUT_FILE ?? 'report.zip' }],
        ['json', { outputFile: 'results.json' }],
      ] as any
    : [
        ['list'],
        ['allure-playwright', {
          outputFolder: 'allure-results',
          suiteTitle: true,
          environmentInfo: {
            Environment: process.env.ENVIRONMENT || 'staging',
            Browser: 'Chromium',
            Platform: process.platform
          }
        }],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
      ] as any,
  use: {
    baseURL: config.baseUrl,
    headless: config.headless,
    trace: config.trace,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: config.timeout,
    navigationTimeout: process.env.CI ? config.timeout * 2 : config.timeout,
    viewport: {
      width: config.viewport.width,
      height: config.viewport.height,
    },
    launchOptions: {
      slowMo: config.slowMo,
    },
    permissions: ['clipboard-read', 'clipboard-write'],
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },

    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },

    // {
    //   name: 'mobile-chrome',
    //   use: { ...devices['Pixel 5'] },
    // },

    // {
    //   name: 'mobile-safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    // {
    //   name: 'tablet',
    //   use: { ...devices['iPad Pro'] },
    // },
  ],

  outputDir: 'test-results/',
  timeout: process.env.CI ? config.timeout * 6 : config.timeout * 3,
});
