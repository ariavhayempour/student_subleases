import postgres from 'postgres';
import { LOCAL_DATABASE_URL } from '../../tests/local-db';

// Clears onboarding data but keeps the row exempt, so the school picker shows next.
export async function resetUserById(userId: string): Promise<void> {
  const sql = postgres(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL, { max: 1, prepare: false });
  try {
    await sql`
      update users
      set home_school_id = null, school_email = null, school_email_key = null,
        school_email_exempt = true
      where id = ${userId}`;
  } finally {
    await sql.end();
  }
}

// Test accounts predate the school-email rule, so they skip it unless a test says otherwise.
export async function markSchoolEmailExempt(userId: string): Promise<void> {
  const sql = postgres(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL, { max: 1, prepare: false });
  try {
    await sql`update users set school_email_exempt = true where id = ${userId}`;
  } finally {
    await sql.end();
  }
}

export async function homeSchoolIdOf(userId: string): Promise<string | null> {
  const sql = postgres(process.env.DATABASE_URL ?? LOCAL_DATABASE_URL, { max: 1, prepare: false });
  try {
    const [row] = await sql<{ home_school_id: string | null }[]>`
      select home_school_id from users where id = ${userId}`;
    if (!row) throw new Error(`No users row for ${userId}`);
    return row.home_school_id;
  } finally {
    await sql.end();
  }
}
