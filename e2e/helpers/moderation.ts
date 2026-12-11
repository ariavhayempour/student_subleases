import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { LOCAL_DATABASE_URL } from '../../tests/local-db';

const FIRST_NAME = 'Throwaway';
const LAST_NAME = 'Banned';
const STALE_AFTER_MS = 60 * 60 * 1000;

function connect(): postgres.Sql {
  return postgres(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL, { max: 1, prepare: false });
}

type ClerkUser = {
  id: string;
  banned: boolean;
  created_at: number;
  primary_email_address_id: string | null;
  email_addresses: { id: string; email_address: string }[];
  private_metadata: Record<string, unknown>;
};

const envRunId = process.env.E2E_RUN_ID ?? '';
// Global setup shares one id with every worker; the fallback only covers a run without it.
const RUN_ID = /^[0-9a-f]{8}$/.test(envRunId) ? envRunId : randomBytes(4).toString('hex');

const THROWAWAY_EMAIL = /^e2e-([a-z]+)-([0-9a-f]{8})-[0-9a-f]{12}\+clerk_test@[a-z0-9.-]+$/;

// A +clerk_test address that the throwaway guard and sweep recognise as this run's.
export function throwawayEmail(kind: string, domain = 'example.com'): string {
  return `e2e-${kind}-${RUN_ID}-${randomBytes(6).toString('hex')}+clerk_test@${domain}`;
}

// Plain fetch: @clerk/nextjs/server does not load under Playwright's module resolver.
async function clerkApi<T>(method: string, path: string, body?: unknown): Promise<T> {
  const key = process.env.CLERK_SECRET_KEY ?? '';
  // Test helpers must never reach a production Clerk instance.
  if (!key.startsWith('sk_test_')) throw new Error('CLERK_SECRET_KEY must be a sk_test_ key');
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Clerk ${method} ${path} failed: ${response.status}`), {
      status: response.status,
    });
  }
  return (await response.json()) as T;
}

export function getClerkUser(id: string): Promise<ClerkUser> {
  return clerkApi<ClerkUser>('GET', `/users/${id}`);
}

// Creates a real Clerk user (the admin page reads it) plus its users mirror row.
export async function createThrowawayUser(
  opts: { email?: string; homeSchool?: string | null; exempt?: boolean } = {},
): Promise<{ id: string; displayName: string }> {
  const { email = throwawayEmail('throwaway'), homeSchool = 'uw-madison', exempt = true } = opts;
  const clerkUser = await clerkApi<ClerkUser>('POST', '/users', {
    email_address: [email],
    first_name: FIRST_NAME,
    last_name: LAST_NAME,
    password: randomBytes(24).toString('base64url'),
    private_metadata: { e2eThrowaway: true },
    // Required while the instance demands consent to the Terms at sign-up.
    legal_accepted_at: new Date().toISOString(),
  });
  const displayName = `${FIRST_NAME} ${LAST_NAME.charAt(0)}.`;
  const sql = connect();
  try {
    await sql`
      insert into users (
        id, first_name, last_name, display_name, home_school_id, status, school_email_exempt
      )
      values (
        ${clerkUser.id}, ${FIRST_NAME}, ${LAST_NAME}, ${displayName},
        (select id from schools where slug = ${homeSchool}), 'active', ${exempt}
      )
      on conflict (id) do nothing`;
  } catch (error) {
    await deleteThrowawayUser(clerkUser.id).catch(() => undefined);
    throw error;
  } finally {
    await sql.end();
  }
  return { id: clerkUser.id, displayName };
}

// Run id of a throwaway (generated email; private marker too unless from sign-up), else null.
function throwawayRunId(user: ClerkUser): string | null {
  const primary = user.email_addresses.find((e) => e.id === user.primary_email_address_id);
  const match = THROWAWAY_EMAIL.exec(primary?.email_address ?? '');
  if (!match) return null;
  // Accounts made through the sign-up form carry no private marker, only the generated address.
  return match[1] === 'signup' || user.private_metadata.e2eThrowaway === true ? match[2] : null;
}

async function deleteClerkThrowaway(id: string): Promise<void> {
  let user: ClerkUser;
  try {
    user = await getClerkUser(id);
  } catch (error) {
    if ((error as { status?: number }).status === 404) return;
    throw error;
  }
  if (throwawayRunId(user) === null) {
    throw new Error(`Refusing to delete non-throwaway Clerk user ${id}`);
  }
  try {
    await clerkApi('DELETE', `/users/${id}`);
  } catch (error) {
    if ((error as { status?: number }).status !== 404) throw error;
  }
}

async function removeUserRows(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const sql = connect();
  try {
    await sql`delete from admin_audit_log where target_type = 'user' and target_id in ${sql(ids)}`;
    await sql`delete from reports where target_type = 'user' and target_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  } finally {
    await sql.end();
  }
}

// Deletes the Clerk user (a missing one counts as done), then its rows and the audit rows about it.
export async function deleteThrowawayUser(id: string): Promise<void> {
  try {
    await deleteClerkThrowaway(id);
  } catch (error) {
    // Rows stay while the Clerk user exists; the next sweep finds it via Clerk and deletes both.
    console.warn(`Clerk delete of throwaway ${id} failed; rows kept for the next sweep.`, error);
    return;
  }
  await removeUserRows([id]);
}

// Deletes Clerk users (and their rows) registered under a generated address, found by email not id.
export async function deleteThrowawaysByEmail(emails: string[]): Promise<void> {
  for (const email of emails) {
    const users = await clerkApi<ClerkUser[]>(
      'GET',
      `/users?email_address=${encodeURIComponent(email)}`,
    );
    for (const user of users) await deleteThrowawayUser(user.id);
  }
}

// Deletes this run's throwaways and any older than an hour, so concurrent runs keep theirs.
export async function sweepThrowawayUsers(): Promise<void> {
  let users: ClerkUser[];
  try {
    // Oldest first so stale users fill the page; Clerk's query is fuzzy, so results are re-checked.
    users = await clerkApi<ClerkUser[]>(
      'GET',
      '/users?query=e2e-&order_by=%2Bcreated_at&limit=100',
    );
  } catch (error) {
    console.warn('Throwaway sweep could not list Clerk users; skipping it.', error);
    return;
  }
  const cutoff = Date.now() - STALE_AFTER_MS;
  for (const user of users) {
    const runId = throwawayRunId(user);
    if (runId === null || (runId !== RUN_ID && user.created_at >= cutoff)) continue;
    try {
      await deleteThrowawayUser(user.id);
    } catch (error) {
      console.warn(`Throwaway sweep could not remove ${user.id}; continuing.`, error);
    }
  }
}

// Deletes reports about this test's targets (listing ids, the throwaway user id) and their audit rows.
export async function removeReports(targetIds: string[]): Promise<void> {
  if (targetIds.length === 0) return;
  const sql = connect();
  try {
    const rows = await sql<{ id: string }[]>`
      delete from reports where target_id in ${sql(targetIds)} returning id`;
    if (rows.length > 0) {
      await sql`
        delete from admin_audit_log
        where target_type = 'report' and target_id in ${sql(rows.map((r) => r.id))}`;
    }
  } finally {
    await sql.end();
  }
}
