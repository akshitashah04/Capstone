import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL, selectSearchModel } from './model-config';

describe('model selection', () => {
  it('starts desktop searches with E5 Base', () => {
    expect(DEFAULT_MODEL).toBe('e5-base');
    expect(selectSearchModel(null, false)).toBe('e5-base');
  });

  it('defaults to E5 Small on mobile when no valid model is requested', () => {
    expect(selectSearchModel(null, true)).toBe('e5-small');
    expect(selectSearchModel('unsupported-model', true)).toBe('e5-small');
  });

  it.each(['e5-small', 'e5-base', 'gte-base'])('honors %s on mobile', (model) => {
    expect(selectSearchModel(model, true)).toBe(model);
  });
});
