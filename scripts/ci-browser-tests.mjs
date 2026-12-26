import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
mkdirSync('.ci-reports', { recursive: true });
const file = resolve('.ci-reports', 'browser.json'),
  npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', 'test:e2e', '--', '--forbid-only', '--reporter=line,json'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file },
});
if (result.status !== 0) throw Error('Browser tests failed');
const report = JSON.parse(readFileSync(file, 'utf8'));
const collect = (suite) => [
  ...(suite.specs ?? []).flatMap((s) => s.tests ?? []),
  ...(suite.suites ?? []).flatMap(collect),
];
const tests = report.suites.flatMap(collect);
if (
  tests.length < 3 ||
  tests.some(
    (t) =>
      t.expectedStatus !== 'passed' ||
      t.status !== 'expected' ||
      !t.results?.length ||
      t.results.some((r) => r.status !== 'passed'),
  )
)
  throw Error('Browser suite contains skipped, flaky, missing or failing tests');
console.log('Browser: ' + tests.length + ' tests passed; none skipped.');
