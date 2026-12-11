import { eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { siteUrl } from '@/lib/site-url';
import { db, rootDb } from '@/server/db/client';
import { conversations, reports, users } from '@/server/db/schema';
import { flagColdLinkMessage } from '@/server/services/link-flags';
import { withRollback } from '../helpers/db';
import { createUser } from '../helpers/fixtures';
import { insertConversation, insertMessage } from '../helpers/messaging';
import { insertReport } from '../helpers/moderation';

async function coldMessage(body: string) {
  const host = await createUser();
  const renter = await createUser();
  const conversation = await insertConversation({
    listingId: null,
    hostId: host.id,
    renterId: renter.id,
  });
  const message = await insertMessage(conversation.id, renter.id, body);
  return { host, renter, conversation, message };
}

const flag = (m: { id: string; conversationId: string; senderId: string | null; body: string }) =>
  flagColdLinkMessage({ ...m, senderId: m.senderId as string });

const reportsFor = (messageIds: string[]) =>
  db().select().from(reports).where(inArray(reports.targetId, messageIds));

describe('flagColdLinkMessage', () => {
  it('flags a cold message with a link', () =>
    withRollback(async () => {
      const { message } = await coldMessage('See https://x.example.com please');
      await expect(flag(message)).resolves.toEqual({ flagged: true });
      const rows = await db().select().from(reports).where(eq(reports.targetId, message.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        source: 'system',
        reporterId: null,
        targetType: 'message',
        reason: 'spam',
        details: 'Contains a link: https://x.example.com',
        status: 'open',
      });
    }));

  it('does not flag after the other person replied', () =>
    withRollback(async () => {
      const { conversation, renter } = await coldMessage('hello');
      await insertMessage(conversation.id, conversation.hostId, 'hi back');
      const message = await insertMessage(conversation.id, renter.id, 'https://x.example.com');
      await expect(flag(message)).resolves.toEqual({ flagged: false });
      expect(await db().select().from(reports).where(eq(reports.targetId, message.id))).toEqual([]);
    }));

  it('does not flag when the other person replied and then deleted their account', () =>
    withRollback(async () => {
      const { conversation, renter } = await coldMessage('hello');
      await insertMessage(conversation.id, null, 'reply from a deleted account');
      const message = await insertMessage(conversation.id, renter.id, 'https://x.example.com');
      await expect(flag(message)).resolves.toEqual({ flagged: false });
    }));

  it('does not flag a host link reply', () =>
    withRollback(async () => {
      const { conversation, host } = await coldMessage('hello');
      const message = await insertMessage(conversation.id, host.id, 'https://x.example.com');
      await expect(flag(message)).resolves.toEqual({ flagged: false });
      expect(await db().select().from(reports).where(eq(reports.targetId, message.id))).toEqual([]);
    }));

  it('does not flag text without links', () =>
    withRollback(async () => {
      const { message } = await coldMessage('Is the room still available?');
      await expect(flag(message)).resolves.toEqual({ flagged: false });
    }));

  it('ignores own-domain links', () =>
    withRollback(async () => {
      const host = new URL(siteUrl()).hostname;
      const { message } = await coldMessage(`Check http://${host}:3000/listings/x`);
      await expect(flag(message)).resolves.toEqual({ flagged: false });
    }));

  it('keeps one open system report per sender', () =>
    withRollback(async () => {
      const renter = await createUser();
      const send = async (body: string) => {
        const host = await createUser();
        const conversation = await insertConversation({
          listingId: null,
          hostId: host.id,
          renterId: renter.id,
        });
        return insertMessage(conversation.id, renter.id, body);
      };
      const first = await send('https://a.example.com');
      const second = await send('https://b.example.com');
      await expect(flag(first)).resolves.toEqual({ flagged: true });
      await expect(flag(second)).resolves.toEqual({ flagged: false });
      const [open] = await db().select().from(reports).where(eq(reports.targetId, first.id));
      await db().update(reports).set({ status: 'resolved' }).where(eq(reports.id, open.id));
      const third = await send('https://c.example.com');
      await expect(flag(third)).resolves.toEqual({ flagged: true });
      const rows = await db()
        .select()
        .from(reports)
        .where(inArray(reports.targetId, [first.id, second.id, third.id]));
      expect(rows).toHaveLength(2);
    }));

  it('ignores open system reports on other senders', () =>
    withRollback(async () => {
      const other = await coldMessage('https://a.example.com');
      await insertReport({
        reporterId: null,
        source: 'system',
        targetType: 'message',
        targetId: other.message.id,
      });
      const { message } = await coldMessage('https://b.example.com');
      await expect(flag(message)).resolves.toEqual({ flagged: true });
      expect(await reportsFor([other.message.id, message.id])).toHaveLength(2);
    }));

  it('truncates details to 1,000 characters', () =>
    withRollback(async () => {
      const links = Array.from(
        { length: 30 },
        (_, i) => `https://example${i}.com/${'a'.repeat(40)}`,
      );
      const { message } = await coldMessage(links.join(' '));
      await flag(message);
      const [row] = await db().select().from(reports).where(eq(reports.targetId, message.id));
      expect(row.details).toHaveLength(1000);
      expect(row.details?.startsWith('Contains a link: https://example0.com/')).toBe(true);
    }));

  // Real concurrency needs committed rows on separate connections, so it cleans up by hand.
  it('files once under concurrent sends', async () => {
    const created: string[] = [];
    const messageIds: string[] = [];
    try {
      for (let round = 0; round < 5; round++) {
        // Two warm connections let both flag transactions overlap instead of queueing.
        await Promise.all(
          [0, 1].map(() => rootDb().transaction((t) => t.execute(sql`select pg_sleep(0.05)`))),
        );
        const host = await createUser();
        const renter = await createUser();
        created.push(host.id, renter.id);
        const messages = [];
        for (const body of ['https://a.example.com', 'https://b.example.com']) {
          const conversation = await insertConversation({
            listingId: null,
            hostId: host.id,
            renterId: renter.id,
          });
          const message = await insertMessage(conversation.id, renter.id, body);
          messageIds.push(message.id);
          messages.push(message);
        }
        const results = await Promise.all(messages.map((m) => flag(m)));
        expect(results.filter((r) => r.flagged)).toHaveLength(1);
        const rows = await db()
          .select()
          .from(reports)
          .where(
            inArray(
              reports.targetId,
              messages.map((m) => m.id),
            ),
          );
        expect(rows).toHaveLength(1);
      }
    } finally {
      if (messageIds.length)
        await rootDb().delete(reports).where(inArray(reports.targetId, messageIds));
      if (created.length) {
        await rootDb().delete(conversations).where(inArray(conversations.hostId, created));
        await rootDb().delete(users).where(inArray(users.id, created));
      }
    }
  });
});
