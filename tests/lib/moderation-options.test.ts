import { describe, expect, it } from 'vitest';
import {
  ADMIN_REPORT_REASON_LABELS,
  ADMIN_REPORT_REASONS,
  auditActorLabel,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  systemReportSummary,
} from '@/lib/moderation-options';
import { banSchema, conversationFromSchema, messageFeedSchema } from '@/lib/validation/moderation';
import { reportReason, reportTargetType } from '@/server/db/schema';

describe('moderation options', () => {
  it('matches the database enums', () => {
    expect([...REPORT_TARGET_TYPES]).toEqual(reportTargetType.enumValues);
    expect([...ADMIN_REPORT_REASONS].sort()).toEqual([...reportReason.enumValues].sort());
  });

  it('keeps the system-only reason out of the student reasons', () => {
    expect(REPORT_REASONS).not.toContain('repeat_school_email');
    expect(ADMIN_REPORT_REASON_LABELS.repeat_school_email).toBe('Repeat school email');
  });

  it('summarizes system reports by reason', () => {
    expect(systemReportSummary('repeat_school_email')).toBe(
      'Flagged automatically: this school email has been used on several accounts',
    );
    expect(systemReportSummary('spam')).toBe('Flagged automatically: a cold message with a link');
  });
});

describe('auditActorLabel', () => {
  it('returns the admin name when present', () => {
    expect(auditActorLabel({ adminName: 'Ada Admin', action: 'approved_listing' })).toBe(
      'Ada Admin',
    );
  });

  it('labels the system auto-hide as System', () => {
    expect(auditActorLabel({ adminName: null, action: 'auto_hid_listing' })).toBe('System');
  });

  it('labels the system auto-restriction as System', () => {
    expect(auditActorLabel({ adminName: null, action: 'auto_restricted_user' })).toBe('System');
    expect(auditActorLabel({ adminName: null, action: 'lifted_restriction' })).toBe(
      'Deleted admin',
    );
  });

  it('labels any other row without an admin as Deleted admin', () => {
    expect(auditActorLabel({ adminName: null, action: 'approved_listing' })).toBe('Deleted admin');
    expect(auditActorLabel({ adminName: null, action: 'banned_user' })).toBe('Deleted admin');
  });
});

describe('banSchema', () => {
  it('rejects a malformed user id with a readable message', () => {
    const result = banSchema.safeParse({ userId: 'bad id' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Invalid user');
  });

  it('accepts a Clerk user id', () => {
    expect(banSchema.safeParse({ userId: 'user_2abcDEF_9' }).success).toBe(true);
  });
});

describe('conversationFromSchema', () => {
  const reportId = '6f1c2b8e-3d4a-4b5c-9d6e-7f8a9b0c1d2e';

  it('parses a report origin', () => {
    expect(conversationFromSchema.parse(`report:${reportId}`)).toEqual({
      kind: 'report',
      id: reportId,
    });
  });

  it('parses a user origin', () => {
    expect(conversationFromSchema.parse('user:user_2abc')).toEqual({
      kind: 'user',
      id: 'user_2abc',
    });
  });

  it('parses the messages feed origin', () => {
    expect(conversationFromSchema.parse('messages')).toEqual({ kind: 'messages' });
  });

  it('rejects anything else', () => {
    for (const value of [
      undefined,
      'messages:x',
      ['user:user_2abc'],
      'report:not-a-uuid',
      'user:../../x',
      'listing:abc',
      '',
    ]) {
      expect(conversationFromSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe('messageFeedSchema', () => {
  it('defaults to the last 24 hours, unfiltered', () => {
    expect(messageFeedSchema.parse({})).toEqual({ window: '24h' });
  });

  it('keeps valid filters', () => {
    const before = '6f1c2b8e-3d4a-4b5c-9d6e-7f8a9b0c1d2e';
    expect(
      messageFeedSchema.parse({ window: '7d', school: 'ucla', sender: 'user_2abc', before }),
    ).toEqual({ window: '7d', school: 'ucla', sender: 'user_2abc', before });
  });

  it('drops invalid filters instead of failing', () => {
    expect(
      messageFeedSchema.parse({
        window: 'forever',
        school: ['a', 'b'],
        sender: 'nobody',
        before: 'not-a-uuid',
      }),
    ).toEqual({ window: '24h' });
  });
});
