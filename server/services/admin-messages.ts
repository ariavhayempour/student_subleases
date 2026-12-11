import { and, desc, eq, gte, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  FEED_PAGE_SIZE,
  FEED_WINDOW_MS,
  TOP_SENDERS_LIMIT,
  type FeedWindow,
} from '@/lib/admin-feed';
import { messageFeedSchema } from '@/lib/validation/moderation';
import { db } from '@/server/db/client';
import { conversations, listings, messages, schools, users } from '@/server/db/schema';
import { requireAdmin, type Actor } from './actor';
import { writeAudit } from './audit';
import { parseInput } from './errors';

export type FeedPerson = {
  id: string;
  displayName: string;
  createdAt: Date;
  banned: boolean;
  restricted: boolean;
};

export type FeedSchool = { slug: string; name: string }; // short name when the school has one

export type FeedMessage = {
  id: string;
  conversationId: string;
  body: string;
  createdAt: Date;
  sender: FeedPerson | null;
  recipient: FeedPerson | null;
  listing: { id: string; title: string } | null;
  school: FeedSchool | null;
};

export type TopSender = FeedPerson & {
  homeSchool: FeedSchool | null;
  messages: number;
  conversations: number;
  started: number;
};

export type AdminMessageFeed = {
  window: FeedWindow;
  school: string | null;
  sender: FeedPerson | null;
  before: string | null;
  messages: FeedMessage[]; // newest first
  topSenders: TopSender[];
  nextCursor: string | null;
};

type PersonRow = {
  id: string | null;
  displayName: string | null;
  createdAt: Date | null;
  status: 'active' | 'banned' | null;
  restrictedAt: Date | null;
};

// Drizzle returns the whole nested object as null when a left join finds no user.
const toPerson = (row: PersonRow | null): FeedPerson | null =>
  row?.id && row.displayName !== null && row.createdAt && row.status
    ? {
        id: row.id,
        displayName: row.displayName,
        createdAt: row.createdAt,
        banned: row.status === 'banned',
        restricted: row.restrictedAt !== null,
      }
    : null;

const toSchool = (slug: string | null, name: string | null): FeedSchool | null =>
  slug && name ? { slug, name } : null;

// Newest-first feed of every message; each call writes one `viewed_messages` audit row.
export async function listAdminMessages(actor: Actor, input: unknown): Promise<AdminMessageFeed> {
  const admin = requireAdmin(actor);
  const filters = parseInput(messageFeedSchema, input);
  const since =
    filters.window === 'all' ? null : new Date(Date.now() - FEED_WINDOW_MS[filters.window]);

  const sender = alias(users, 'sender');
  const recipient = alias(users, 'recipient');
  const listingSchool = alias(schools, 'listing_school');
  const homeSchool = alias(schools, 'home_school');

  // The other participant; once the sender's account is gone, whoever remains.
  const recipientId = sql`case
    when ${messages.senderId} = ${conversations.hostId} then ${conversations.renterId}
    when ${messages.senderId} = ${conversations.renterId} then ${conversations.hostId}
    else coalesce(${conversations.hostId}, ${conversations.renterId}) end`;
  // A message belongs to its listing's school, or the sender's home school once the listing is gone.
  const schoolSlug = sql<string | null>`coalesce(${listingSchool.slug}, ${homeSchool.slug})`;
  const schoolName = sql<string | null>`case when ${listingSchool.id} is not null
    then coalesce(${listingSchool.shortName}, ${listingSchool.name})
    else coalesce(${homeSchool.shortName}, ${homeSchool.name}) end`;

  const scope: SQL[] = [];
  if (since) scope.push(gte(messages.createdAt, since));
  if (filters.school) scope.push(sql`${schoolSlug} = ${filters.school}`);
  const feedWhere = [...scope];
  if (filters.sender) feedWhere.push(eq(messages.senderId, filters.sender));
  if (filters.before) {
    feedWhere.push(
      sql`(${messages.createdAt}, ${messages.id}) < (select m.created_at, m.id from messages m where m.id = ${filters.before})`,
    );
  }

  return db().transaction(async (tx) => {
    const rows = await tx
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        body: messages.body,
        createdAt: messages.createdAt,
        sender: {
          id: sender.id,
          displayName: sender.displayName,
          createdAt: sender.createdAt,
          status: sender.status,
          restrictedAt: sender.messagingRestrictedAt,
        },
        recipient: {
          id: recipient.id,
          displayName: recipient.displayName,
          createdAt: recipient.createdAt,
          status: recipient.status,
          restrictedAt: recipient.messagingRestrictedAt,
        },
        listingId: listings.id,
        listingTitle: listings.title,
        schoolSlug,
        schoolName,
      })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .leftJoin(sender, eq(sender.id, messages.senderId))
      .leftJoin(recipient, sql`${recipient.id} = ${recipientId}`)
      .leftJoin(listings, eq(listings.id, conversations.listingId))
      .leftJoin(listingSchool, eq(listingSchool.id, listings.schoolId))
      .leftJoin(homeSchool, eq(homeSchool.id, sender.homeSchoolId))
      .where(and(...feedWhere))
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(FEED_PAGE_SIZE + 1);

    const startedFilter = since
      ? sql`${conversations.renterId} = ${messages.senderId} and ${conversations.createdAt} >= ${since.toISOString()}::timestamptz`
      : sql`${conversations.renterId} = ${messages.senderId}`;
    const messageCount = sql<number>`count(*)::int`;
    const topRows = await tx
      .select({
        person: {
          id: sender.id,
          displayName: sender.displayName,
          createdAt: sender.createdAt,
          status: sender.status,
          restrictedAt: sender.messagingRestrictedAt,
        },
        homeSlug: homeSchool.slug,
        homeName: sql<string | null>`coalesce(${homeSchool.shortName}, ${homeSchool.name})`,
        messages: messageCount,
        conversations: sql<number>`count(distinct ${messages.conversationId})::int`,
        started: sql<number>`(count(distinct ${messages.conversationId}) filter (where ${startedFilter}))::int`,
      })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .innerJoin(sender, eq(sender.id, messages.senderId))
      .leftJoin(listings, eq(listings.id, conversations.listingId))
      .leftJoin(listingSchool, eq(listingSchool.id, listings.schoolId))
      .leftJoin(homeSchool, eq(homeSchool.id, sender.homeSchoolId))
      .where(and(...scope))
      .groupBy(sender.id, homeSchool.id)
      .orderBy(desc(messageCount), sender.id)
      .limit(TOP_SENDERS_LIMIT);

    let filteredSender: FeedPerson | null = null;
    if (filters.sender) {
      const [row] = await tx
        .select({
          id: users.id,
          displayName: users.displayName,
          createdAt: users.createdAt,
          status: users.status,
          restrictedAt: users.messagingRestrictedAt,
        })
        .from(users)
        .where(eq(users.id, filters.sender));
      filteredSender = row ? toPerson(row) : null;
    }

    const snapshot: Record<string, unknown> = { window: filters.window };
    if (filters.school) snapshot.school = filters.school;
    if (filters.before) snapshot.before = filters.before;
    await writeAudit(tx, {
      adminId: admin.userId,
      action: 'viewed_messages',
      targetType: filters.sender ? 'user' : 'messages',
      targetId: filters.sender ?? 'all',
      snapshot,
    });

    const page = rows.slice(0, FEED_PAGE_SIZE);
    return {
      window: filters.window,
      school: filters.school ?? null,
      sender: filteredSender,
      before: filters.before ?? null,
      messages: page.map((row) => ({
        id: row.id,
        conversationId: row.conversationId,
        body: row.body,
        createdAt: row.createdAt,
        sender: toPerson(row.sender),
        recipient: toPerson(row.recipient),
        listing:
          row.listingId && row.listingTitle !== null
            ? { id: row.listingId, title: row.listingTitle }
            : null,
        school: toSchool(row.schoolSlug, row.schoolName),
      })),
      topSenders: topRows.flatMap((row) => {
        const person = toPerson(row.person);
        if (!person) return [];
        return [
          {
            ...person,
            homeSchool: toSchool(row.homeSlug, row.homeName),
            messages: row.messages,
            conversations: row.conversations,
            started: row.started,
          },
        ];
      }),
      nextCursor: rows.length > FEED_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
    };
  });
}
