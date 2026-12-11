export const STATS_PRESETS = ['week', '30d', 'all'] as const;
export type StatsPreset = (typeof STATS_PRESETS)[number];

export const STATS_PRESET_LABELS: Record<StatsPreset, string> = {
  week: 'Past week',
  '30d': '30 days',
  all: 'All time',
};

export type StatsSelection =
  { preset: 'all' } | { preset: 'week' | '30d' | 'custom'; from: string; to: string };

const DAY_MS = 86_400_000;
const PRESET_DAYS = { week: 7, '30d': 30 } as const;

type StatsParams = { range?: string; from?: string; to?: string };

// Custom dates win over a preset; presets end today (UTC date), and the default is 30 days.
export function resolveStatsRange(params: StatsParams, today: Date = new Date()): StatsSelection {
  if (params.from !== undefined || params.to !== undefined) {
    return { preset: 'custom', from: params.from ?? '', to: params.to ?? '' };
  }
  if (params.range === 'all') return { preset: 'all' };
  const preset = params.range === 'week' ? 'week' : '30d';
  const start = new Date(today.getTime() - (PRESET_DAYS[preset] - 1) * DAY_MS);
  return {
    preset,
    from: start.toISOString().slice(0, 10),
    to: today.toISOString().slice(0, 10),
  };
}
