import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuditTable } from '@/app/admin/_components/audit-table';
import type { AuditLogEntry } from '@/server/services/audit';

const entry = (overrides: Partial<AuditLogEntry>): AuditLogEntry => ({
  id: 'row',
  createdAt: new Date('2026-12-01T12:00:00Z'),
  adminName: 'Ada A.',
  adminId: 'user_admin',
  action: 'approved_listing',
  targetType: 'listing',
  targetId: 'target-1',
  snapshot: null,
  targetExists: true,
  ...overrides,
});

const render = (row: AuditLogEntry) =>
  renderToString(createElement(AuditTable, { entries: [row] }));

describe('AuditTable', () => {
  it.each([
    ['listing', 'approved_listing', '/admin/listings/target-1'],
    ['user', 'banned_user', '/admin/users/target-1'],
  ] as const)('links a %s target only while it exists', (targetType, action, href) => {
    expect(render(entry({ targetType, action }))).toContain(`href="${href}"`);
    const deleted = render(entry({ targetType, action, targetExists: false }));
    expect(deleted).not.toContain('href=');
    expect(deleted).toContain(`${targetType} target-1`);
  });
});
