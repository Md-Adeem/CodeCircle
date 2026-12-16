import {defineConfig,devices} from '@playwright/test';
import {randomUUID} from 'node:crypto';
if(!process.env.TEST_MONGODB_URI)throw new Error('Set TEST_MONGODB_URI to a disposable replica set, never production. Stop existing local servers before running E2E.');
process.env.E2E_FIXTURE_SECRET??=randomUUID();
export default defineConfig({testDir:'./e2e',workers:1,timeout:120000,retries:0,use:{baseURL:'http://localhost:5173',trace:'retain-on-failure',...devices['Desktop Chrome']},webServer:[{command:'npm run e2e:fixture -w @codecircle/server',url:'http://127.0.0.1:5000/api/v1/ready',reuseExistingServer:false,timeout:60000,gracefulShutdown:{signal:'SIGTERM',timeout:10000}},{command:'npm run dev -w @codecircle/client',url:'http://localhost:5173',reuseExistingServer:false,timeout:60000}]});
