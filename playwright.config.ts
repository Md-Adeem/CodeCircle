import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';
if (!process.env.TEST_MONGODB_URI)
  throw new Error(
    'Set TEST_MONGODB_URI to a disposable replica set, never production. Stop existing local servers before running E2E.',
  );
process.env.E2E_FIXTURE_SECRET ??= randomUUID();
const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
if (process.env.CI && chromiumExecutable) throw new Error('CI must use Playwright-managed Chromium');
const pilot = process.env.CC_PILOT_E2E === '1';
const split = process.env.CC_SPLIT_E2E === '1';
if (split && pilot) throw Error('Select one layout for each browser run');
const frontend = split ? 'http://localhost:4173' : 'http://localhost:5173';
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 120000,
  retries: 0,
  use: {
    actionTimeout: 15000,
    baseURL: pilot ? 'http://127.0.0.1:5000' : frontend,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    ...(chromiumExecutable ? { launchOptions: { executablePath: chromiumExecutable } } : {}),
  },
  webServer: [
    {
      command: 'npm run e2e:fixture -w @codecircle/server',
      url: 'http://127.0.0.1:5000/api/v1/ready',
      reuseExistingServer: false,
      timeout: 60000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10000 },
    },
    ...(pilot
      ? []
      : [
          {
            command: split ? 'npm run preview -w @codecircle/client' : 'npm run dev -w @codecircle/client',
            url: frontend,
            reuseExistingServer: false,
            timeout: 60000,
          },
        ]),
  ],
});
