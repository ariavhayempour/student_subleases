import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db/client';
import { blocks, conversations } from '@/server/db/schema';
import { Forbidden, NotFound, ValidationError } from '@/server/services/errors';
import { setUnitShared } from '@/server/services/messaging';
import { blockUser } from '@/server/services/moderation';
import { withRollback } from '../helpers/db';
import { actorFor, createSchool, createUser, insertListing } from '../helpers/fixtures';
import { insertConversation, liveListing } from '../helpers/messaging';

// Lets a test run a statement right after the lock, as a concurrent block would.
const afterLock = vi.hoisted(() => ({ hook: null as null | (() => Promise<void>) }));
vi.mock('@/server/services/locks', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/server/services/locks')>();
  return {
    ...original,
    lockMessagingUsers: async (...args: Parameters<typeof original.lockMessagingUsers>) => {
      await original.lockMessagingUsers(...args);
      await afterLock.hook?.();
    },
  };
});

afterEach(() => {
  afterLock.hook = null;
});

async function setup() {
  const { owner, listing } = await liveListing();
  const renter = await createUser();
  const conversation = await insertConversation({
    listingId: listing.id,
    hostId: owner.id,
    renterId: renter.id,
  });
  return { owner, renter, listing, conversation };
}

async function sharedAt(conversationId: string): Promise<Date | null> {
  const [row] = await db()
    .select({ unitSharedAt: conversations.unitSharedAt })
    .from(conversations)
    .where(eq(conversations.id, conversationId));
  return row.unitSharedAt;
}

describe('setUnitShared', () => {
  it('lets the host share and stop sharing', () =>
    withRollback(async () => {
      const { owner, conversation } = await setup();
      await setUnitShared(actorFor(owner.id), { conversationId: conversation.id, shared: true });
      expect(await sharedAt(conversation.id)).toBeInstanceOf(Date);
      await setUnitShared(actorFor(owner.id), { conversationId: conversation.id, shared: false });
      expect(await sharedAt(conversation.id)).toBeNull();
    }));

  it('refuses the renter, a stranger, and an admin', () =>
    withRollback(async () => {
      const { renter, conversation } = await setup();
      const stranger = await createUser();
      const admin = await createUser({ isAdmin: true });
      const input = { conversationId: conversation.id, shared: true };
      await expect(setUnitShared(actorFor(renter.id), input)).rejects.toBeInstanceOf(Forbidden);
      await expect(setUnitShared(actorFor(stranger.id), input)).rejects.toBeInstanceOf(NotFound);
      await expect(setUnitShared(actorFor(admin.id, true), input)).rejects.toBeInstanceOf(NotFound);
      expect(await sharedAt(conversation.id)).toBeNull();
    }));

  it('refuses while either side has blocked the other', () =>
    withRollback(async () => {
      const { owner, renter, conversation } = await setup();
      const input = { conversationId: conversation.id, shared: true };
      await db().insert(blocks).values({ blockerId: owner.id, blockedId: renter.id });
      await expect(setUnitShared(actorFor(owner.id), input)).rejects.toBeInstanceOf(Forbidden);
      await db().delete(blocks);
      await db().insert(blocks).values({ blockerId: renter.id, blockedId: owner.id });
      await expect(setUnitShared(actorFor(owner.id), input)).rejects.toBeInstanceOf(Forbidden);
      expect(await sharedAt(conversation.id)).toBeNull();
    }));

  it('checks for a block under the messaging lock, so a concurrent block wins', () =>
    withRollback(async () => {
      const { owner, renter, conversation } = await setup();
      afterLock.hook = async () => {
        await db().insert(blocks).values({ blockerId: renter.id, blockedId: owner.id });
      };
      await expect(
        setUnitShared(actorFor(owner.id), { conversationId: conversation.id, shared: true }),
      ).rejects.toBeInstanceOf(Forbidden);
      expect(await sharedAt(conversation.id)).toBeNull();
    }));

  it('is NotFound for a malformed id or a removed listing', () =>
    withRollback(async () => {
      const { owner, renter } = await setup();
      await expect(
        setUnitShared(actorFor(owner.id), { conversationId: 'nope', shared: true }),
      ).rejects.toBeInstanceOf(NotFound);
      const orphan = await insertConversation({
        listingId: null,
        hostId: owner.id,
        renterId: renter.id,
      });
      await expect(
        setUnitShared(actorFor(owner.id), { conversationId: orphan.id, shared: true }),
      ).rejects.toBeInstanceOf(NotFound);
    }));

  it('rejects a non-boolean shared flag', () =>
    withRollback(async () => {
      const { owner, conversation } = await setup();
      await expect(
        setUnitShared(actorFor(owner.id), { conversationId: conversation.id, shared: 'yes' }),
      ).rejects.toBeInstanceOf(ValidationError);
    }));
});

describe('blockUser clears the unit share', () => {
  it('clears unit_shared_at between the two users in both directions only', () =>
    withRollback(async () => {
      const { owner: a, renter: b, conversation: aHostsB } = await setup();
      const school = await createSchool();
      const bListing = await insertListing(b.id, school.id, { reviewStatus: 'approved' });
      const bHostsA = await insertConversation({
        listingId: bListing.id,
        hostId: b.id,
        renterId: a.id,
      });
      const outsider = await createUser();
      const aHostsOutsider = await insertConversation({
        listingId: aHostsB.listingId,
        hostId: a.id,
        renterId: outsider.id,
      });
      const now = new Date();
      await db().update(conversations).set({ unitSharedAt: now });

      await blockUser(actorFor(a.id), { userId: b.id });

      expect(await sharedAt(aHostsB.id)).toBeNull();
      expect(await sharedAt(bHostsA.id)).toBeNull();
      expect(await sharedAt(aHostsOutsider.id)).toBeInstanceOf(Date);
    }));
});
