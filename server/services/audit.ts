import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { AUDIT_LIST_LIMIT } from '@/lib/moderation-options';
import { isUuid } from '@/lib/validation/listing';
import { db, type DbExecutor } from '@/server/db/client';
import { adminAuditLog, listings, users, type adminAction } from '@/server/db/schema';
import { requireAdmin, type Actor } from './actor';

export type AdminAction = (typeof adminAction.enumValues)[number];
// 'messages' is the all-messages feed; a feed filtered to one sender is logged against that user.
export type AuditTargetType = 'listing' | 'user' | 'report' | 'conversation' | 'messages';

// Runs on the caller's executor so the audit row commits or rolls back with the action.
export async function writeAudit(
  executor: DbExecutor,
  entry: {
    adminId: string | null;
    action: AdminAction;
    targetType: AuditTargetType;
    targetId: string;
    snapshot?: Record<string, unknown>;
  },
): Promise<void> {
  await executor.insert(adminAuditLog).values(entry);
}

export type AuditEntry = {
  id: string;
  createdAt: Date;
  adminName: string | null; // null = system action or a deleted admin
  adminId: string | null;
  action: AdminAction;
  targetType: string;
  targetId: string;
  snapshot: Record<string, unknown> | null;
};

// targetExists is false once the listing or user is deleted and its admin page is gone.
export type AuditLogEntry = AuditEntry & { targetExists: boolean };

const auditSelect = {
  id: adminAuditLog.id,
  createdAt: adminAuditLog.createdAt,
  adminName: users.displayName,
  adminId: adminAuditLog.adminId,
  action: adminAuditLog.action,
  targetType: adminAuditLog.targetType,
  targetId: adminAuditLog.targetId,
  snapshot: adminAuditLog.snapshot,
};

type AuditRow = Omit<AuditEntry, 'snapshot'> & { snapshot: unknown };

const toEntry = (row: AuditRow): AuditEntry => ({
  ...row,
  snapshot: (row.snapshot as Record<string, unknown> | null) ?? null,
});

async function existingTargets(rows: AuditRow[]): Promise<(row: AuditRow) => boolean> {
  const idsOf = (type: AuditTargetType) => [
    ...new Set(rows.filter((row) => row.targetType === type).map((row) => row.targetId)),
  ];
  const [listingRows, userRows] = await Promise.all([
    db()
      .select({ id: listings.id })
      .from(listings)
      // target_id is free text, and Postgres rejects a non-UUID compared with listings.id.
      .where(inArray(listings.id, idsOf('listing').filter(isUuid))),
    db()
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, idsOf('user'))),
  ]);
  const found: Partial<Record<string, Set<string>>> = {
    listing: new Set(listingRows.map((row) => row.id)),
    user: new Set(userRows.map((row) => row.id)),
  };
  return (row) => found[row.targetType]?.has(row.targetId) ?? true;
}

export async function listAuditLog(actor: Actor): Promise<AuditLogEntry[]> {
  requireAdmin(actor);
  const rows = await db()
    .select(auditSelect)
    .from(adminAuditLog)
    .leftJoin(users, eq(users.id, adminAuditLog.adminId))
    .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
    .limit(AUDIT_LIST_LIMIT);
  const targetExists = await existingTargets(rows);
  return rows.map((row) => ({ ...toEntry(row), targetExists: targetExists(row) }));
}

// Oldest first; callers are admin services that have already checked the actor.
export async function listAuditFor(
  targetType: AuditTargetType,
  targetId: string,
  executor: DbExecutor = db(),
): Promise<AuditEntry[]> {
  const rows = await executor
    .select(auditSelect)
    .from(adminAuditLog)
    .leftJoin(users, eq(users.id, adminAuditLog.adminId))
    .where(and(eq(adminAuditLog.targetType, targetType), eq(adminAuditLog.targetId, targetId)))
    .orderBy(asc(adminAuditLog.createdAt), asc(adminAuditLog.id));
  return rows.map(toEntry);
}
