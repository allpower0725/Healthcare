import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { type SQLWrapper, and, asc, count, desc, eq, gt, ilike, inArray, like, ne, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '@/db';
import {
  type FormValues,
  type Submission,
  appointments,
  formSettings,
  SUBMISSION_STATUSES,
  type SubmissionAction,
  type SubmissionStatus,
  submissionEvents,
  submissions,
  users,
} from '@/db/schema';
import { APPOINTMENT_CATEGORY } from '@/lib/appointments/catalog';
import { appointmentListStatus, matchesAppointmentSubmission, type SubmissionIdentityColumns } from '@/lib/appointments/service';
import type { FormId } from '@/lib/forms/catalog';
import { getFormDef } from '@/lib/forms/defs';
import { sanitize, validateRules } from '@/lib/forms/engine';
import { rocToIso } from '@/lib/forms/format';
import { publicEditErrors } from '@/lib/forms/public-edit';
import { formStatus } from '@/lib/forms/settings';
import { PAGE_SIZE, SUBMISSION_LIST_FORMS, type SubmissionListFormId, type SubmissionQuery } from './query';

/** 民眾裝置自送出起 12 小時內可查看、退回修改（同原電子表單的暫存期限） */
export const DEVICE_TTL_MS = 12 * 60 * 60 * 1000;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function hashDeviceToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

const text = (values: FormValues, key: string) => {
  const v = values[key];
  return typeof v === 'string' ? v : '';
};

/** 列表查詢用的欄位，由民眾填寫內容帶入 */
function indexFields(values: FormValues) {
  return {
    idNo: text(values, 'profile.idNo'),
    name: text(values, 'profile.name'),
    birthDate: rocToIso(text(values, 'profile.birthY'), text(values, 'profile.birthM'), text(values, 'profile.birthD')),
  };
}

export async function logEvent(tx: Tx, submissionId: string, action: SubmissionAction, actorId: string | null = null) {
  await tx.insert(submissionEvents).values({ submissionId, action, actorId });
}

/* ---------- 民眾端 ---------- */

export type PublicSubmitResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'not_supported' | 'not_open' | 'not_found' | 'not_returned' | 'ambiguous' }
  | { ok: false; reason: 'invalid'; errors: Record<string, string> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ownsSubmission(row: Submission, deviceToken: string, now: Date) {
  return row.deviceTokenHash === hashDeviceToken(deviceToken)
    && row.deviceExpiresAt != null && row.deviceExpiresAt > now && row.status !== 'voided';
}

export function samePublicData(row: Submission, values: FormValues) {
  return isDeepStrictEqual(sanitize(getFormDef(row.formId)!, 'public', row.publicData), values);
}

/** 更新同一案件；只清除不再適用的院所欄位，其餘內容及填寫人資訊保留。呼叫前須鎖住原列。 */
export async function updateReturned(tx: Tx, row: Submission, values: FormValues, now: Date) {
  // 即使兩次送出落在同一毫秒，仍讓修改批次的識別時間前進。
  const submittedAt = new Date(Math.max(now.getTime(), row.publicSubmittedAt.getTime() + 1));
  await tx.update(submissions).set({
    status: 'submitted',
    ...indexFields(values),
    publicData: values,
    staffData: Object.keys(row.staffData).length ? sanitize(getFormDef(row.formId)!, 'staff', row.staffData, values) : row.staffData,
    publicSubmittedAt: submittedAt,
    deviceExpiresAt: row.deviceTokenHash ? new Date(now.getTime() + DEVICE_TTL_MS) : null,
    version: row.version + 1,
  }).where(eq(submissions.id, row.id));
  await logEvent(tx, row.id, 'resubmitted');
}

/** 新填寫與遺失編號的重試：原裝置的未完成案件優先續用，已完成案件不覆蓋。 */
export async function createPublicSubmission(
  formId: FormId,
  raw: unknown,
  deviceToken: string,
  now = new Date(),
  requestId?: string,
): Promise<PublicSubmitResult> {
  const def = getFormDef(formId);
  if (!def) return { ok: false, reason: 'not_supported' };
  if (requestId != null && !UUID.test(requestId)) return { ok: false, reason: 'not_found' };

  const values = sanitize(def, 'public', raw);
  const errors = validateRules(def.publicRules, values, now);
  if (Object.keys(errors).length > 0) return { ok: false, reason: 'invalid', errors };

  return db.transaction(async (tx) => {
    // 第一筆尚未存在時也須序列化相同案件的請求；交易結束自動釋放，適用交易模式連線池。
    const lockKey = createHash('sha256').update(JSON.stringify(['public-submit', hashDeviceToken(deviceToken), formId, indexFields(values).idNo]))
      .digest().readBigInt64BE(0).toString();
    await tx.execute(sql`select pg_advisory_xact_lock(${lockKey}::bigint)`);

    // 首次送出的 UUID 在請求前就保存在裝置上；回應遺失後重試也不會建立另一筆。
    if (requestId) {
      const known = await lockRow(tx, requestId);
      if (known) {
        if (!ownsSubmission(known, deviceToken, now) || known.formId !== formId || known.idNo !== indexFields(values).idNo
          || await linkedAppointment(tx, known.id)) {
          return { ok: false, reason: 'not_found' } as const;
        }
        if (known.status !== 'returned' && samePublicData(known, values)) return { ok: true, id: known.id } as const;
        return { ok: false, reason: 'not_returned' } as const;
      }
    }

    const existing = await tx.select().from(submissions).where(and(
      eq(submissions.formId, formId), eq(submissions.idNo, indexFields(values).idNo),
      eq(submissions.deviceTokenHash, hashDeviceToken(deviceToken)), gt(submissions.deviceExpiresAt, now),
      inArray(submissions.status, ['submitted', 'returned']),
      standaloneSubmission(),
    )).limit(2).for('update');
    // 歷史重複案件需由人員比對，不任選一筆覆蓋或自動合併。
    if (existing.length > 1) return { ok: false, reason: 'ambiguous' } as const;
    const current = existing[0];
    if (current) {
      if (current.publicData['profile.idType'] !== values['profile.idType']) {
        return { ok: false, reason: 'invalid', errors: { 'profile.idNo': '證件種類與原表單不一致，請使用原本的證件種類。' } } as const;
      }
      if (current.status === 'returned') {
        await updateReturned(tx, current, values, now);
        return { ok: true, id: current.id } as const;
      }
      if (samePublicData(current, values)) return { ok: true, id: current.id } as const;
      return { ok: false, reason: 'not_returned' } as const;
    }

    const [setting] = await tx.select().from(formSettings).where(eq(formSettings.formId, formId));
    if (!setting || formStatus(setting, now) !== 'open') return { ok: false, reason: 'not_open' } as const;
    const [row] = await tx
      .insert(submissions)
      .values({
        id: requestId,
        formId,
        status: 'submitted',
        ...indexFields(values),
        publicData: values,
        deviceTokenHash: hashDeviceToken(deviceToken),
        deviceExpiresAt: new Date(now.getTime() + DEVICE_TTL_MS),
        publicSubmittedAt: now,
      })
      .onConflictDoNothing({ target: submissions.id })
      .returning({ id: submissions.id });
    // 其他裝置占用相同 UUID 時不洩漏資料，也不另建一筆。
    if (!row) return { ok: false, reason: 'not_found' } as const;
    await logEvent(tx, row.id, 'submitted');
    return { ok: true, id: row.id } as const;
  });
}

/** 暫存編號遺失時，只恢復這個有效裝置唯一一份相同身分、同種類的未完成案件。 */
export async function findRecoverableSubmission(formId: FormId, idNo: string, deviceToken: string, now = new Date()) {
  const rows = await db.select().from(submissions).where(and(
    eq(submissions.formId, formId), eq(submissions.idNo, idNo.toUpperCase().replace(/\s+/g, '')),
    eq(submissions.deviceTokenHash, hashDeviceToken(deviceToken)), gt(submissions.deviceExpiresAt, now),
    inArray(submissions.status, ['submitted', 'returned']),
    standaloneSubmission(),
  )).limit(2);
  return rows.length === 1 ? rows[0] : null;
}

/** 持有憑證的裝置、12 小時內才看得到；已作廢的視同沒有 */
export async function getDeviceSubmission(id: string, deviceToken: string, now = new Date()) {
  const [row] = await db
    .select({
      id: submissions.id,
      formId: submissions.formId,
      status: submissions.status,
      publicData: submissions.publicData,
      publicSubmittedAt: submissions.publicSubmittedAt,
      deviceExpiresAt: submissions.deviceExpiresAt,
    })
    .from(submissions)
    .where(and(eq(submissions.id, id), eq(submissions.deviceTokenHash, hashDeviceToken(deviceToken)), standaloneSubmission()));
  if (!row || row.status === 'voided' || !row.deviceExpiresAt || row.deviceExpiresAt <= now) return null;
  return row;
}

/** 這個裝置 12 小時內送出過的某張表單（表單關閉後仍可回來查看、退回修改） */
export async function findDeviceSubmissions(formId: FormId, deviceToken: string, now = new Date()) {
  const rows = await db
    .select({ id: submissions.id, status: submissions.status, deviceExpiresAt: submissions.deviceExpiresAt })
    .from(submissions)
    .where(
      and(
        eq(submissions.formId, formId),
        eq(submissions.deviceTokenHash, hashDeviceToken(deviceToken)),
        ne(submissions.status, 'voided'),
        standaloneSubmission(),
      ),
    );
  return rows.filter((row) => row.deviceExpiresAt && row.deviceExpiresAt > now);
}

export type DeviceActionResult = { ok: true } | { ok: false; reason: 'not_found' | 'locked' | 'not_returned' | 'conflict' };

/** 民眾按「退回修改」：只有「民眾已送出」能退回；院所已確認送出時鎖定 */
export async function returnToPublic(id: string, deviceToken: string, now = new Date()): Promise<DeviceActionResult> {
  const current = await getDeviceSubmission(id, deviceToken, now);
  if (!current) return { ok: false, reason: 'not_found' };
  if (current.status === 'completed') return { ok: false, reason: 'locked' };
  if (current.status !== 'submitted') return { ok: true };

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(submissions)
      .set({ status: 'returned', version: sql`${submissions.version} + 1` })
      .where(and(eq(submissions.id, id), eq(submissions.status, 'submitted'), standaloneSubmission()))
      .returning({ id: submissions.id });
    if (updated.length === 0) return { ok: false, reason: 'locked' } as const;
    await logEvent(tx, id, 'returned');
    return { ok: true } as const;
  });
}

/** 退回修改後再次送出：不受開放時間限制；身分證號維持原本的值 */
export async function resubmitPublic(
  id: string,
  deviceToken: string,
  raw: unknown,
  now = new Date(),
  previousSubmittedAt?: string,
): Promise<DeviceActionResult | (PublicSubmitResult & { ok: false })> {
  return db.transaction(async (tx) => {
    const current = await lockRow(tx, id);
    if (!current || !ownsSubmission(current, deviceToken, now) || await linkedAppointment(tx, id)) {
      return { ok: false, reason: 'not_found' } as const;
    }
    const def = getFormDef(current.formId);
    if (!def) return { ok: false, reason: 'not_supported' } as const;
    const values = { ...sanitize(def, 'public', raw), 'profile.idNo': current.idNo, 'profile.idType': current.publicData['profile.idType'] ?? '' };
    const errors = validateRules(def.publicRules, values, now);
    if (Object.keys(errors).length > 0) return { ok: false, reason: 'invalid', errors } as const;

    if (current.status !== 'returned') {
      // 僅將已成功處理的相同內容視為重試，不讓晚到的請求覆蓋已提交／已完成的資料。
      if (previousSubmittedAt && previousSubmittedAt !== current.publicSubmittedAt.toISOString() && samePublicData(current, values)) {
        return { ok: true } as const;
      }
      return { ok: false, reason: 'not_returned' } as const;
    }
    if (previousSubmittedAt && previousSubmittedAt !== current.publicSubmittedAt.toISOString()) {
      return { ok: false, reason: 'conflict' } as const;
    }
    await updateReturned(tx, current, values, now);
    return { ok: true } as const;
  });
}

/* ---------- 後台 ---------- */

export type StaffActionResult =
  | { ok: true; version: number }
  | { ok: false; reason: 'forbidden' | 'not_found' | 'conflict' | 'locked' | 'not_ready' | 'invalid_status' };

async function isActiveUser(tx: Tx, actorId: string) {
  const [actor] = await tx.select({ status: users.status }).from(users).where(eq(users.id, actorId));
  return actor?.status === 'active';
}

export async function lockRow(tx: Tx, id: string) {
  const [row] = await tx.select().from(submissions).where(eq(submissions.id, id)).for('update');
  return row;
}

async function linkedAppointment(tx: Tx, id: string) {
  const [row] = await tx.select({ id: appointments.id }).from(appointments).where(eq(appointments.submissionId, id));
  return row;
}

/** 暫存院所區；民眾已送出或修改中才能編輯，版本不符（別人已更新）時擋下 */
export async function saveStaffData(actorId: string, id: string, version: number, raw: unknown): Promise<StaffActionResult> {
  return db.transaction(async (tx) => {
    if (!(await isActiveUser(tx, actorId))) return { ok: false, reason: 'forbidden' } as const;
    const row = await lockRow(tx, id);
    if (!row) return { ok: false, reason: 'not_found' } as const;
    if (await linkedAppointment(tx, id)) return { ok: false, reason: 'invalid_status' } as const;
    if (row.status !== 'submitted' && row.status !== 'returned') return { ok: false, reason: 'locked' } as const;
    if (row.version !== version) return { ok: false, reason: 'conflict' } as const;
    const def = getFormDef(row.formId);
    if (!def) return { ok: false, reason: 'not_found' } as const;

    const [updated] = await tx
      .update(submissions)
      .set({
        staffData: sanitize(def, 'staff', raw, row.publicData),
        staffUpdatedBy: actorId,
        staffUpdatedAt: new Date(),
        version: row.version + 1,
      })
      .where(eq(submissions.id, id))
      .returning({ version: submissions.version });
    return { ok: true, version: updated.version } as const;
  });
}

export type PublicEditResult = StaffActionResult | { ok: false; reason: 'invalid'; errors: Record<string, string> };

/**
 * 管理者修改民眾填寫內容：只限待院所確認（submitted）的案件，狀態與民眾送出時間不變。
 * 證件種類與號碼固定；預約附的勞工表須待院所確認，且姓名、生日須與預約一致，所以一併固定。
 */
export async function savePublicData(actorId: string, id: string, version: number, raw: unknown, now = new Date()): Promise<PublicEditResult> {
  return db.transaction(async (tx) => {
    const [actor] = await tx.select({ role: users.role, status: users.status }).from(users).where(eq(users.id, actorId)).for('share');
    if (!actor || actor.status !== 'active' || actor.role === 'staff') return { ok: false, reason: 'forbidden' } as const;
    // 與確認預約、民眾修改相同，先鎖預約再鎖表單，避免互相等待。
    const [booking] = await tx.select({ status: appointments.status }).from(appointments).where(eq(appointments.submissionId, id)).for('update');
    const row = await lockRow(tx, id);
    if (!row) return { ok: false, reason: 'not_found' } as const;
    if (row.status !== 'submitted' || (booking && booking.status !== 'pending')) return { ok: false, reason: 'invalid_status' } as const;
    if (row.version !== version) return { ok: false, reason: 'conflict' } as const;
    const def = getFormDef(row.formId);
    if (!def) return { ok: false, reason: 'not_found' } as const;

    const fixed = ['profile.idType', ...(booking ? ['profile.name', 'profile.birthY', 'profile.birthM', 'profile.birthD'] : [])];
    const values = {
      ...sanitize(def, 'public', raw),
      ...Object.fromEntries(fixed.map((key) => [key, row.publicData[key] ?? ''])),
      'profile.idNo': row.idNo,
    };
    // 沒有實際異動時不寫入，保留原資料（含舊案件的簽名）與操作紀錄。
    if (samePublicData(row, values)) return { ok: true, version: row.version } as const;
    const errors = publicEditErrors(def, row.publicData, values, now);
    if (Object.keys(errors).length > 0) return { ok: false, reason: 'invalid', errors } as const;

    const [updated] = await tx
      .update(submissions)
      .set({
        ...indexFields(values),
        publicData: values,
        // 只清除因此不再適用的院所欄位
        staffData: Object.keys(row.staffData).length ? sanitize(def, 'staff', row.staffData, values) : row.staffData,
        version: row.version + 1,
      })
      .where(eq(submissions.id, id))
      .returning({ version: submissions.version });
    await logEvent(tx, id, 'edited', actorId);
    return { ok: true, version: updated.version } as const;
  });
}

/** 確認送出：一併存入院所區，之後整張表單鎖定 */
export async function completeSubmission(
  actorId: string,
  id: string,
  version: number,
  raw: unknown,
): Promise<StaffActionResult> {
  return db.transaction(async (tx) => {
    if (!(await isActiveUser(tx, actorId))) return { ok: false, reason: 'forbidden' } as const;
    const row = await lockRow(tx, id);
    if (!row) return { ok: false, reason: 'not_found' } as const;
    if (await linkedAppointment(tx, id)) return { ok: false, reason: 'invalid_status' } as const;
    if (row.status === 'returned') return { ok: false, reason: 'not_ready' } as const;
    if (row.status !== 'submitted') return { ok: false, reason: 'invalid_status' } as const;
    if (row.version !== version) return { ok: false, reason: 'conflict' } as const;
    const def = getFormDef(row.formId);
    if (!def) return { ok: false, reason: 'not_found' } as const;

    const now = new Date();
    const [updated] = await tx
      .update(submissions)
      .set({
        status: 'completed',
        staffData: sanitize(def, 'staff', raw, row.publicData),
        staffUpdatedBy: actorId,
        staffUpdatedAt: now,
        completedBy: actorId,
        completedAt: now,
        version: row.version + 1,
      })
      .where(eq(submissions.id, id))
      .returning({ version: submissions.version });
    await logEvent(tx, id, 'completed', actorId);
    return { ok: true, version: updated.version } as const;
  });
}

const TRANSITIONS = {
  reopen: { from: ['completed'], to: 'submitted', event: 'reopened' },
  void: { from: ['submitted', 'returned'], to: 'voided', event: 'voided' },
  restore: { from: ['voided'], to: 'submitted', event: 'restored' },
} as const satisfies Record<string, { from: readonly SubmissionStatus[]; to: SubmissionStatus; event: SubmissionAction }>;

async function transition(actorId: string, id: string, kind: keyof typeof TRANSITIONS): Promise<StaffActionResult> {
  const { from, to, event } = TRANSITIONS[kind];
  return db.transaction(async (tx) => {
    if (!(await isActiveUser(tx, actorId))) return { ok: false, reason: 'forbidden' } as const;
    const row = await lockRow(tx, id);
    if (!row) return { ok: false, reason: 'not_found' } as const;
    if (await linkedAppointment(tx, id)) return { ok: false, reason: 'invalid_status' } as const;
    if (!(from as readonly SubmissionStatus[]).includes(row.status)) return { ok: false, reason: 'invalid_status' } as const;

    const [updated] = await tx
      .update(submissions)
      .set({
        status: to,
        version: row.version + 1,
        // 取消送出後清掉完成資訊，完整經過留在操作紀錄
        ...(kind === 'reopen' ? { completedBy: null, completedAt: null } : {}),
      })
      .where(eq(submissions.id, id))
      .returning({ version: submissions.version });
    await logEvent(tx, id, event, actorId);
    return { ok: true, version: updated.version } as const;
  });
}

/** 取消送出：回到「民眾已送出」，民眾的退回修改恢復可用 */
export const reopenSubmission = (actorId: string, id: string) => transition(actorId, id, 'reopen');
/** 作廢（處理重複送出）；只限尚未完成的資料 */
export const voidSubmission = (actorId: string, id: string) => transition(actorId, id, 'void');
/** 復原作廢 */
export const restoreSubmission = (actorId: string, id: string) => transition(actorId, id, 'restore');

const updater = alias(users, 'updater');
const completer = alias(users, 'completer');

/** 後台單筆頁 */
export async function getSubmission(id: string) {
  const [row] = await db
    .select({
      submission: submissions,
      staffUpdatedByName: updater.name,
      completedByName: completer.name,
      appointmentId: appointments.id,
      appointmentStatus: appointments.status,
    })
    .from(submissions)
    .leftJoin(updater, eq(submissions.staffUpdatedBy, updater.id))
    .leftJoin(completer, eq(submissions.completedBy, completer.id))
    .leftJoin(appointments, eq(appointments.submissionId, submissions.id))
    .where(eq(submissions.id, id));
  if (!row) return null;
  return {
    ...row.submission, staffUpdatedByName: row.staffUpdatedByName, completedByName: row.completedByName,
    appointmentId: row.appointmentId, appointmentStatus: row.appointmentStatus,
  };
}

function standaloneSubmission(form: SubmissionIdentityColumns = submissions) {
  return notExists(db.select({ id: appointments.id }).from(appointments).where(matchesAppointmentSubmission(form)));
}

/** 協同完成各狀態的筆數（後台首頁提醒用）。 */
export async function countSubmissionsByStatus() {
  const rows = await db
    .select({ status: submissions.status, n: count() })
    .from(submissions)
    .where(standaloneSubmission())
    .groupBy(submissions.status)
    .unionAll(db.select({ status: appointmentListStatus, n: count() }).from(appointments).groupBy(appointments.status));
  const counts: Record<SubmissionStatus, number> = { submitted: 0, returned: 0, completed: 0, voided: 0 };
  for (const row of rows) counts[row.status] += row.n;
  return counts;
}

/** 操作紀錄（民眾操作時 actorName 為 null） */
export async function listEvents(id: string) {
  return db
    .select({ action: submissionEvents.action, createdAt: submissionEvents.createdAt, actorName: users.name })
    .from(submissionEvents)
    .leftJoin(users, eq(submissionEvents.actorId, users.id))
    .where(eq(submissionEvents.submissionId, id))
    .orderBy(asc(submissionEvents.id));
}

const UNFINISHED: SubmissionStatus[] = ['submitted', 'returned'];

/** 同一人、同一表單的其他未完成資料（重複送出提示） */
export async function findDuplicates(id: string) {
  const [row] = await db
    .select({ idNo: submissions.idNo, formId: submissions.formId, status: submissions.status })
    .from(submissions)
    .where(and(eq(submissions.id, id), standaloneSubmission()));
  if (!row || !UNFINISHED.includes(row.status)) return [];
  return db
    .select({ id: submissions.id, status: submissions.status, publicSubmittedAt: submissions.publicSubmittedAt })
    .from(submissions)
    .where(
      and(
        eq(submissions.idNo, row.idNo),
        eq(submissions.formId, row.formId),
        ne(submissions.id, id),
        inArray(submissions.status, UNFINISHED),
        standaloneSubmission(),
      ),
    )
    .orderBy(desc(submissions.publicSubmittedAt));
}

/** LIKE 的 %、_、\ 當一般字元 */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** 依表單、狀態的固定順序排序（不是依代號的字母順序） */
const orderOf = (values: readonly string[], column: SQLWrapper) =>
  sql`array_position(array[${sql.join(values.map((value) => sql`${value}`), sql`, `)}]::text[], ${column})`;

/**
 * 協同完成列表：篩選（姓名／身分證號部分比對、表單、狀態；條件同時成立）、排序、分頁。
 * 表單與狀態只列出勾選的，任一組全不勾就沒有資料。
 * duplicates 為同一人同表單其他未完成的筆數。
 */
export async function searchSubmissions(q: SubmissionQuery) {
  if (!q.forms.length || !q.statuses.length) return { rows: [], total: 0, pages: 1 };

  const other = alias(submissions, 'other_submission');
  const duplicateCount = db.select({ n: count() }).from(other).where(and(
    eq(other.idNo, submissions.idNo),
    eq(other.formId, submissions.formId),
    ne(other.id, submissions.id),
    inArray(other.status, UNFINISHED),
    standaloneSubmission(other),
  ));
  const forms = db.select({
    id: submissions.id,
    formId: sql<SubmissionListFormId>`${submissions.formId}`.as('form_id'),
    status: submissions.status,
    idNo: submissions.idNo,
    name: submissions.name,
    publicSubmittedAt: submissions.publicSubmittedAt,
    completedAt: submissions.completedAt,
    createdAt: submissions.createdAt,
    printSubmissionId: sql<string | null>`${submissions.id}`.as('print_submission_id'),
    duplicates: sql<number>`case when ${inArray(submissions.status, UNFINISHED)} then (${duplicateCount}) else 0 end`
      .mapWith(Number).as('duplicates'),
  }).from(submissions).where(standaloneSubmission());
  const bookings = db.select({
    id: appointments.id,
    formId: sql<SubmissionListFormId>`${APPOINTMENT_CATEGORY}::text`.as('form_id'),
    status: appointmentListStatus.as('status'),
    idNo: appointments.idNo,
    name: appointments.name,
    publicSubmittedAt: appointments.createdAt,
    completedAt: appointments.confirmedAt,
    createdAt: appointments.createdAt,
    printSubmissionId: sql<string | null>`case when ${appointments.status} <> 'cancelled' and ${submissions.status} <> 'voided'
      then ${submissions.id} end`.as('print_submission_id'),
    duplicates: sql<number>`0`.as('duplicates'),
  }).from(appointments).leftJoin(submissions, matchesAppointmentSubmission());

  const records = db.$with('collaboration_rows').as(forms.unionAll(bookings));
  const where = and(
    q.forms.length < SUBMISSION_LIST_FORMS.length ? inArray(records.formId, q.forms) : undefined,
    q.statuses.length < SUBMISSION_STATUSES.length ? inArray(records.status, q.statuses) : undefined,
    q.idNo ? /\d/.test(q.idNo)
      ? like(records.idNo, `%${escapeLike(q.idNo)}%`)
      : ilike(records.name, `%${escapeLike(q.idNo)}%`) : undefined,
  );

  const direction = q.dir === 'asc' ? sql`asc` : sql`desc`;
  const primary = {
    form: sql`${orderOf(SUBMISSION_LIST_FORMS, records.formId)} ${direction}`,
    status: sql`${orderOf(SUBMISSION_STATUSES, records.status)} ${direction}`,
    name: sql`${records.name} ${direction}`,
    idNo: sql`${records.idNo} ${direction}`,
    submitted: sql`${records.publicSubmittedAt} ${direction}`,
    // 尚未完成的排在最後
    completed: sql`${records.completedAt} ${direction} nulls last`,
  }[q.sort];

  const [[{ total }], rows] = await Promise.all([
    db.with(records).select({ total: count() }).from(records).where(where),
    db.with(records).select({
      id: records.id,
      formId: records.formId,
      status: records.status,
      idNo: records.idNo,
      name: records.name,
      publicSubmittedAt: records.publicSubmittedAt,
      completedAt: records.completedAt,
      printSubmissionId: records.printSubmissionId,
      duplicates: records.duplicates,
    })
      .from(records)
      .where(where)
      .orderBy(primary, desc(records.publicSubmittedAt), desc(records.createdAt), desc(records.id), asc(records.formId))
      .limit(PAGE_SIZE)
      .offset((q.page - 1) * PAGE_SIZE),
  ]);

  return { rows, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}
