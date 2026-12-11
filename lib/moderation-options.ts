import type { ReviewStatus } from '@/lib/listing-options';
import type { AuditEntry } from '@/server/services/audit';

export const REPORT_TARGET_TYPES = ['user', 'listing', 'message'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export const REPORT_SOURCES = ['user', 'system'] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];
export const REPORT_REASONS = ['scam', 'spam', 'inappropriate', 'harassment', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  scam: 'Scam or fraud',
  spam: 'Spam',
  inappropriate: 'Inappropriate content',
  harassment: 'Harassment',
  other: 'Something else',
};
// Reasons only the system files; students never see them.
export const ADMIN_REPORT_REASONS = [...REPORT_REASONS, 'repeat_school_email'] as const;
export type AdminReportReason = (typeof ADMIN_REPORT_REASONS)[number];
export const ADMIN_REPORT_REASON_LABELS: Record<AdminReportReason, string> = {
  ...REPORT_REASON_LABELS,
  repeat_school_email: 'Repeat school email',
};
export function systemReportSummary(reason: AdminReportReason): string {
  return reason === 'repeat_school_email'
    ? 'Flagged automatically: this school email has been used on several accounts'
    : 'Flagged automatically: a cold message with a link';
}
export const SCHOOL_EMAIL_FLAG_AT = 3;
export const REPORT_STATUS_LABELS = { open: 'Open', resolved: 'Resolved' } as const;
export const REPORT_TARGET_LABELS: Record<ReportTargetType, string> = {
  user: 'User',
  listing: 'Listing',
  message: 'Message',
};
export const USER_STATUS_LABELS = { active: 'Active', banned: 'Banned' } as const;
export const REVIEW_STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  hidden: 'Hidden',
} as const;
// Review states an admin may reject from; the panel and rejectListing share it.
export const REJECTABLE_STATUSES: readonly ReviewStatus[] = ['pending', 'approved', 'hidden'];
export const REPORT_DETAILS_MAX = 1000;
export const MAX_REPORTS_PER_DAY = 20;
export const AUTO_HIDE_REPORTERS = 3;
export const AUTO_RESTRICT_REPORTERS = 3;
export const AUTO_FLAG_LABEL = 'Auto-flag';
export const ADMIN_NOTE_MAX = 1000;
export const ADMIN_LIST_LIMIT = 100;
export const AUDIT_LIST_LIMIT = 200;
export const ADMIN_THREAD_LIMIT = 1000;
export const CONFIRM_WORD = 'DELETE';
export const REPORT_SENT = "Thanks. We'll review your report.";
export const REPORT_DUPLICATE = "You've already reported this. We'll review it soon.";
export const REPORT_RATE_LIMITED = 'You can send up to 20 reports a day. Try again tomorrow.';
export const STALE_REVIEW = 'This listing was edited — reload to review the new version';
export const REVIEW_STATE_CHANGED = "This listing's review status changed — reload";

// Only system actions (auto-hide, auto-restrict) have no admin; any other null admin was deleted.
export function auditActorLabel(entry: Pick<AuditEntry, 'adminName' | 'action'>): string {
  if (entry.adminName) return entry.adminName;
  return entry.action === 'auto_hid_listing' || entry.action === 'auto_restricted_user'
    ? 'System'
    : 'Deleted admin';
}
