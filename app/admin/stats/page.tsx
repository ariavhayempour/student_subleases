import type { Metadata } from 'next';
import { orAdminNotFound } from '@/app/_lib/guards';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDateRange, formatDuration, formatPercent } from '@/lib/format';
import { resolveStatsRange, STATS_PRESET_LABELS, STATS_PRESETS } from '@/lib/stats-range';
import { getActor } from '@/server/auth/get-actor';
import { getTrialStats, type SchoolStats } from '@/server/services/admin-stats';
import { listActiveSchools } from '@/server/services/schools';
import { ValidationError } from '@/server/services/errors';
import { AdminPageHeader, SchoolLabel, TABLE, TD, TH } from '../_components/admin-ui';
import { SegmentedLinks } from '../_components/segmented-links';

export const metadata: Metadata = { title: 'Admin · Stats' };

const first = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

export default async function AdminStatsPage({ searchParams }: PageProps<'/admin/stats'>) {
  const params = await searchParams;
  const selection = resolveStatsRange({
    range: first(params.range),
    from: first(params.from),
    to: first(params.to),
  });
  const from = selection.preset === 'all' ? '' : selection.from;
  const to = selection.preset === 'all' ? '' : selection.to;
  const [actor, schools] = await Promise.all([getActor(), listActiveSchools()]);
  const colors = new Map(schools.map((s) => [s.slug, s.theme.primary]));

  let stats: SchoolStats[] | null = null;
  let error: string | null = null;
  try {
    stats = await orAdminNotFound(
      getTrialStats(actor, selection.preset === 'all' ? { allTime: true } : { from, to }),
    );
  } catch (e) {
    if (!(e instanceof ValidationError)) throw e;
    error = e.fieldErrors.to?.[0] ?? e.fieldErrors.from?.[0] ?? 'Choose a valid date range';
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Trial stats" />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex items-center gap-3.5">
          <SegmentedLinks
            label="Range"
            current={selection.preset === 'custom' ? null : selection.preset}
            options={STATS_PRESETS.map((preset) => ({
              key: preset,
              label: STATS_PRESET_LABELS[preset],
              href: preset === '30d' ? '/admin/stats' : `/admin/stats?range=${preset}`,
            }))}
          />
          {(selection.preset === 'week' || selection.preset === '30d') && (
            <p className="text-sm text-ink-2">{formatDateRange(selection.from, selection.to)}</p>
          )}
        </div>
        <form method="get" action="/admin/stats" className="flex flex-wrap items-start gap-3">
          <div className="grid gap-1.5">
            <label htmlFor="stats-from" className="text-[13px] font-semibold text-ink">
              From
            </label>
            <Input id="stats-from" type="date" name="from" defaultValue={from} className="w-44" />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="stats-to" className="text-[13px] font-semibold text-ink">
              To
            </label>
            <Input
              id="stats-to"
              type="date"
              name="to"
              defaultValue={to}
              className="w-44"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'stats-to-error' : undefined}
            />
            {error && (
              <p id="stats-to-error" className="text-sm text-bad">
                {error}
              </p>
            )}
          </div>
          <Button type="submit" variant="outline" className="mt-[1.4rem]">
            Apply
          </Button>
        </form>
      </div>
      {stats && (
        <>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>School</th>
                <th className={`${TH} text-right`}>Listings posted</th>
                <th className={TH}>Approved listings with a message</th>
                <th className={TH}>Median time to host&apos;s first reply</th>
                <th className={`${TH} text-right`}>Listings marked taken</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((row) => {
                const color = colors.get(row.schoolSlug);
                const share =
                  row.approvedListings === 0 ? 0 : row.approvedWithMessage / row.approvedListings;
                return (
                  <tr key={row.schoolSlug} className="[&>td]:align-middle">
                    <td className={TD}>
                      <SchoolLabel name={row.schoolName} color={color} />
                    </td>
                    <td
                      className={`${TD} text-right font-display text-[1.75rem] font-extrabold tabular-nums`}
                    >
                      {row.listingsPosted}
                    </td>
                    <td className={`${TD} w-[34%]`}>
                      <p>
                        {row.approvedWithMessage} of {row.approvedListings} (
                        {formatPercent(row.approvedWithMessage, row.approvedListings)})
                      </p>
                      <div
                        aria-hidden="true"
                        className="mt-1.5 h-2.5 overflow-hidden rounded-[1px] bg-line"
                      >
                        <i
                          className="block h-full bg-ink"
                          style={{ width: `${share * 100}%`, background: color }}
                        />
                      </div>
                    </td>
                    <td className={TD}>
                      {row.medianFirstReplySeconds === null
                        ? '—'
                        : formatDuration(row.medianFirstReplySeconds)}{' '}
                      <span className="text-ink-2">({row.repliedConversations} replied)</span>
                    </td>
                    <td
                      className={`${TD} text-right font-display text-[1.75rem] font-extrabold tabular-nums`}
                    >
                      {row.listingsTaken}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-sm text-ink-2">
            Computed on request from stored data. Listings approved before the admin dashboard
            existed are not counted as approved.
          </p>
        </>
      )}
    </div>
  );
}
