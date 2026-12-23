import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { APPOINTMENT_PACKAGE_CODES, APPOINTMENT_STATUSES } from '../lib/appointments/catalog';
import { FORM_IDS } from '../lib/forms/catalog';
import { CAPTCHA_DIAGNOSTIC_CODES, type CaptchaDiagnosticDetails } from '../lib/security/captcha-diagnostics';
import { PUBLIC_CAPTCHA_ACTIONS } from '../lib/security/public-protection';

export const USER_ROLES = ['superadmin', 'admin', 'staff'] as const;
export const USER_STATUSES = ['pending', 'active', 'rejected', 'disabled'] as const;
export const SESSION_PURPOSES = ['full', 'bind_google'] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];
export type SessionPurpose = (typeof SESSION_PURPOSES)[number];

// 所有資料表都開啟 RLS 且不設 policy：Supabase 公開 API（anon／authenticated）讀寫不到；
// 程式以資料表擁有者連線，不受 RLS 限制
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
// 僅接受程式內固定代碼；DDL CHECK 不可使用查詢參數。
const fixedCodes = (values: readonly string[]) => sql.raw(values.map(value => `'${value.replaceAll("'", "''")}'`).join(', '));
export const healCare = pgSchema('heal_care');

/** 安全驗證專用紀錄：不與民眾、問卷、裝置或 IP 關聯。 */
export const securityVerificationEvents = healCare.table('security_verification_events', {
  id: uuid('id').primaryKey(),
  occurredAt: timestamptz('occurred_at').notNull().defaultNow(),
  action: text('action').notNull(),
  source: text('source', { enum: ['client', 'server'] }).notNull(),
  outcome: text('outcome', { enum: ['accepted', 'rejected', 'unavailable'] }).notNull(),
  code: text('code', { enum: CAPTCHA_DIAGNOSTIC_CODES }).notNull(),
  details: jsonb('details').$type<CaptchaDiagnosticDetails>().notNull().default({}),
  deploymentId: text('deployment_id'),
}, t => [
  index('security_verification_events_time_idx').on(t.occurredAt),
  check('security_verification_events_action_check', sql`${t.action} in (${fixedCodes([...Object.values(PUBLIC_CAPTCHA_ACTIONS), 'unknown_action'])})`),
  check('security_verification_events_source_check', sql`${t.source} in ('client', 'server')`),
  check('security_verification_events_outcome_check', sql`${t.outcome} in ('accepted', 'rejected', 'unavailable')`),
  check('security_verification_events_code_check', sql`${t.code} in (${fixedCodes(CAPTCHA_DIAGNOSTIC_CODES)})`),
  check('security_verification_events_details_check', sql`jsonb_typeof(${t.details}) = 'object' and (${t.details} - ARRAY['score','minScore','tokenValid','invalidReason','tokenAgeMs','actionMatches','hostnameAllowed','httpStatus','riskReasons']::text[]) = '{}'::jsonb`),
]).enableRLS();

/** 後台使用者（院所人員） */
export const users = healCare.table(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    role: text('role', { enum: USER_ROLES }).notNull().default('staff'),
    status: text('status', { enum: USER_STATUSES }).notNull().default('pending'),
    /** Google 帳號唯一 ID；最高管理者綁定前為 NULL */
    googleSub: text('google_sub').unique(),
    /** 小寫；最高管理者綁定前為 NULL */
    email: text('email').unique(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    reviewedBy: uuid('reviewed_by').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamptz('reviewed_at'),
    lastLoginAt: timestamptz('last_login_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('users_role_check', sql`${t.role} in ('superadmin', 'admin', 'staff')`),
    check('users_status_check', sql`${t.status} in ('pending', 'active', 'rejected', 'disabled')`),
    // 最高管理者只能有一位
    uniqueIndex('users_one_superadmin').on(t.role).where(sql`${t.role} = 'superadmin'`),
  ],
).enableRLS();

/** 登入 session；cookie 只放隨機 token，這裡只存 SHA-256 */
export const sessions = healCare.table(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose', { enum: SESSION_PURPOSES }).notNull().default('full'),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    check('sessions_purpose_check', sql`${t.purpose} in ('full', 'bind_google')`),
    index('sessions_user_idx').on(t.userId),
  ],
).enableRLS();

/** 每張表單的開放設定；7 筆由 migration 建立，預設關閉 */
export const formSettings = healCare.table(
  'form_settings',
  {
    formId: text('form_id', { enum: FORM_IDS }).primaryKey(),
    /** 開放開關 */
    isOpen: boolean('is_open').notNull().default(false),
    /** NULL：開關打開就開放 */
    opensAt: timestamptz('opens_at'),
    /** NULL：不設結束時間 */
    closesAt: timestamptz('closes_at'),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('form_settings_form_id_check', sql`${t.formId} in ('hpv', 'pap', 'oral', 'hp', 'fit', 'adult', 'labor')`),
    check(
      'form_settings_period_check',
      sql`${t.opensAt} is null or ${t.closesAt} is null or ${t.opensAt} < ${t.closesAt}`,
    ),
  ],
).enableRLS();

export const SUBMISSION_STATUSES = ['submitted', 'returned', 'completed', 'voided'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const SUBMISSION_ACTIONS = [
  'submitted',
  'returned',
  'resubmitted',
  'completed',
  'reopened',
  'voided',
  'restored',
  'edited',
] as const;
export type SubmissionAction = (typeof SUBMISSION_ACTIONS)[number];

/** 表單欄位值：文字／單選為字串，複選為字串陣列 */
export type FormValues = Record<string, string | string[]>;

/**
 * 民眾送出的表單；同一案件退回修改後更新原筆，新次服務使用新編號。
 * submitted 民眾已送出／returned 民眾修改中／completed 院所已送出（鎖定）／voided 已作廢
 */
export const submissions = healCare.table(
  'submissions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    formId: text('form_id', { enum: FORM_IDS }).notNull(),
    status: text('status', { enum: SUBMISSION_STATUSES }).notNull(),
    /** 列表查詢用，送出時由民眾資料帶入（身分證號一律大寫） */
    idNo: text('id_no').notNull(),
    name: text('name').notNull(),
    birthDate: date('birth_date'),
    /** 民眾填寫內容（含送出當下的基本資料與簽名圖） */
    publicData: jsonb('public_data').$type<FormValues>().notNull(),
    /** 院所填寫內容 */
    staffData: jsonb('staff_data').$type<FormValues>().notNull().default({}),
    /** 民眾裝置憑證（只存 SHA-256）；持有憑證的裝置才能查看、退回修改 */
    deviceTokenHash: text('device_token_hash'),
    deviceExpiresAt: timestamptz('device_expires_at'),
    publicSubmittedAt: timestamptz('public_submitted_at').notNull(),
    staffUpdatedBy: uuid('staff_updated_by').references(() => users.id, { onDelete: 'set null' }),
    staffUpdatedAt: timestamptz('staff_updated_at'),
    completedBy: uuid('completed_by').references(() => users.id, { onDelete: 'set null' }),
    completedAt: timestamptz('completed_at'),
    /** 每次修改加 1；兩人同時編輯時，後存的會被擋下 */
    version: integer('version').notNull().default(1),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check('submissions_form_id_check', sql`${t.formId} in ('hpv', 'pap', 'oral', 'hp', 'fit', 'adult', 'labor')`),
    check('submissions_status_check', sql`${t.status} in ('submitted', 'returned', 'completed', 'voided')`),
    index('submissions_id_no_idx').on(t.idNo),
    index('submissions_form_status_idx').on(t.formId, t.status),
    index('submissions_created_idx').on(t.createdAt.desc()),
    index('submissions_submitted_at_idx').on(t.publicSubmittedAt.desc()),
    index('submissions_completed_at_idx').on(t.completedAt),
    index('submissions_device_idx').on(t.deviceTokenHash),
  ],
).enableRLS();

/** 送出、退回修改、確認送出、取消送出、作廢、復原、管理者修改民眾資料的紀錄；民眾操作時 actor_id 為 NULL */
export const submissionEvents = healCare.table(
  'submission_events',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    submissionId: uuid('submission_id')
      .notNull()
      .references(() => submissions.id, { onDelete: 'cascade' }),
    action: text('action', { enum: SUBMISSION_ACTIONS }).notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    check(
      'submission_events_action_check',
      sql`${t.action} in ('submitted', 'returned', 'resubmitted', 'completed', 'reopened', 'voided', 'restored', 'edited')`,
    ),
    index('submission_events_submission_idx').on(t.submissionId),
  ],
).enableRLS();

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type FormSetting = typeof formSettings.$inferSelect;
export type Submission = typeof submissions.$inferSelect;

/** 預約可獨立開關，收件地址供院所管理與排程寄信使用。 */
export const appointmentSettings = healCare.table(
  'appointment_settings',
  {
    id: integer('id').primaryKey().default(1),
    isOpen: boolean('is_open').notNull().default(false),
    recipients: text('recipients').array().notNull().default(sql`'{}'::text[]`),
    bookingMinDays: integer('booking_min_days').notNull().default(15),
    bookingMaxDays: integer('booking_max_days').notNull().default(90),
    closedDates: date('closed_dates').array().notNull().default(sql`'{}'::date[]`),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamptz('updated_at').notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    check('appointment_settings_singleton_check', sql`${t.id} = 1`),
    check('appointment_settings_booking_days_check',
      sql`${t.bookingMinDays} between 1 and 365 and ${t.bookingMaxDays} between ${t.bookingMinDays} and 365`),
  ],
).enableRLS();

/** 預約可以先成立案件，之後再關聯一份勞工健康檢查表。 */
export const appointments = healCare.table(
  'appointments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idNo: text('id_no').notNull(),
    name: text('name').notNull(),
    birthDate: date('birth_date').notNull(),
    appointmentDate: date('appointment_date').notNull(),
    packageCode: text('package_code', { enum: APPOINTMENT_PACKAGE_CODES }).notNull(),
    status: text('status', { enum: APPOINTMENT_STATUSES }).notNull().default('pending'),
    submissionId: uuid('submission_id').references(() => submissions.id, { onDelete: 'restrict' }).unique(),
    // 沿用原有實體欄位，驗證原瀏覽器的裝置憑證。
    deviceAccessHash: text('management_code_hash'),
    confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'set null' }),
    confirmedAt: timestamptz('confirmed_at'),
    cancelledAt: timestamptz('cancelled_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    check('appointments_package_check', sql`${t.packageCode} in ('new_worker', 'new_worker_hbv', 'food_service', 'in_service')`),
    check('appointments_status_check', sql`${t.status} in ('pending', 'confirmed', 'cancelled')`),
    index('appointments_identity_idx').on(t.idNo, t.birthDate, t.createdAt.desc()),
    index('appointments_date_status_idx').on(t.appointmentDate, t.status),
    index('appointments_status_created_idx').on(t.status, t.createdAt.desc()),
  ],
).enableRLS();

/** 每筆預約對每位收件人一筆投遞紀錄，摘要批次共用 batchId。 */
export const appointmentNotices = healCare.table(
  'appointment_notices',
  {
    appointmentId: uuid('appointment_id').notNull().references(() => appointments.id, { onDelete: 'restrict' }),
    recipient: text('recipient').notNull(),
    status: text('status', { enum: ['sending', 'sent', 'failed', 'uncertain'] }).notNull(),
    batchId: uuid('batch_id').notNull(),
    attemptedAt: timestamptz('attempted_at').notNull().defaultNow(),
    sentAt: timestamptz('sent_at'),
    messageId: text('message_id'),
    lastErrorCode: text('last_error_code'),
  },
  (t) => [
    primaryKey({ columns: [t.appointmentId, t.recipient] }),
    check('appointment_notices_status_check', sql`${t.status} in ('sending', 'sent', 'failed', 'uncertain')`),
    index('appointment_notices_batch_idx').on(t.batchId),
    index('appointment_notices_recipient_idx').on(t.recipient, t.attemptedAt.desc()),
  ],
).enableRLS();

export type AppointmentSetting = typeof appointmentSettings.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;

export const appointmentAttemptLimits = healCare.table(
  'appointment_attempt_limits',
  {
    keyHash: text('key_hash').primaryKey(),
    attempts: integer('attempts').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
  },
  (t) => [index('appointment_attempt_limits_expiry_idx').on(t.expiresAt)],
).enableRLS();

export const SYSTEM_RESET_ACTIONS = ['exported', 'cleared'] as const;
/** 各資料表的筆數 */
export type SystemResetCounts = Record<'submissions' | 'submission_events' | 'appointments' | 'appointment_notices', number>;

/** 系統設置的下載與清空紀錄；不含民眾資料，清空時保留。 */
export const systemResetEvents = healCare.table(
  'system_reset_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    action: text('action', { enum: SYSTEM_RESET_ACTIONS }).notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    /** 操作當時的姓名，帳號移除後仍可追查 */
    actorName: text('actor_name').notNull(),
    fileName: text('file_name').notNull(),
    /** 整個 SQL 檔的 SHA-256，用來核對選回的檔案 */
    fileSha256: text('file_sha256').notNull(),
    /** 只計算資料內容，用來判斷下載後是否有異動 */
    dataSha256: text('data_sha256').notNull(),
    counts: jsonb('counts').$type<SystemResetCounts>().notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [
    check('system_reset_events_action_check', sql`${t.action} in ('exported', 'cleared')`),
    index('system_reset_events_created_idx').on(t.createdAt.desc()),
  ],
).enableRLS();
