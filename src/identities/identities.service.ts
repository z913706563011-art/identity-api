import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.service';
import { IdentityCache } from './identity-cache';

@Injectable()
export class IdentitiesService {
  private readonly logger = new Logger(IdentitiesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly cache: IdentityCache,
  ) {}

  async resolve(id1: string, id2: string): Promise<{ userID: string }> {
    const cached = await this.cache.get(id1, id2);
    if (cached) return { userID: cached };

    try {
      let userID = await this.database.findByIds(id1, id2);
      if (!userID) {
        userID = randomUUID();
        try {
          await this.database.insert(id1, id2, userID);
        } catch (error) {
          if (
            typeof error !== 'object' ||
            error === null ||
            !('code' in error) ||
            error.code !== 'ER_DUP_ENTRY'
          ) {
            throw error;
          }
          // A competing insert may already have committed this exact pair.
          const winner = await this.database.findByIds(id1, id2);
          if (!winner) throw error;
          userID = winner;
        }
      }
      await this.cache.set(id1, id2, userID);
      return { userID };
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : 'UNKNOWN';
      this.logger.error('Database request failed: ' + code);
      throw new ServiceUnavailableException('Database is temporarily unavailable');
    }
  }
}
