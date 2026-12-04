import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL, selectSearchModel } from './model-config';

describe('model selection', () => {
  it('starts desktop searches with E5 Base', () => {
    expect(DEFAULT_MODEL).toBe('e5-base');
    expect(selectSearchModel(null, false)).toBe('e5-base');
  });

  it('keeps the compact model on mobile devices', () => {
    expect(selectSearchModel('e5-base', true)).toBe('e5-small');
  });
});
