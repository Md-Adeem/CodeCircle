import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
if (!process.env.TEST_MONGODB_URI || process.env.RUN_PILOT_LOAD !== '1')
  throw Error('CI requires isolated TEST_MONGODB_URI and RUN_PILOT_LOAD=1');
mkdirSync('.ci-reports', { recursive: true });
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
for (const workspace of ['server', 'client']) {
  const filename = resolve('.ci-reports', workspace + '.json');
  const result = spawnSync(
    npm,
    [
      'run',
      'test',
      '-w',
      '@codecircle/' + workspace,
      '--',
      '--reporter=default',
      '--reporter=json',
      '--outputFile=' + filename,
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (result.status !== 0) throw Error(workspace + ' tests failed');
  const report = JSON.parse(readFileSync(filename, 'utf8'));
  const tests = report.testResults.flatMap((r) => r.assertionResults);
  if (
    !tests.length ||
    tests.some((t) => t.status !== 'passed') ||
    report.numPendingTests ||
    report.numTodoTests ||
    report.numFailedTests
  )
    throw Error(workspace + ' suite has skipped, pending or failing tests');
  if (workspace === 'server')
    for (const name of [
      'arena',
      'auth',
      'content',
      'free-files',
      'game',
      'launch',
      'pilot',
      'resend',
      'rewards',
      'security',
    ]) {
      if (
        !report.testResults.some(
          (r) => r.name.endsWith(name + '.mongo.test.ts') && r.assertionResults.length > 0,
        )
      )
        throw Error('Missing required MongoDB suite: ' + name);
    }
  console.log(workspace + ': ' + tests.length + ' tests passed; none skipped.');
}
