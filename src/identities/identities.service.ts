import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.service';

@Injectable()
export class IdentitiesService {
  private readonly logger = new Logger(IdentitiesService.name);

  constructor(private readonly database: DatabaseService) {}

  async resolve(id1: string, id2: string): Promise<{ userID: string }> {
    try {
      const existing = await this.database.findByIds(id1, id2);
      if (existing) return { userID: existing };

      const userID = randomUUID();
      try {
        await this.database.insert(id1, id2, userID);
        return { userID };
      } catch (error) {
        if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'ER_DUP_ENTRY') {
          throw error;
        }
        // Another request can insert this pair after the first SELECT.
        const winner = await this.database.findByIds(id1, id2);
        if (!winner) throw error;
        return { userID: winner };
      }
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : 'UNKNOWN';
      this.logger.error('Database request failed: ' + code);
      throw new ServiceUnavailableException('Database is temporarily unavailable');
    }
  }
}
