import { and, eq, sql } from 'drizzle-orm';
import { findLinks } from '@/lib/link-detection';
import { siteUrl } from '@/lib/site-url';
import { db } from '@/server/db/client';
import { messages, reports } from '@/server/db/schema';

const DETAILS_MAX = 1000;

// Files an open system report for a cold message that carries a link, one open report per sender.
export async function flagColdLinkMessage(message: {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
}): Promise<{ flagged: boolean }> {
  const links = findLinks(message.body, new URL(siteUrl()).hostname);
  if (links.length === 0) return { flagged: false };

  return db().transaction(async (tx) => {
    // The unique index treats null reporters as distinct, so this lock is the only dedupe.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('link-flags:' || ${message.senderId}))`,
    );

    const [replied] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, message.conversationId),
          sql`${messages.senderId} is distinct from ${message.senderId}`,
        ),
      )
      .limit(1);
    if (replied) return { flagged: false };

    const [open] = await tx
      .select({ id: reports.id })
      .from(reports)
      .innerJoin(
        messages,
        and(eq(reports.targetType, 'message'), sql`${reports.targetId} = ${messages.id}::text`),
      )
      .where(
        and(
          eq(reports.source, 'system'),
          eq(reports.status, 'open'),
          eq(messages.senderId, message.senderId),
        ),
      )
      .limit(1);
    if (open) return { flagged: false };

    await tx.insert(reports).values({
      reporterId: null,
      source: 'system',
      targetType: 'message',
      targetId: message.id,
      reason: 'spam',
      details: `Contains a link: ${links.join(', ')}`.slice(0, DETAILS_MAX),
    });
    return { flagged: true };
  });
}
