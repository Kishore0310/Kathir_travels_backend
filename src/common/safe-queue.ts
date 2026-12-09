import type { Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';

/**
 * Enqueues a BullMQ job without blocking HTTP requests when Redis is offline.
 */
export async function tryEnqueue<T>(
  queue: Queue,
  name: string,
  data: T,
  opts: JobsOptions,
  logger: Logger,
): Promise<boolean> {
  try {
    const client = await Promise.race([
      queue.client,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
    ]);
    if (!client || client.status !== 'ready') {
      logger.warn(`Queue "${queue.name}" skipped "${name}" because Redis is not ready.`);
      return false;
    }
    await Promise.race([
      queue.add(name, data, opts),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Queue timeout')), 800)),
    ]);
    return true;
  } catch (error) {
    logger.warn(
      `Queue "${queue.name}" failed to enqueue "${name}": ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    return false;
  }
}
