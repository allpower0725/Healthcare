import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { appointmentSettings, formSettings, type UserRole, type UserStatus, users } from '@/db/schema';
import { FORM_IDS } from '@/lib/forms/catalog';

export async function resetDb() {
  await db.execute(sql`truncate table heal_care.system_reset_events, heal_care.security_verification_events, heal_care.appointment_attempt_limits, heal_care.appointment_notices, heal_care.appointments, heal_care.appointment_settings,
    heal_care.submission_events, heal_care.submissions, heal_care.sessions, heal_care.users, heal_care.form_settings cascade`);
  // 與 migration 相同：每張表單各一筆，預設關閉
  await db.insert(formSettings).values(FORM_IDS.map((formId) => ({ formId })));
  await db.insert(appointmentSettings).values({ id: 1 });
}

let seq = 0;

/** 建立測試用使用者，預設為已啟用的 staff */
export async function createUser(fields: { role?: UserRole; status?: UserStatus; name?: string } = {}) {
  seq += 1;
  const [user] = await db
    .insert(users)
    .values({
      role: fields.role ?? 'staff',
      status: fields.status ?? 'active',
      name: fields.name ?? `測試人員${seq}`,
      googleSub: `sub-${seq}-${Date.now()}`,
      email: `user${seq}-${Date.now()}@example.com`,
    })
    .returning();
  return user;
}

export function googleIdentity(n: number | string) {
  return {
    sub: `google-${n}`,
    email: `Person${n}@Example.com`,
    name: `Google 使用者 ${n}`,
    picture: `https://example.com/${n}.png`,
  };
}
