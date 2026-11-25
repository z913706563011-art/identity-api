import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createClient } from 'redis';
import { APP_CONFIG, type AppConfig } from '../config';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

@Injectable()
export class IdentityCache implements OnModuleInit, OnModuleDestroy {
  private readonly client;
  private readonly logger = new Logger(IdentityCache.name);
  private outageLogged = false;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.client = createClient({
      socket: {
        host: config.redis.host,
        port: config.redis.port,
        connectTimeout: 1000,
        reconnectStrategy: (retries) => Math.min((retries + 1) * 100, 1000),
      },
      password: config.redis.password,
      disableOfflineQueue: true,
      commandsQueueMaxLength: 100,
      commandOptions: { timeout: 500 },
    });
    this.client.on('error', () => {
      if (!this.outageLogged) this.logger.warn('Redis unavailable; serving identities from MySQL');
      this.outageLogged = true;
    });
    this.client.on('ready', () => {
      this.outageLogged = false;
    });
  }

  onModuleInit(): void {
    if (this.config.redis.enabled) {
      // Redis reconnects in the background and never blocks API startup.
      void this.client.connect().catch(() => undefined);
    }
  }

  private key(id1: string, id2: string): string {
    const digest = createHash('sha256').update(JSON.stringify([id1, id2])).digest('hex');
    return 'identity:v1:' + this.config.database.name + ':' + digest;
  }

  async get(id1: string, id2: string): Promise<string | undefined> {
    if (!this.config.redis.enabled || !this.client.isReady) return undefined;
    try {
      const value = await this.client.get(this.key(id1, id2));
      return value && uuidV4.test(value) ? value : undefined;
    } catch {
      return undefined;
    }
  }

  async set(id1: string, id2: string, userID: string): Promise<void> {
    if (!this.config.redis.enabled || !this.client.isReady) return;
    try {
      await this.client.set(this.key(id1, id2), userID, { EX: this.config.redis.ttlSeconds });
    } catch {
      // MySQL has already committed the identity. A cache write cannot invalidate it.
    }
  }

  onModuleDestroy(): void {
    if (this.client.isOpen) this.client.destroy();
  }
}
