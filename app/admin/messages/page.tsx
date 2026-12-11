import { ChevronRight, X } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Tag } from '@/app/_components/listing-badge';
import { LocalTime } from '@/app/_components/local-time';
import { orAdminNotFound } from '@/app/_lib/guards';
import {
  FEED_EMPTY,
  FEED_PAGE_SIZE,
  FEED_WINDOW_LABELS,
  FEED_WINDOWS,
  isNewAccount,
  type FeedWindow,
} from '@/lib/admin-feed';
import { DELETED_USER_LABEL, REMOVED_LISTING_LABEL } from '@/lib/messaging-options';
import { getActor } from '@/server/auth/get-actor';
import { listAdminMessages, type FeedPerson } from '@/server/services/admin-messages';
import { listActiveSchools } from '@/server/services/schools';
import {
  AdminPageHeader,
  AdminSection,
  Empty,
  LINK,
  SchoolLabel,
  TABLE,
  TD,
  TH,
} from '../_components/admin-ui';
import { SchoolFilter } from '../_components/school-filter';
import { SegmentedLinks } from '../_components/segmented-links';

export const metadata: Metadata = { title: 'Admin · Messages' };

type FeedQuery = { window: FeedWindow; school: string | null; sender?: string; before?: string };

function feedHref({ window, school, sender, before }: FeedQuery): string {
  const query = new URLSearchParams();
  if (window !== '24h') query.set('window', window);
  if (school) query.set('school', school);
  if (sender) query.set('sender', sender);
  if (before) query.set('before', before);
  const search = query.toString();
  return search ? `/admin/messages?${search}` : '/admin/messages';
}

const first = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

function PersonTags({ person }: { person: FeedPerson }) {
  return (
    <>
      {isNewAccount(person.createdAt) && <Tag className="bg-warn-bg text-warn">New</Tag>}
      {person.restricted && <Tag className="bg-bad-bg text-bad">Restricted</Tag>}
      {person.banned && <Tag className="bg-bad-bg text-bad">Banned</Tag>}
    </>
  );
}

function Person({ person }: { person: FeedPerson | null }) {
  if (!person) return <span className="text-ink-2">{DELETED_USER_LABEL}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Link href={`/admin/users/${person.id}`} prefetch={false} className={LINK}>
        {person.displayName}
      </Link>
      <PersonTags person={person} />
    </span>
  );
}

export default async function AdminMessagesPage({ searchParams }: PageProps<'/admin/messages'>) {
  const params = await searchParams;
  const actor = await getActor();
  const [feed, schools] = await Promise.all([
    orAdminNotFound(
      listAdminMessages(actor, {
        window: first(params.window),
        school: first(params.school),
        sender: first(params.sender),
        before: first(params.before),
      }),
    ),
    listActiveSchools(),
  ]);
  const colors = new Map(schools.map((s) => [s.slug, s.theme.primary]));
  const base: FeedQuery = {
    window: feed.window,
    school: feed.school,
    sender: feed.sender?.id,
  };
  const windowLabel = FEED_WINDOW_LABELS[feed.window].toLowerCase();

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Messages"
        actions={
          <SchoolFilter
            school={feed.school ?? ''}
            schools={schools}
            hrefFor={(slug) => feedHref({ ...base, school: slug || null })}
          />
        }
      >
        <p className="text-sm text-ink-2">
          Every message on the site, newest first. Each page you load is logged.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedLinks
            label="Time"
            current={feed.window}
            options={FEED_WINDOWS.map((window) => ({
              key: window,
              label: FEED_WINDOW_LABELS[window],
              href: feedHref({ ...base, window }),
            }))}
          />
          {feed.sender && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink pr-1.5 pl-3 text-[13px] font-semibold text-white">
              From: {feed.sender.displayName}
              <Link
                href={feedHref({ ...base, sender: undefined })}
                prefetch={false}
                aria-label="Clear sender filter"
                className="grid size-[22px] place-items-center rounded-full text-white hover:bg-white/15"
              >
                <X aria-hidden="true" className="size-3.5" />
              </Link>
            </span>
          )}
        </div>
      </AdminPageHeader>

      {!feed.sender && feed.topSenders.length > 0 && (
        <AdminSection id="top-senders" title={`Most active senders, ${windowLabel}`}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Sender</th>
                <th className={TH}>Home school</th>
                <th className={TH}>Joined</th>
                <th className={`${TH} text-right`}>Messages</th>
                <th className={`${TH} text-right`}>Conversations</th>
                <th className={`${TH} text-right`}>Started</th>
                <th className={TH}>
                  <span className="sr-only">Filter</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {feed.topSenders.map((sender) => (
                <tr key={sender.id}>
                  <td className={TD}>
                    <Person person={sender} />
                  </td>
                  <td className={TD}>
                    {sender.homeSchool ? (
                      <SchoolLabel
                        name={sender.homeSchool.name}
                        color={colors.get(sender.homeSchool.slug)}
                      />
                    ) : (
                      <span className="text-ink-2">None</span>
                    )}
                  </td>
                  <td className={`${TD} whitespace-nowrap text-ink-2`}>
                    <LocalTime iso={sender.createdAt.toISOString()} dateOnly />
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{sender.messages}</td>
                  <td className={`${TD} text-right`}>{sender.conversations}</td>
                  <td className={`${TD} text-right`}>{sender.started}</td>
                  <td className={`${TD} text-right`}>
                    <Link
                      href={feedHref({ ...base, sender: sender.id })}
                      prefetch={false}
                      className="text-[13px] font-semibold whitespace-nowrap text-ink-2 no-underline hover:text-ink"
                    >
                      Show only these
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminSection>
      )}

      <AdminSection
        id="feed"
        title={feed.sender ? `Messages from ${feed.sender.displayName}` : 'All messages'}
      >
        {feed.messages.length === 0 ? (
          <Empty>{feed.before ? 'No older messages.' : FEED_EMPTY[feed.window]}</Empty>
        ) : (
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>Sent</th>
                <th className={TH}>From</th>
                <th className={TH}>To</th>
                <th className={TH}>Listing</th>
                <th className={TH}>Message</th>
                <th className={TH}>
                  <span className="sr-only">Thread</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {feed.messages.map((message) => (
                <tr key={message.id} className="[&>td]:align-top">
                  <td className={`${TD} whitespace-nowrap text-ink-2`}>
                    <LocalTime iso={message.createdAt.toISOString()} />
                  </td>
                  <td className={TD}>
                    <Person person={message.sender} />
                  </td>
                  <td className={TD}>
                    <Person person={message.recipient} />
                  </td>
                  <td className={TD}>
                    <span className="inline-flex items-baseline gap-1.5">
                      <i
                        aria-hidden="true"
                        className="inline-block size-2.5 shrink-0 rounded-[2px] bg-line-2"
                        style={{
                          background: message.school ? colors.get(message.school.slug) : undefined,
                        }}
                      />
                      {message.listing ? (
                        <Link
                          href={`/admin/listings/${message.listing.id}`}
                          prefetch={false}
                          className={LINK}
                        >
                          {message.listing.title}
                        </Link>
                      ) : (
                        <span className="text-ink-2">{REMOVED_LISTING_LABEL}</span>
                      )}
                    </span>
                    {message.school && <span className="sr-only">, {message.school.name}</span>}
                  </td>
                  <td className={TD}>
                    <p className="line-clamp-3 max-w-[46ch] break-words whitespace-pre-wrap">
                      {message.body}
                    </p>
                  </td>
                  <td className={`${TD} text-right`}>
                    <Link
                      href={`/admin/conversations/${message.conversationId}?from=messages`}
                      prefetch={false}
                      className="inline-flex items-center gap-1 text-[13px] font-semibold whitespace-nowrap text-ink-2 no-underline hover:text-ink"
                    >
                      Thread
                      <ChevronRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="text-ink-2">{FEED_PAGE_SIZE} per page</span>
          <div className="flex gap-2">
            {feed.before && (
              <Link
                href={feedHref(base)}
                prefetch={false}
                className="inline-flex h-10 items-center rounded-[5px] border-[1.5px] border-line-2 px-4 font-semibold text-ink no-underline hover:border-ink"
              >
                Newest messages
              </Link>
            )}
            {feed.nextCursor && (
              <Link
                href={feedHref({ ...base, before: feed.nextCursor })}
                prefetch={false}
                className="inline-flex h-10 items-center gap-1.5 rounded-[5px] border-[1.5px] border-line-2 px-4 font-semibold text-ink no-underline hover:border-ink"
              >
                Older messages
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            )}
          </div>
        </div>
      </AdminSection>
    </div>
  );
}
