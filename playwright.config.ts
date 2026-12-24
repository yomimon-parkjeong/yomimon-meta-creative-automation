import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:3912',
    launchOptions: { executablePath: process.env.PW_CHROMIUM_EXECUTABLE_PATH || undefined },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 3912 --strictPort',
    url: 'http://127.0.0.1:3912',
    reuseExistingServer: !process.env.CI,
  },
});
