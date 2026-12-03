import { describe, expect, it } from 'vitest';
import { CAST_END_SLACK_MS, castEndOf } from '../../src/ui/cast-end.ts';

describe('how the hero’s cast bar ends', () => {
  it('a cast that goes away at its end is done, within a frame of it too', () => {
    expect(castEndOf({ until: 3000 }, 3000)).toBe('done');
    expect(castEndOf({ until: 3000 }, 3000 - CAST_END_SLACK_MS)).toBe('done');
    expect(castEndOf({ until: 3000 }, 3400)).toBe('done');
  });

  it('a cast that goes away before its end is broken', () => {
    expect(castEndOf({ until: 3000 }, 1200)).toBe('broken');
    expect(castEndOf({ until: 3000 }, 3000 - CAST_END_SLACK_MS - 1)).toBe('broken');
  });

  it('with no cast shown, or no clock to judge by, there is no verdict', () => {
    expect(castEndOf(null, 3000)).toBeNull();
    expect(castEndOf({ until: 3000 }, null)).toBeNull();
  });
});
