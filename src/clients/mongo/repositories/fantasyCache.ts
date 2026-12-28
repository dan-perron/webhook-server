import { database } from '../connection.js';
import { createLogger } from '../../../utils/logging/index.js';

interface CacheEntry {
  _id: string;
  value: unknown;
  // Null means the entry never expires.
  expiresAt: Date | null;
}

const logger = createLogger('fantasy');
const collection = database.collection<CacheEntry>('yahooFantasyCache');

// Lets Mongo delete expired entries. Reads check expiresAt too, because the
// cleanup only runs about once a minute.
collection
  .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  .catch((error) => {
    logger.warn('Could not index the fantasy cache', { error: error.message });
  });

// Returns the cached value, or loads and stores it. A cache failure only costs
// the extra request.
export async function cached<T>(
  key: string,
  ttlMs: number | null,
  load: () => Promise<T>
): Promise<T> {
  try {
    const entry = await collection.findOne({ _id: key });
    if (entry && (!entry.expiresAt || entry.expiresAt > new Date())) {
      return entry.value as T;
    }
  } catch (error) {
    logger.warn('Could not read the fantasy cache', {
      key,
      error: error.message,
    });
  }
  const value = await load();
  try {
    const expiresAt = ttlMs === null ? null : new Date(Date.now() + ttlMs);
    await collection.replaceOne(
      { _id: key },
      { value, expiresAt },
      { upsert: true }
    );
  } catch (error) {
    logger.warn('Could not write the fantasy cache', {
      key,
      error: error.message,
    });
  }
  return value;
}
