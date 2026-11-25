import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createConnection } from 'mysql2/promise';
import { loadConfig } from '../config';

async function migrate(): Promise<void> {
  const { database } = loadConfig();
  const connection = await createConnection({
    host: database.host,
    port: database.port,
    user: database.user,
    password: database.password,
    database: database.name,
  });
  try {
    const sql = await readFile(
      path.resolve(__dirname, '../../database/001_create_identities.sql'),
      'utf8',
    );
    await connection.query(sql);
    console.log('Identity table is ready.');
  } finally {
    await connection.end();
  }
}

migrate().catch(() => {
  console.error('Migration failed. Check database credentials, permissions and connectivity.');
  process.exitCode = 1;
});
