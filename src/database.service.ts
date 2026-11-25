import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise';
import { APP_CONFIG, type AppConfig } from './config';

interface IdentityRow extends RowDataPacket {
  userID: string;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.pool = createPool({
      host: config.database.host,
      port: config.database.port,
      database: config.database.name,
      user: config.database.user,
      password: config.database.password,
      connectionLimit: config.database.connectionLimit,
      charset: 'utf8mb4',
      connectTimeout: 5000,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async findByIds(id1: string, id2: string): Promise<string | undefined> {
    const [rows] = await this.pool.execute<IdentityRow[]>(
      'SELECT userID FROM identities WHERE id1 = ? AND id2 = ?',
      [id1, id2],
    );
    return rows[0]?.userID;
  }

  async insert(id1: string, id2: string, userID: string): Promise<void> {
    await this.pool.execute('INSERT INTO identities (id1, id2, userID) VALUES (?, ?, ?)', [
      id1,
      id2,
      userID,
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
