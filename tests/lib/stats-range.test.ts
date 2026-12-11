import { describe, expect, it } from 'vitest';
import { resolveStatsRange } from '@/lib/stats-range';

const today = new Date('2026-12-10T15:00:00Z');

describe('resolveStatsRange', () => {
  it('defaults to the last 30 days ending today', () => {
    expect(resolveStatsRange({}, today)).toEqual({
      preset: '30d',
      from: '2026-11-11',
      to: '2026-12-10',
    });
  });

  it('gives the past week as 7 days ending today', () => {
    expect(resolveStatsRange({ range: 'week' }, today)).toEqual({
      preset: 'week',
      from: '2026-12-04',
      to: '2026-12-10',
    });
  });

  it('gives all time with no dates', () => {
    expect(resolveStatsRange({ range: 'all' }, today)).toEqual({ preset: 'all' });
  });

  it('treats an unknown range as the default', () => {
    expect(resolveStatsRange({ range: 'year' }, today).preset).toBe('30d');
  });

  it('lets custom dates win over a preset, passing them through for validation', () => {
    expect(
      resolveStatsRange({ range: 'all', from: '2026-01-01', to: '2026-02-01' }, today),
    ).toEqual({ preset: 'custom', from: '2026-01-01', to: '2026-02-01' });
    expect(resolveStatsRange({ to: '2026-02-01' }, today)).toEqual({
      preset: 'custom',
      from: '',
      to: '2026-02-01',
    });
  });
});
