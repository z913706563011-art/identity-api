const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const request = require('supertest');
const { createApplication } = require('../dist/application');

const databaseName = process.env.DB_TEST_NAME;
if (!databaseName || !databaseName.endsWith('_test') || databaseName === process.env.DB_NAME) {
  throw new Error('DB_TEST_NAME must be a separate database ending in _test');
}
const settings = {
  port: 0,
  database: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    name: databaseName,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectionLimit: 10,
  },
  redis: {
    enabled: false,
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD,
    ttlSeconds: 300,
  },
};
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const runId = 'run-' + randomUUID();
let app;
let database;
const pair = (label) => ({ id1: runId + '-' + label, id2: 'external-1' });
async function records(body) {
  const [rows] = await database.execute(
    'SELECT id1, id2, userID FROM identities WHERE id1 = ? AND id2 = ?',
    [body.id1, body.id2],
  );
  return rows;
}
async function post(body, instance = app) {
  return request(instance.getHttpServer()).post('/identities').send(body);
}

beforeAll(async () => {
  database = await mysql.createConnection({
    host: settings.database.host,
    port: settings.database.port,
    user: settings.database.user,
    password: settings.database.password,
    database: databaseName,
  });
  await database.query(
    fs.readFileSync(path.join(__dirname, '../database/001_create_identities.sql'), 'utf8'),
  );
  app = await createApplication(settings);
});
afterAll(async () => {
  if (app) await app.close();
  if (database) {
    await database.execute('DELETE FROM identities WHERE id1 LIKE ? OR id2 LIKE ?', [
      runId + '%',
      runId + '%',
    ]);
    await database.end();
  }
});

test('new pair returns a UUID v4 that exactly matches the stored row', async () => {
  const body = pair('new');
  const response = await post(body);
  expect(response.status).toBe(200);
  expect(response.body.userID).toMatch(uuidV4);
  expect(Object.keys(response.body)).toEqual(['userID']);
  expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
});

test('repeated requests return the same stored UUID and leave exactly one row', async () => {
  const body = pair('repeat');
  const first = await post(body);
  const second = await post(body);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(second.body).toEqual(first.body);
  expect(await records(body)).toHaveLength(1);
});

test('same first ID with a different second ID represents a different record', async () => {
  const firstBody = pair('different');
  const secondBody = { ...firstBody, id2: 'external-2' };
  const first = await post(firstBody);
  const second = await post(secondBody);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(first.body.userID).not.toEqual(second.body.userID);
  expect(await records(firstBody)).toHaveLength(1);
  expect(await records(secondBody)).toHaveLength(1);
});

test('swapping the two IDs creates a different ordered pair', async () => {
  const firstBody = pair('ordered');
  const swapped = { id1: firstBody.id2, id2: firstBody.id1 };
  const first = await post(firstBody);
  const second = await post(swapped);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(first.body.userID).not.toEqual(second.body.userID);
});

test('IDs remain distinct by case and trailing spaces in both query and storage', async () => {
  const bodies = [
    { id1: runId + '-Case', id2: 'same' },
    { id1: runId + '-case', id2: 'same' },
    { id1: runId + '-Case ', id2: 'same' },
  ];
  const results = [];
  for (const body of bodies) {
    const result = await post(body);
    expect(result.status).toBe(200);
    expect(await records(body)).toEqual([{ ...body, userID: result.body.userID }]);
    results.push(result.body.userID);
  }
  expect(new Set(results).size).toBe(3);
});

test('Unicode IDs at the 128-character boundary are accepted', async () => {
  const body = { id1: '界'.repeat(128), id2: runId + '-unicode' };
  const response = await post(body);
  expect(response.status).toBe(200);
  expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
});

test('SQL-looking strings are stored literally and cannot alter the query', async () => {
  const body = { id1: runId + "-' OR '1'='1", id2: "'; DROP TABLE identities; --" };
  const response = await post(body);
  expect(response.status).toBe(200);
  expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
});

test.each([
  ['missing fields', {}],
  ['missing id1', { id2: 'B' }],
  ['missing id2', { id1: 'A' }],
  ['empty string', { id1: '', id2: 'B' }],
  ['whitespace only', { id1: ' \t\n', id2: 'B' }],
  ['number', { id1: 123, id2: 'B' }],
  ['null', { id1: null, id2: 'B' }],
  ['array', { id1: ['A'], id2: 'B' }],
  ['object', { id1: { value: 'A' }, id2: 'B' }],
  ['too long', { id1: 'A'.repeat(129), id2: 'B' }],
  ['unexpected field', { id1: 'A', id2: 'B', extra: 'C' }],
])('invalid request (%s) returns 400 and writes no data', async (_label, body) => {
  const [[before]] = await database.query('SELECT COUNT(*) AS count FROM identities');
  const response = await post(body);
  expect(response.status).toBe(400);
  expect(response.body.statusCode).toBe(400);
  const [[after]] = await database.query('SELECT COUNT(*) AS count FROM identities');
  expect(after.count).toBe(before.count);
});

test('20 simultaneous new requests all return the same persisted UUID', async () => {
  const body = pair('concurrent');
  const results = await Promise.all(Array.from({ length: 20 }, () => post(body)));
  expect(results.map((response) => response.status)).toEqual(Array(20).fill(200));
  const ids = results.map((response) => response.body.userID);
  expect(ids[0]).toMatch(uuidV4);
  expect(new Set(ids).size).toBe(1);
  expect(await records(body)).toEqual([{ ...body, userID: ids[0] }]);
});

test('application restart preserves the original mapping', async () => {
  const body = pair('restart');
  const first = await post(body);
  expect(first.status).toBe(200);
  const restarted = await createApplication(settings);
  try {
    const response = await post(body, restarted);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(first.body);
    expect(await records(body)).toHaveLength(1);
  } finally {
    await restarted.close();
  }
});

const { createHash } = require('node:crypto');
const { createClient } = require('redis');
const { DatabaseService } = require('../dist/database.service');
let cacheClient;
let cachedApp;
const touchedCacheKeys = new Set();

function cacheKey(body) {
  const hash = createHash('sha256')
    .update(JSON.stringify([body.id1, body.id2]))
    .digest('hex');
  const key = 'identity:v1:' + databaseName + ':' + hash;
  touchedCacheKeys.add(key);
  return key;
}

beforeAll(async () => {
  cacheClient = createClient({
    socket: { host: settings.redis.host, port: settings.redis.port, reconnectStrategy: false },
    password: settings.redis.password,
  });
  cacheClient.on('error', () => {});
  await cacheClient.connect();
  cachedApp = await createApplication({ ...settings, redis: { ...settings.redis, enabled: true } });
});
afterAll(async () => {
  if (cachedApp) await cachedApp.close();
  if (cacheClient?.isOpen) {
    for (const key of touchedCacheKeys) await cacheClient.del(key);
    await cacheClient.quit();
  }
});
afterEach(() => jest.restoreAllMocks());

async function warmCache(body) {
  const key = cacheKey(body);
  const deadline = Date.now() + 2500;
  while (Date.now() < deadline) {
    const response = await post(body, cachedApp);
    expect(response.status).toBe(200);
    if ((await cacheClient.get(key)) === response.body.userID) return response;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error('Expected a persisted UUID in the Redis cache, but its key remained missing');
}

test('database errors return a sanitized 503 and the next request can recover', async () => {
  const body = pair('database-error');
  jest.spyOn(app.get(DatabaseService), 'findByIds').mockRejectedValueOnce(
    Object.assign(new Error('SELECT private_data; password=INTERNAL_TEST_MARKER'), {
      code: 'ECONNREFUSED',
    }),
  );
  const response = await post(body);
  expect(response.status).toBe(503);
  expect(JSON.stringify(response.body)).not.toMatch(/SELECT|password|INTERNAL_TEST_MARKER|stack/);
  expect(await records(body)).toHaveLength(0);
  const recovered = await post(body);
  expect(recovered.status).toBe(200);
  expect(await records(body)).toHaveLength(1);
});

test('a UUID primary-key collision is not mistaken for an existing ID pair', async () => {
  const first = await post(pair('uuid-first'));
  expect(first.status).toBe(200);
  jest.spyOn(require('node:crypto'), 'randomUUID').mockReturnValueOnce(first.body.userID);
  const secondBody = pair('uuid-second');
  const response = await post(secondBody);
  expect(response.status).toBe(503);
  expect(await records(secondBody)).toHaveLength(0);
});

test('malformed JSON returns 400', async () => {
  const response = await request(app.getHttpServer())
    .post('/identities')
    .set('Content-Type', 'application/json')
    .send('{"id1":');
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).not.toContain('stack');
});

test('OpenAPI describes the real POST route and userID response', async () => {
  const response = await request(app.getHttpServer()).get('/docs-json');
  expect(response.status).toBe(200);
  const operation = response.body.paths['/identities'].post;
  expect(
    operation.responses['200'].content['application/json'].schema.properties.userID.format,
  ).toBe('uuid');
  expect(operation.responses['400']).toBeDefined();
  expect(operation.responses['503']).toBeDefined();
});

test('Redis caches only the exact UUID persisted in the test database namespace', async () => {
  const body = pair('cache-persisted');
  const response = await warmCache(body);
  expect(await cacheClient.get(cacheKey(body))).toBe(response.body.userID);
  expect(await cacheClient.ttl(cacheKey(body))).toBeGreaterThan(0);
  expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
});

test('a warm Redis hit can return the saved identity without a database query', async () => {
  const body = pair('cache-hit');
  const first = await warmCache(body);
  jest
    .spyOn(cachedApp.get(DatabaseService), 'findByIds')
    .mockRejectedValueOnce(new Error('Database unavailable'));
  const response = await post(body, cachedApp);
  expect(response.status).toBe(200);
  expect(response.body).toEqual(first.body);
});

test('deleting a cache entry falls back to the same MySQL identity', async () => {
  const body = pair('cache-evicted');
  const first = await warmCache(body);
  await cacheClient.del(cacheKey(body));
  const response = await post(body, cachedApp);
  expect(response.status).toBe(200);
  expect(response.body).toEqual(first.body);
  expect(await records(body)).toHaveLength(1);
});

test('malformed cached content is ignored and repaired using MySQL', async () => {
  const body = pair('cache-corrupt');
  const first = await warmCache(body);
  await cacheClient.set(cacheKey(body), 'not-a-uuid');
  const response = await post(body, cachedApp);
  expect(response.status).toBe(200);
  expect(response.body).toEqual(first.body);
  expect(await cacheClient.get(cacheKey(body))).toBe(first.body.userID);
});

test('an unreachable Redis server does not block the MySQL-backed API', async () => {
  const unavailable = await createApplication({
    ...settings,
    redis: { ...settings.redis, enabled: true, port: 1 },
  });
  try {
    const body = pair('cache-offline');
    const response = await post(body, unavailable);
    expect(response.status).toBe(200);
    expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
  } finally {
    await unavailable.close();
  }
});

test('an occupied HTTP port causes startup to exit instead of leaving database handles alive', async () => {
  const { spawn } = require('node:child_process');
  const occupied = require('node:net').createServer();
  await new Promise((resolve) => occupied.listen(0, '0.0.0.0', resolve));
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DB_NAME: databaseName,
      PORT: String(occupied.address().port),
      REDIS_ENABLED: 'false',
    },
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });
  try {
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Startup kept running after its HTTP port was unavailable'));
      }, 3500);
      child.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once('close', (exitCode) => {
        clearTimeout(timer);
        resolve(exitCode);
      });
    });
    expect(code).toBe(1);
    expect(stderr).toContain('Unable to start Identity API');
    expect(stderr).not.toContain(process.env.DB_PASSWORD);
  } finally {
    if (child.exitCode === null) child.kill();
    await new Promise((resolve) => occupied.close(resolve));
  }
});

test('configuration rejects missing credentials and invalid ports before startup', () => {
  const { loadConfig } = require('../dist/config');
  const base = { DB_NAME: 'example', DB_USER: 'example', DB_PASSWORD: 'test-fixture-value' };
  expect(() => loadConfig({ ...base, DB_PASSWORD: '' })).toThrow('DB_PASSWORD');
  expect(() => loadConfig({ ...base, DB_PORT: '3306oops' })).toThrow();
  expect(() => loadConfig({ ...base, PORT: '65536' })).toThrow();
  expect(() => loadConfig({ ...base, REDIS_ENABLED: 'yes' })).toThrow();
  expect(() => loadConfig({ ...base, CACHE_TTL_SECONDS: '0' })).toThrow();
});

test('configuration supports explicitly disabling Redis and supplies typed defaults', () => {
  const { loadConfig } = require('../dist/config');
  const config = loadConfig({
    DB_NAME: 'example',
    DB_USER: 'example',
    DB_PASSWORD: 'test-fixture-value',
    REDIS_ENABLED: 'false',
  });
  expect(config.port).toBe(3000);
  expect(config.database.port).toBe(3306);
  expect(config.redis.enabled).toBe(false);
  expect(config.redis.ttlSeconds).toBe(300);
});

test.each([
  ['id1', 'A'.repeat(127) + '\u2764\uFE0F'],
  ['id2', 'A'.repeat(127) + '\u2764\uFE0F'],
  ['id1', '\uD800'],
  ['id2', '\uDC00'],
])(
  'invalid Unicode in %s returns 400 instead of database errors or lossy storage',
  async (field, value) => {
    const body = {
      id1: runId + '-unicode-invalid-1',
      id2: runId + '-unicode-invalid-2',
      [field]: value,
    };
    const [[before]] = await database.query('SELECT COUNT(*) AS count FROM identities');
    const response = await post(body);
    expect(response.status).toBe(400);
    const [[after]] = await database.query('SELECT COUNT(*) AS count FROM identities');
    expect(after.count).toBe(before.count);
  },
);

test('a valid replacement character and exactly 128 Unicode scalar values are preserved', async () => {
  const bodies = [
    { id1: 'A'.repeat(126) + '\u2764\uFE0F', id2: runId + '-scalar-limit' },
    { id1: '\uFFFD', id2: runId + '-replacement' },
  ];
  for (const body of bodies) {
    const response = await post(body);
    expect(response.status).toBe(200);
    expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
  }
});

async function assertHangingRedisFallback(command, body, expectedUUID) {
  const { IdentityCache } = require('../dist/identities/identity-cache');
  const client = cachedApp.get(IdentityCache).client;
  let release;
  let invoked = false;
  jest.spyOn(client, command).mockImplementationOnce(() => {
    invoked = true;
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  const pending = post(body, cachedApp);
  let timer;
  try {
    const response = await Promise.race([
      pending,
      new Promise((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Redis ' + command + ' blocked the HTTP response')),
          1800,
        );
      }),
    ]);
    expect(invoked).toBe(true);
    expect(response.status).toBe(200);
    if (expectedUUID) expect(response.body.userID).toBe(expectedUUID);
    expect(await records(body)).toEqual([{ ...body, userID: response.body.userID }]);
  } finally {
    clearTimeout(timer);
    if (release) release(command === 'get' ? null : 'OK');
    await pending;
  }
}

test('a Redis GET that never replies has a response-stage deadline and falls back to MySQL', async () => {
  const body = pair('hanging-get');
  const first = await warmCache(body);
  await assertHangingRedisFallback('get', body, first.body.userID);
});

test('a Redis SET that never replies cannot block an already committed identity', async () => {
  await warmCache(pair('hanging-set-ready'));
  await assertHangingRedisFallback('set', pair('hanging-set-new'));
});
