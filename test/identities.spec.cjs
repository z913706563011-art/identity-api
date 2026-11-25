const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const request = require('supertest');
const { createApplication } = require('../dist/application');

process.loadEnvFile(path.join(__dirname, '../.env'));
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
  await database.query(fs.readFileSync(path.join(__dirname, '../database/001_create_identities.sql'), 'utf8'));
  app = await createApplication(settings);
});
afterAll(async () => {
  if (app) await app.close();
  if (database) {
    await database.execute('DELETE FROM identities WHERE id1 LIKE ? OR id2 LIKE ?', [runId + '%', runId + '%']);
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
