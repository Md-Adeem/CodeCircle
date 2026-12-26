// Run from an operator machine. The database URI is supplied to mongodump
// via a private config file. Plain archives never pass through a shell or disk.
import { spawn } from 'node:child_process';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { open, mkdtemp, stat, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const source = 'codecircle_prod';
function check(ok) {
  if (!ok) throw Error('Invalid operator configuration');
}
async function outside(path) {
  check(path && isAbsolute(path));
  const actual = await realpath(path),
    rel = relative(root, actual);
  check(rel.startsWith('..' + sep) || isAbsolute(rel));
  return actual;
}
function child(command, args, input, output) {
  const p = spawn(command, args, { stdio: [input, output, 'ignore'], shell: false, windowsHide: true });
  const done = new Promise((ok, fail) => {
    p.once('error', fail);
    p.once('close', (code) => (code === 0 ? ok() : fail(Error('Tool failed'))));
  });
  return { p, done };
}
async function transfer(sourceCommand, targetCommand, output) {
  const a = child(...sourceCommand, 'ignore', 'pipe');
  const b = child(...targetCommand, 'pipe', output ? 'pipe' : 'ignore');
  try {
    await Promise.all([
      a.done,
      b.done,
      pipeline(a.p.stdout, b.p.stdin),
      ...(output ? [pipeline(b.p.stdout, createWriteStream(output, { mode: 0o600, flags: 'wx' }))] : []),
    ]);
  } catch (err) {
    a.p.kill();
    b.p.kill();
    await Promise.allSettled([a.done, b.done]);
    throw err;
  }
}
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function backup() {
  const { CC_BACKUP_CONFIG, CC_BACKUP_DIR, CC_AGE_RECIPIENT, CC_WRITES_PAUSED, CC_BACKUP_HOST } = process.env;
  check(CC_WRITES_PAUSED === 'yes' && /^age1[a-z0-9]{58}$/.test(CC_AGE_RECIPIENT ?? ''));
  const config = await outside(CC_BACKUP_CONFIG),
    dest = await outside(CC_BACKUP_DIR);
  check((await stat(dest)).isDirectory());
  // Inspect and read one open file, even if another process replaces the path.
  const handle = await open(config, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  let json;
  try {
    const info = await handle.stat();
    check(info.isFile() && info.size <= 65536);
    check(process.platform === 'win32' || (info.uid === process.getuid() && (info.mode & 0o077) === 0));
    json = JSON.parse(await handle.readFile('utf8'));
  } finally {
    await handle.close();
  }
  check(Object.keys(json).join(',') === 'uri' && typeof json.uri === 'string');
  const db = new URL(json.uri);
  check(db.pathname === '/' + source && db.hostname === CC_BACKUP_HOST && !db.hash);
  if (db.protocol === 'mongodb+srv:') {
    check(db.username && db.password && /\.mongodb\.net$/.test(db.hostname));
    for (const [k, v] of db.searchParams) {
      check(['retrywrites', 'appname', 'authsource', 'tls', 'w', 'readpreference'].includes(k.toLowerCase()));
      if (k.toLowerCase() === 'tls') check(v === 'true');
      if (k.toLowerCase() === 'readpreference') check(v === 'primary');
    }
  } else check(/^mongodb:\/\/127\.0\.0\.1:\d+\/codecircle_prod\?replicaSet=rs0$/.test(json.uri));
  const file = join(
    dest,
    'codecircle-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID() + '.archive.age',
  );
  const temp = file + '.partial';
  try {
    // mongodump accepts a path. Give it only the validated URI in a new
    // private directory beside the operator's owner-only config.
    const dir = await mkdtemp(join(dirname(config), '.cc-dump-'));
    try {
      const snapshot = join(dir, 'config.json');
      await writeFile(snapshot, JSON.stringify({ uri: json.uri }), { mode: 0o600, flag: 'wx' });
      await transfer(
        ['mongodump', ['--config=' + snapshot, '--db=' + source, '--archive', '--gzip', '--quiet']],
        ['age', ['--encrypt', '--recipient', CC_AGE_RECIPIENT]],
        temp,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    check((await stat(temp)).size > 0);
    const sum = await digest(temp);
    await writeFile(file + '.sha256', sum + '\n', { mode: 0o600, flag: 'wx' });
    await rename(temp, file);
    console.log('Encrypted archive and checksum written', file);
  } finally {
    await rm(temp, { force: true });
  }
}
async function verifyData(db) {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  for (const name of [
    'users',
    'cointransactions',
    'xpevents',
    'quizzes',
    'quizattempts',
    'redemptions',
    'entitlements',
    'rewards',
    'pilotfiles',
    'pilotusages',
  ])
    check(names.includes(name));
  const users = db.collection('users');
  await db.collection('sessions').deleteMany({});
  await users.updateMany(
    {},
    {
      $inc: { authVersion: 1 },
      $unset: {
        resetHash: 1,
        resetExpiresAt: 1,
        resetSentAt: 1,
        verificationHash: 1,
        verificationExpiresAt: 1,
        verificationSentAt: 1,
      },
    },
  );
  for (const [field, events] of [
    ['coins', 'cointransactions'],
    ['xp', 'xpevents'],
  ]) {
    const mismatch = await users
      .aggregate([
        { $lookup: { from: events, localField: '_id', foreignField: 'userId', as: 'entries' } },
        {
          $match: {
            $expr: {
              $or: [
                { $lt: ['$' + field, 0] },
                { $ne: [{ $ifNull: ['$' + field, 0] }, { $sum: '$entries.amount' }] },
              ],
            },
          },
        },
        { $limit: 1 },
      ])
      .hasNext();
    check(!mismatch);
  }
  let bytes = 0,
    files = 0;
  const blobs = db.collection('pilotfiles');
  for await (const item of db.collection('rewards').find({ 'resource.key': { $exists: true } })) {
    const meta = item.resource,
      blob = await blobs.findOne({ _id: meta.key });
    check(blob?.data);
    const data = Buffer.from(blob.data.value());
    check(data.length === meta.bytes && createHash('sha256').update(data).digest('hex') === meta.sha256);
    bytes += data.length;
    files++;
  }
  check((await blobs.countDocuments()) === files);
  check((await db.collection('pilotusages').findOne({ _id: 'files' }))?.bytes === bytes);
  return {
    users: await users.countDocuments(),
    attempts: await db.collection('quizattempts').countDocuments(),
    files,
    bytes,
  };
}
async function drill() {
  const file = await outside(process.argv[3]),
    port = process.env.CC_DRILL_PORT;
  check(file.endsWith('.archive.age') && /^\d{2,5}$/.test(port ?? '') && Number(port) <= 65535);
  check((await digest(file)) === (await readFile(file + '.sha256', 'utf8')).trim());
  const identity = await outside(process.env.CC_AGE_IDENTITY);
  check(process.platform === 'win32' || ((await stat(identity)).mode & 0o077) === 0);
  const decrypt = ['age', ['--decrypt', '--identity', identity, file]];
  // Check the complete encrypted stream before creating a database.
  await child(...decrypt, 'ignore', 'ignore').done;
  const uri = 'mongodb://127.0.0.1:' + port + '/?directConnection=true';
  const target = 'codecircle_restore_' + randomUUID().replaceAll('-', '');
  const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  try {
    const db = client.db(target);
    check(!(await db.listCollections().hasNext()));
    console.log('Isolated drill destination', target);
    await transfer(decrypt, [
      'mongorestore',
      [
        '--uri=' + uri,
        '--archive',
        '--gzip',
        '--stopOnError',
        '--quiet',
        '--nsInclude=' + source + '.*',
        '--nsFrom=' + source + '.*',
        '--nsTo=' + target + '.*',
      ],
    ]);
    console.log('Restore checks passed', JSON.stringify(await verifyData(db)));
  } finally {
    await client.close();
  }
}
try {
  if (process.argv[2] === 'backup') await backup();
  else if (process.argv[2] === 'restore') await drill();
  else throw Error();
} catch {
  console.error(
    'Operation failed. Check the operator guide, credential file permissions, age key, database tools and archive integrity. Treat an incomplete drill as untrusted.',
  );
  process.exitCode = 1;
}
