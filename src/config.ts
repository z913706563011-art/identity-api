export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  port: number;
  database: {
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
    connectionLimit: number;
  };
  redis: {
    enabled: boolean;
    host: string;
    port: number;
    password?: string;
    ttlSeconds: number;
  };
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (!value) throw new Error('Missing environment variable: ' + key);
  return value;
}

function integer(value: string | undefined, fallback: number, max: number): number {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value)) throw new Error('Configuration must contain positive integers');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error('Configuration integer is out of range');
  }
  return parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const databaseName = required(env, 'DB_NAME');
  if (!/^[a-zA-Z0-9_]+$/.test(databaseName)) throw new Error('DB_NAME is invalid');
  if (env.REDIS_ENABLED && !['true', 'false'].includes(env.REDIS_ENABLED)) {
    throw new Error('REDIS_ENABLED must be true or false');
  }
  return {
    port: integer(env.PORT, 3000, 65535),
    database: {
      host: env.DB_HOST || '127.0.0.1',
      port: integer(env.DB_PORT, 3306, 65535),
      name: databaseName,
      user: required(env, 'DB_USER'),
      password: required(env, 'DB_PASSWORD'),
      connectionLimit: 10,
    },
    redis: {
      enabled: env.REDIS_ENABLED !== 'false',
      host: env.REDIS_HOST || '127.0.0.1',
      port: integer(env.REDIS_PORT, 6379, 65535),
      password: env.REDIS_PASSWORD || undefined,
      ttlSeconds: integer(env.CACHE_TTL_SECONDS, 300, 86400),
    },
  };
}
