import { and, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  appointmentNotices, appointments, appointmentSettings, formSettings, submissionEvents, submissions,
  type SystemResetCounts, systemResetEvents, users,
} from '@/db/schema';
import { buildSqlFile, readSnapshot, RESET_TABLES } from './export-sql';

export const CLEAR_CONFIRMATION = '清空全部資料';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Denied = 'forbidden' | 'still_open' | 'empty';
export type ExportResult = { ok: true; file: Buffer; fileName: string; fileSha256: string } | { ok: false; reason: Denied };
export type CheckResult = { ok: true } | { ok: false; reason: Denied | 'unknown_file' | 'changed' };
export type ClearResult = { ok: true; counts: SystemResetCounts } | { ok: false; reason: Exclude<CheckResult, { ok: true }>['reason'] | 'not_confirmed' | 'busy' };

/** 依資料庫目前狀態確認操作者；不採用 session 內的角色 */
async function findSuperadmin(tx: Tx, actorId: string) {
  const [actor] = await tx.select({ id: users.id, name: users.name }).from(users)
    .where(and(eq(users.id, actorId), eq(users.role, 'superadmin'), eq(users.status, 'active')));
  return actor;
}

/** 開關仍開啟的入口數；鎖住設定，避免檢查後又被打開 */
async function anyEntryOpen(tx: Tx) {
  const forms = await tx.select({ isOpen: formSettings.isOpen }).from(formSettings).for('share');
  const booking = await tx.select({ isOpen: appointmentSettings.isOpen }).from(appointmentSettings).for('share');
  return [...forms, ...booking].some((setting) => setting.isOpen);
}

export async function closeAllEntries(actorId: string): Promise<{ ok: boolean }> {
  return db.transaction(async (tx) => {
    if (!(await findSuperadmin(tx, actorId))) return { ok: false };
    await tx.update(formSettings).set({ isOpen: false, updatedBy: actorId }).where(eq(formSettings.isOpen, true));
    await tx.update(appointmentSettings).set({ isOpen: false, updatedBy: actorId }).where(eq(appointmentSettings.isOpen, true));
    return { ok: true };
  });
}

function exportFileName(now: Date) {
  const stamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).format(now).replace(/[-:]/g, '').replace(' ', '-');
  return `heal-care-${stamp}.sql`;
}

/** 產生 SQL 檔並記錄雜湊；四張表取自同一個資料快照 */
export async function exportFormData(actorId: string, now = new Date()): Promise<ExportResult> {
  return db.transaction(async (tx) => {
    const actor = await findSuperadmin(tx, actorId);
    if (!actor) return { ok: false, reason: 'forbidden' } as const;
    if (await anyEntryOpen(tx)) return { ok: false, reason: 'still_open' } as const;
    const snapshot = await readSnapshot(tx);
    if (snapshot.total === 0) return { ok: false, reason: 'empty' } as const;
    const { file, fileSha256 } = buildSqlFile(snapshot, now);
    const fileName = exportFileName(now);
    await tx.insert(systemResetEvents).values({
      action: 'exported', actorId: actor.id, actorName: actor.name, fileName, fileSha256, dataSha256: snapshot.dataSha256, counts: snapshot.counts,
    });
    return { ok: true, file, fileName, fileSha256 } as const;
  }, { isolationLevel: 'repeatable read' });
}

/** 檔案須為系統產生且內容完整，資料也須與下載當時相同 */
async function verify(tx: Tx, actorId: string, fileSha256: string) {
  const actor = await findSuperadmin(tx, actorId);
  if (!actor) return { ok: false, reason: 'forbidden' } as const;
  if (await anyEntryOpen(tx)) return { ok: false, reason: 'still_open' } as const;
  const [exported] = await tx.select().from(systemResetEvents)
    .where(and(eq(systemResetEvents.action, 'exported'), eq(systemResetEvents.fileSha256, fileSha256))).limit(1);
  if (!exported) return { ok: false, reason: 'unknown_file' } as const;
  const snapshot = await readSnapshot(tx);
  if (snapshot.total === 0) return { ok: false, reason: 'empty' } as const;
  if (snapshot.dataSha256 !== exported.dataSha256) return { ok: false, reason: 'changed' } as const;
  return { ok: true, actor, exported, snapshot } as const;
}

export async function checkExportFile(actorId: string, fileSha256: string): Promise<CheckResult> {
  return db.transaction(async (tx) => {
    const result = await verify(tx, actorId, fileSha256);
    return result.ok ? { ok: true } as const : result;
  }, { isolationLevel: 'repeatable read' });
}

/** PostgreSQL：等待鎖定逾時、死結 */
const BUSY = new Set(['55P03', '40P01']);
const errorCode = (error: unknown): unknown =>
  error instanceof Error ? ('code' in error ? error.code : errorCode(error.cause)) : undefined;

export async function clearFormData(actorId: string, fileSha256: string, confirmation: string): Promise<ClearResult> {
  if (confirmation !== CLEAR_CONFIRMATION) return { ok: false, reason: 'not_confirmed' };
  try {
    return await db.transaction(async (tx) => {
      // 先確認身分，再鎖住四張表；取得鎖之後才讀取，核對的就是要刪除的內容
      if (!(await findSuperadmin(tx, actorId))) return { ok: false, reason: 'forbidden' } as const;
      await tx.execute(sql`set local lock_timeout = '10s'`);
      await tx.execute(sql`lock table ${sql.join(RESET_TABLES.map((table) => sql`${table}`), sql`, `)} in exclusive mode`);
      const result = await verify(tx, actorId, fileSha256);
      if (!result.ok) return result;
      const { actor, exported, snapshot } = result;

      await tx.delete(appointmentNotices);
      await tx.delete(appointments);
      await tx.delete(submissionEvents);
      await tx.delete(submissions);
      await tx.insert(systemResetEvents).values({
        action: 'cleared', actorId: actor.id, actorName: actor.name, fileName: exported.fileName,
        fileSha256, dataSha256: snapshot.dataSha256, counts: snapshot.counts,
      });
      return { ok: true, counts: snapshot.counts } as const;
    });
  } catch (error) {
    if (BUSY.has(String(errorCode(error)))) return { ok: false, reason: 'busy' };
    throw error;
  }
}

/** 頁面顯示用：目前筆數、仍開啟的入口與最近的紀錄 */
export async function getSystemOverview() {
  const [[forms], [events], [bookings], [notices], openForms, openBooking, history] = await Promise.all([
    db.select({ n: count() }).from(submissions),
    db.select({ n: count() }).from(submissionEvents),
    db.select({ n: count() }).from(appointments),
    db.select({ n: count() }).from(appointmentNotices),
    db.select({ formId: formSettings.formId }).from(formSettings).where(eq(formSettings.isOpen, true)),
    db.select({ id: appointmentSettings.id }).from(appointmentSettings).where(eq(appointmentSettings.isOpen, true)),
    db.select({
      id: systemResetEvents.id, action: systemResetEvents.action, actorName: systemResetEvents.actorName,
      fileName: systemResetEvents.fileName, counts: systemResetEvents.counts, createdAt: systemResetEvents.createdAt,
    }).from(systemResetEvents).orderBy(desc(systemResetEvents.createdAt)).limit(20),
  ]);
  const counts: SystemResetCounts = {
    submissions: forms.n, submission_events: events.n, appointments: bookings.n, appointment_notices: notices.n,
  };
  return { counts, openForms: openForms.map((row) => row.formId), bookingOpen: openBooking.length > 0, history };
}
