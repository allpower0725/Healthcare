import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import postgres from 'postgres';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  appointmentNotices, appointments, appointmentSettings, formSettings, submissionEvents, submissions, systemResetEvents, users,
} from '@/db/schema';
import { CLEAR_CONFIRMATION, checkExportFile, clearFormData, closeAllEntries, exportFormData, getSystemOverview } from '@/lib/system/data-reset';
import { hpvPublicSample, laborPublicSample } from './fixtures';
import { createUser, resetDb } from './helpers';

beforeEach(resetDb);

const NAME = "王'小\\美\n$1; DROP TABLE x; -- 「測試」";
async function seed() {
  const admin = await createUser({ role: 'admin' });
  const [hpv] = await db.insert(submissions).values({
    formId: 'hpv', status: 'completed', idNo: 'A234567893', name: NAME, birthDate: '1983-05-18',
    publicData: { ...hpvPublicSample(), 'profile.name': NAME }, staffData: { 'hpv.x': ['a', "b'c"] },
    publicSubmittedAt: new Date('2026-12-01T01:02:03.456Z'), completedBy: admin.id, completedAt: new Date(),
  }).returning();
  const [labor] = await db.insert(submissions).values({
    formId: 'labor', status: 'submitted', idNo: 'A234567893', name: '預約者', publicData: laborPublicSample(), publicSubmittedAt: new Date(),
  }).returning();
  await db.insert(submissionEvents).values([
    { submissionId: hpv.id, action: 'submitted' }, { submissionId: hpv.id, action: 'completed', actorId: admin.id },
    { submissionId: labor.id, action: 'submitted' },
  ]);
  const [booking] = await db.insert(appointments).values({
    idNo: 'A234567893', name: '預約者', birthDate: '1983-05-18', appointmentDate: '2027-01-05', packageCode: 'new_worker', submissionId: labor.id,
  }).returning();
  await db.insert(appointmentNotices).values({ appointmentId: booking.id, recipient: 'a@example.com', status: 'sent', batchId: booking.id });
  return admin;
}
const all = async () => ({
  submissions: await db.select().from(submissions).orderBy(submissions.id),
  events: await db.select().from(submissionEvents).orderBy(submissionEvents.id),
  appointments: await db.select().from(appointments),
  notices: await db.select().from(appointmentNotices),
});
const total = async () => Object.values((await getSystemOverview()).counts).reduce((a, b) => a + b, 0);
async function download(actorId: string) {
  const result = await exportFormData(actorId);
  if (!result.ok) throw new Error(result.reason);
  return result;
}
/** 以獨立連線執行下載檔，等同 psql -f */
async function restore(file: Buffer) {
  const client = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try { await client.unsafe(file.toString('utf8')).simple(); } finally { await client.end(); }
}

describe('系統設置：下載與清空', () => {
  it('下載、核對、清空後，SQL 檔可把每一欄原樣寫回，之後新增紀錄接續編號', async () => {
    const admin = await seed();
    const boss = await createUser({ role: 'superadmin', name: '院長' });
    const before = await all();
    const { file, fileName, fileSha256 } = await download(boss.id);
    expect(fileName).toMatch(/^heal-care-\d{8}-\d{6}\.sql$/);
    expect(createHash('sha256').update(file).digest('hex')).toBe(fileSha256);
    expect(file.toString('utf8')).not.toContain(admin.email);
    expect(await checkExportFile(boss.id, fileSha256)).toEqual({ ok: true });

    const counts = { submissions: 2, submission_events: 3, appointments: 1, appointment_notices: 1 };
    expect(await clearFormData(boss.id, fileSha256, CLEAR_CONFIRMATION)).toEqual({ ok: true, counts });
    expect(await total()).toBe(0);
    // 帳號與設定保留，下載與清空都有紀錄
    expect(await db.select().from(users)).toHaveLength(2);
    expect(await db.select().from(formSettings)).toHaveLength(7);
    const { history } = await getSystemOverview();
    expect(history.map((h) => h.action)).toEqual(['cleared', 'exported']);
    expect(history[0]).toMatchObject({ actorName: '院長', fileName, counts });

    await restore(file);
    expect(await all()).toEqual(before);
    const [next] = await db.insert(submissionEvents).values({ submissionId: before.submissions[0].id, action: 'voided' }).returning();
    expect(next.id).toBeGreaterThan(Math.max(...before.events.map((e) => e.id)));
    // 已有相同資料時整批停止，不重複寫入
    await expect(restore(file)).rejects.toThrow();
    expect((await all()).submissions).toEqual(before.submissions);
  });

  it('還原時原本的人員帳號已不存在，該欄留空而不中斷', async () => {
    const admin = await seed();
    const boss = await createUser({ role: 'superadmin' });
    const { file, fileSha256 } = await download(boss.id);
    await clearFormData(boss.id, fileSha256, CLEAR_CONFIRMATION);
    await db.delete(users).where(eq(users.id, admin.id));
    await restore(file);
    const rows = await all();
    expect(rows.submissions.map((r) => r.completedBy)).toEqual([null, null]);
    expect(rows.events).toHaveLength(3);
  });

  it('一般人員、管理者與停用的最高管理者都不能操作', async () => {
    await seed();
    const boss = await createUser({ role: 'superadmin' });
    const { fileSha256 } = await download(boss.id);
    await db.update(users).set({ status: 'disabled' }).where(eq(users.id, boss.id));
    await db.update(formSettings).set({ isOpen: true }).where(eq(formSettings.formId, 'hpv'));
    for (const actor of [await createUser(), await createUser({ role: 'admin' }), boss]) {
      expect(await exportFormData(actor.id)).toEqual({ ok: false, reason: 'forbidden' });
      expect(await checkExportFile(actor.id, fileSha256)).toEqual({ ok: false, reason: 'forbidden' });
      expect(await clearFormData(actor.id, fileSha256, CLEAR_CONFIRMATION)).toEqual({ ok: false, reason: 'forbidden' });
      expect(await closeAllEntries(actor.id)).toEqual({ ok: false });
    }
    expect(await total()).toBe(7);
    expect((await getSystemOverview()).openForms).toEqual(['hpv']);
  });

  it('表單或預約入口開啟時不能下載或清空；一鍵關閉後可以', async () => {
    await seed();
    const boss = await createUser({ role: 'superadmin' });
    const { fileSha256 } = await download(boss.id);
    await db.update(appointmentSettings).set({ isOpen: true });
    expect(await exportFormData(boss.id)).toEqual({ ok: false, reason: 'still_open' });
    expect(await clearFormData(boss.id, fileSha256, CLEAR_CONFIRMATION)).toEqual({ ok: false, reason: 'still_open' });
    await db.update(formSettings).set({ isOpen: true });
    expect(await closeAllEntries(boss.id)).toEqual({ ok: true });
    expect(await getSystemOverview()).toMatchObject({ openForms: [], bookingOpen: false });
    expect(await checkExportFile(boss.id, fileSha256)).toEqual({ ok: true });
  });

  it('檔案不符、確認文字不符、下載後資料有異動時，都不刪除', async () => {
    await seed();
    const boss = await createUser({ role: 'superadmin' });
    const { fileSha256 } = await download(boss.id);
    expect(await clearFormData(boss.id, 'f'.repeat(64), CLEAR_CONFIRMATION)).toEqual({ ok: false, reason: 'unknown_file' });
    expect(await clearFormData(boss.id, fileSha256, '清空')).toEqual({ ok: false, reason: 'not_confirmed' });
    await db.update(submissions).set({ version: 2 }).where(eq(submissions.formId, 'hpv'));
    expect(await checkExportFile(boss.id, fileSha256)).toEqual({ ok: false, reason: 'changed' });
    expect(await clearFormData(boss.id, fileSha256, CLEAR_CONFIRMATION)).toEqual({ ok: false, reason: 'changed' });
    expect(await total()).toBe(7);
    expect((await db.select().from(systemResetEvents)).map((e) => e.action)).toEqual(['exported']);
  });

  it('刪除途中失敗時全部復原，且不留下清空紀錄', async () => {
    await seed();
    const boss = await createUser({ role: 'superadmin' });
    const { fileSha256 } = await download(boss.id);
    await db.execute(sql.raw(`create function heal_care.test_block() returns trigger language plpgsql as $$ begin raise exception 'blocked'; end $$`));
    await db.execute(sql.raw('create trigger test_block before delete on heal_care.submissions for each row execute function heal_care.test_block()'));
    try {
      await expect(clearFormData(boss.id, fileSha256, CLEAR_CONFIRMATION)).rejects.toThrow();
    } finally {
      await db.execute(sql.raw('drop trigger test_block on heal_care.submissions'));
      await db.execute(sql.raw('drop function heal_care.test_block()'));
    }
    expect(await total()).toBe(7);
    expect((await getSystemOverview()).history.map((h) => h.action)).toEqual(['exported']);
  });

  it('沒有資料時不產生檔案', async () => {
    const boss = await createUser({ role: 'superadmin' });
    expect(await exportFormData(boss.id)).toEqual({ ok: false, reason: 'empty' });
  });
});
