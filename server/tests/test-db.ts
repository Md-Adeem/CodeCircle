// Destructive suites own only new databases on a disposable loopback replica.
export function testDatabase(value = process.env.TEST_MONGODB_URI) {
  if (
    value &&
    (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost):[1-9]\d{0,4}\/\?replicaSet=[A-Za-z0-9_-]+$/.test(value) ||
      process.env.NODE_ENV === 'production' ||
      process.env.CC_DEPLOYMENT)
  )
    throw Error('Use a disposable local replica set only. Unset CC_DEPLOYMENT and production settings.');
  return value;
}
