import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db/client';
import * as Sentry from '@sentry/nextjs';
import { messages, reports } from '@/server/db/schema';
import { actorFor, createUser } from '../helpers/fixtures';
import { insertConversation, insertMessage, liveListing } from '../helpers/messaging';
import { withRollback } from '../helpers/db';
import { sendMessage, startConversation } from '@/server/services/messaging';

vi.mock('@/server/realtime/publish', () => ({
  publishToUser: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

// Lets a test make the flagging step throw while the real implementation stays the default.
const flagFailure = vi.hoisted(() => ({ error: null as null | Error }));
vi.mock('@/server/services/link-flags', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/server/services/link-flags')>();
  return {
    ...original,
    flagColdLinkMessage: async (...args: Parameters<typeof original.flagColdLinkMessage>) => {
      if (flagFailure.error) throw flagFailure.error;
      return original.flagColdLinkMessage(...args);
    },
  };
});

beforeEach(() => {
  flagFailure.error = null;
  vi.mocked(Sentry.captureException).mockClear();
});

describe('cold link flagging on send', () => {
  it('flags a cold link message after sending', () =>
    withRollback(async () => {
      const { listing } = await liveListing();
      const renter = await createUser({ homeSchoolId: listing.schoolId });
      const result = await startConversation(actorFor(renter.id), {
        listingId: listing.id,
        body: 'Pay here https://pay.example.com',
      });
      const rows = await db().select().from(reports).where(eq(reports.targetId, result.message.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ source: 'system', reporterId: null, targetType: 'message' });
    }));

  it('a failed flag does not fail the send', () =>
    withRollback(async () => {
      const failure = new Error('flag broke');
      flagFailure.error = failure;
      const { listing } = await liveListing();
      const renter = await createUser({ homeSchoolId: listing.schoolId });
      const result = await startConversation(actorFor(renter.id), {
        listingId: listing.id,
        body: 'Pay here https://pay.example.com',
      });
      const rows = await db().select().from(messages).where(eq(messages.id, result.message.id));
      expect(rows).toHaveLength(1);
      expect(Sentry.captureException).toHaveBeenCalledWith(failure);
    }));

  it('flags a link in a follow-up the host has not answered', () =>
    withRollback(async () => {
      const { owner, listing } = await liveListing();
      const renter = await createUser();
      const conversation = await insertConversation({
        listingId: listing.id,
        hostId: owner.id,
        renterId: renter.id,
      });
      await insertMessage(conversation.id, renter.id, 'Is it available?');
      const result = await sendMessage(actorFor(renter.id), {
        conversationId: conversation.id,
        body: 'Details at https://pay.example.com',
      });
      const rows = await db().select().from(reports).where(eq(reports.targetId, result.message.id));
      expect(rows).toHaveLength(1);
    }));
});
