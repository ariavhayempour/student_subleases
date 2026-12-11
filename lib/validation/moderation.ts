import { z } from 'zod';
import { FEED_WINDOWS } from '@/lib/admin-feed';
import {
  ADMIN_NOTE_MAX,
  CONFIRM_WORD,
  REPORT_DETAILS_MAX,
  ADMIN_REPORT_REASONS,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
} from '@/lib/moderation-options';

export const reportInputSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.string().min(1).max(100),
  reason: z.enum(REPORT_REASONS, { error: 'Choose a reason' }),
  details: z
    .string()
    .trim()
    .max(REPORT_DETAILS_MAX, 'Keep details under 1,000 characters')
    .optional()
    .transform((value) => value || undefined),
});

export const deleteAccountSchema = z.object({
  confirm: z.literal(CONFIRM_WORD, { error: `Type ${CONFIRM_WORD} to confirm` }),
});

export const adminListingsQuerySchema = z.object({
  tab: z.enum(['pending', 'approved', 'hidden', 'rejected']).default('pending'),
  school: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => value || undefined),
});

const listingId = z.uuid();

export const listingIdSchema = z.object({ listingId });

export const approveSchema = z.object({ listingId, version: z.string().min(1).max(40) });

export const rejectSchema = approveSchema.extend({
  note: z
    .string()
    .trim()
    .min(1, 'Give the owner a reason')
    .max(ADMIN_NOTE_MAX, 'Keep the reason under 1,000 characters'),
});

export const adminDeleteListingSchema = z.object({
  listingId,
  confirm: z.literal(CONFIRM_WORD, { error: `Type ${CONFIRM_WORD} to confirm` }),
});

const clerkUserId = z
  .string()
  .max(100)
  .regex(/^user_[A-Za-z0-9_]+$/, 'Invalid user');

export const banSchema = z.object({ userId: clerkUserId });

export type ConversationFrom =
  { kind: 'report'; id: string } | { kind: 'user'; id: string } | { kind: 'messages' };

// The admin page that linked to a conversation: `?from=report:{id}`, `user:{id}`, or `messages`.
export const conversationFromSchema: z.ZodType<ConversationFrom, unknown> = z.union([
  z.literal('messages').transform(() => ({ kind: 'messages' as const })),
  z
    .string()
    .startsWith('report:')
    .transform((value) => value.slice('report:'.length))
    .pipe(z.uuid())
    .transform((id) => ({ kind: 'report' as const, id })),
  z
    .string()
    .startsWith('user:')
    .transform((value) => value.slice('user:'.length))
    .pipe(clerkUserId)
    .transform((id) => ({ kind: 'user' as const, id })),
]);

// Bad feed params fall back to the unfiltered default instead of failing the page.
export const messageFeedSchema = z.object({
  window: z.enum(FEED_WINDOWS).catch('24h'),
  school: z
    .string()
    .trim()
    .max(100)
    .optional()
    .catch(undefined)
    .transform((value) => value || undefined),
  sender: clerkUserId.optional().catch(undefined),
  before: z.uuid().optional().catch(undefined),
});

export const reportsQuerySchema = z.object({
  status: z.enum(['open', 'resolved', 'all']).default('open'),
  school: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => value || undefined),
  reason: z
    .enum(ADMIN_REPORT_REASONS)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export const resolveReportSchema = z.object({
  reportId: z.uuid(),
  note: z
    .string()
    .trim()
    .min(1, 'Add a resolution note')
    .max(ADMIN_NOTE_MAX, 'Keep the note under 1,000 characters'),
});

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 366;

export const statsAllTimeSchema = z.object({ allTime: z.literal(true) });

export const statsRangeSchema = z
  .object({
    from: z.iso.date({ error: 'Choose a date' }),
    to: z.iso.date({ error: 'Choose a date' }),
  })
  .refine((range) => range.from <= range.to, {
    path: ['to'],
    error: 'The end date must be on or after the start date',
  })
  .refine(
    (range) =>
      range.from > range.to ||
      (Date.parse(range.to) - Date.parse(range.from)) / DAY_MS + 1 <= MAX_RANGE_DAYS,
    { path: ['to'], error: 'Choose a range of a year or less' },
  );
