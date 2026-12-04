import { describe, expect, it, vi } from 'vitest';
import { createEncoderLoader } from './model-loader';

describe('encoder loading', () => {
  it('reports downloads to a search that joins an earlier warmup', async () => {
    let reportDownload: () => void = () => { throw new Error('Loader did not start'); };
    let finish: (value: string) => void = () => { throw new Error('Loader did not start'); };
    const load = vi.fn((_model: string, onDownload: () => void) => {
      reportDownload = onDownload;
      return new Promise<string>(resolve => { finish = resolve; });
    });
    const loader = createEncoderLoader(load);
    const warmup = loader.get('e5-base');
    const progress = vi.fn();
    const search = loader.get('e5-base', progress);

    reportDownload();
    expect(progress).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledOnce();

    finish('ready');
    expect(await warmup).toBe('ready');
    expect(await search).toBe('ready');
    reportDownload();
    expect(progress).toHaveBeenCalledOnce();
  });

  it('retries after a failed load', async () => {
    let attempts = 0;
    const loader = createEncoderLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('download failed');
      return 'ready';
    });
    await expect(loader.get('e5-base')).rejects.toThrow('download failed');
    await expect(loader.get('e5-base')).resolves.toBe('ready');
    expect(attempts).toBe(2);
  });
});
