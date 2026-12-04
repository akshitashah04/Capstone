import type { ModelKey } from './types';

/**
 * Keep one encoder load in flight while letting searches subscribe to a warmup's progress.
 * The Web Worker owns one model at a time; switching models creates a new worker.
 */
export function createEncoderLoader<T>(
  load: (model: ModelKey, onDownload: () => void) => Promise<T>,
) {
  let pending: Promise<T> | null = null;
  const listeners = new Set<() => void>();

  return {
    get(model: ModelKey, onDownload?: () => void): Promise<T> {
      if (onDownload) listeners.add(onDownload);
      pending ??= load(model, () => {
        for (const listener of listeners) listener();
      }).catch(error => {
        pending = null;
        throw error;
      });
      return pending.finally(() => {
        if (onDownload) listeners.delete(onDownload);
      });
    },
  };
}
