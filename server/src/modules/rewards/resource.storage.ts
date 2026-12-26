import type { ClientSession } from 'mongoose';
import { commitPilotFile, getPilotFile } from './pilot-files.js';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { MAX_RESOURCE_BYTES } from './reward.rules.js';
export type StorageConfig = {
  mode: 'local' | 's3' | 'mongo';
  localDir: string;
  bucket: string;
  region: string;
};
export function readStorageConfig(env: NodeJS.ProcessEnv): StorageConfig {
  const mode = env.RESOURCE_STORAGE ?? 'local';
  if (!['local', 's3', 'mongo'].includes(mode)) throw new Error('Unknown RESOURCE_STORAGE');
  if (
    mode === 'mongo' &&
    env.CC_FREE_PILOT !== 'true' &&
    !['live', 'staging'].includes(env.CC_DEPLOYMENT ?? '')
  )
    throw new Error('Mongo file storage requires explicit pilot mode');
  const bucket = env.RESOURCE_S3_BUCKET?.trim() ?? '',
    region = env.RESOURCE_S3_REGION?.trim() ?? '';
  if (mode === 's3' && (!bucket || !region)) throw new Error('Private S3 bucket and region required');
  if (env.NODE_ENV === 'production' && mode === 'local')
    throw new Error('Local production file storage is unsafe');
  return {
    mode: mode as StorageConfig['mode'],
    localDir: resolve(env.RESOURCE_LOCAL_DIR || '.private-resources'),
    bucket,
    region,
  };
}
export type StoredResource = { key: string; filename: string; mime: string; bytes: number; sha256: string };
export function createStorage(config: StorageConfig) {
  let remote:
    | Promise<{ client: import('@aws-sdk/client-s3').S3Client; sdk: typeof import('@aws-sdk/client-s3') }>
    | undefined;
  function s3() {
    return (remote ??= import('@aws-sdk/client-s3').then((sdk) => ({
      client: new sdk.S3Client({ region: config.region }),
      sdk,
    })));
  }
  function checkKey(key: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key))
      throw new Error('Invalid private object key');
  }
  function path(key: string) {
    checkKey(key);
    return resolve(config.localDir, key);
  }
  async function put(data: Buffer, mime: string): Promise<string> {
    const key = randomUUID();
    if (config.mode === 'mongo') {
      await commitPilotFile(key, data, async () => key);
      return key;
    }
    if (config.mode === 's3') {
      const { client, sdk } = await s3();
      await client.send(
        new sdk.PutObjectCommand({
          Bucket: config.bucket,
          Key: `codecircle/${key}`,
          Body: data,
          ContentType: mime,
          ServerSideEncryption: 'AES256',
        }),
      );
    } else {
      await mkdir(config.localDir, { recursive: true, mode: 0o700 });
      await writeFile(path(key), data, { flag: 'wx', mode: 0o600 });
    }
    return key;
  }
  return {
    put,
    async attach<T>(
      data: Buffer,
      mime: string,
      save: (key: string, session?: ClientSession) => Promise<T | null>,
    ) {
      if (config.mode === 'mongo') return commitPilotFile(randomUUID(), data, save);
      return save(await put(data, mime));
    },
    async get(resource: StoredResource) {
      let data: Buffer;
      checkKey(resource.key);
      if (config.mode === 's3') {
        const { client, sdk } = await s3();
        const result = await client.send(
          new sdk.GetObjectCommand({ Bucket: config.bucket, Key: `codecircle/${resource.key}` }),
        );
        if (!result.Body) throw new Error('Missing resource');
        const stream = result.Body as AsyncIterable<Uint8Array> & { destroy?: () => void };
        if (result.ContentLength !== resource.bytes || result.ContentLength > MAX_RESOURCE_BYTES) {
          stream.destroy?.();
          throw new Error('Unexpected resource size');
        }
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of stream) {
          size += chunk.length;
          if (size > MAX_RESOURCE_BYTES) {
            stream.destroy?.();
            throw new Error('Resource too large');
          }
          chunks.push(Buffer.from(chunk));
        }
        data = Buffer.concat(chunks);
      } else if (config.mode === 'mongo') data = await getPilotFile(resource.key);
      else data = await readFile(path(resource.key));
      if (
        data.length !== resource.bytes ||
        data.length > MAX_RESOURCE_BYTES ||
        createHash('sha256').update(data).digest('hex') !== resource.sha256
      )
        throw new Error('Resource integrity check failed');
      return data;
    },
  };
}
export type ResourceStorage = ReturnType<typeof createStorage>;
