import { createHash } from 'node:crypto';
import { getTableColumns, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import journal from '../../../drizzle/heal-care/meta/_journal.json';
import type { db } from '@/db';
import { appointmentNotices, appointments, submissionEvents, submissions, type SystemResetCounts, users } from '@/db/schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 依外鍵順序：先寫入被參照的資料表；清空時反向 */
export const RESET_TABLES = [submissions, submissionEvents, appointments, appointmentNotices] as const;

/** standard_conforming_strings 開啟時，只有單引號需要跳脫 */
const literal = (value: string | null) => (value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`);
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

export type DataSnapshot = { body: string; counts: SystemResetCounts; total: number; dataSha256: string };

/** 讀出四張表並轉成 INSERT；相同資料必定產生相同內容，才能用雜湊判斷是否有異動 */
export async function readSnapshot(tx: Tx): Promise<DataSnapshot> {
  await tx.execute(sql`set local time zone 'UTC'`);
  await tx.execute(sql`set local datestyle = 'ISO, YMD'`);
  const parts: string[] = [];
  const counts = {} as SystemResetCounts;
  for (const table of RESET_TABLES) {
    const { name, foreignKeys, primaryKeys } = getTableConfig(table);
    const columns = Object.values(getTableColumns(table));
    // 人員不匯出：還原時對應現有帳號，找不到就留空
    const userColumns = new Set(foreignKeys.map((fk) => fk.reference())
      .filter((ref) => ref.foreignTable === users).flatMap((ref) => ref.columns.map((column) => column.name)));
    const keys = columns.filter((column) => column.primary);
    const order = keys.length > 0 ? keys : primaryKeys[0].columns;
    const rows = await tx.execute<Record<string, string | null>>(sql`
      select ${sql.join(columns.map((column) => sql`${sql.identifier(column.name)}::text as ${sql.identifier(column.name)}`), sql`, `)}
      from ${table} order by ${sql.join(order.map((column) => sql`${table}.${sql.identifier(column.name)}`), sql`, `)}`);
    const target = `INSERT INTO "heal_care"."${name}" (${columns.map((column) => `"${column.name}"`).join(', ')})`
      + (columns.some((column) => column.generatedIdentity) ? ' OVERRIDING SYSTEM VALUE' : '');
    counts[name as keyof SystemResetCounts] = rows.length;
    parts.push(`\n-- ${name}：${rows.length} 筆\n`);
    for (const row of rows) {
      const values = columns.map((column) => {
        const value = literal(row[column.name]);
        return userColumns.has(column.name) && value !== 'NULL'
          ? `(SELECT "id" FROM "heal_care"."users" WHERE "id" = ${value})` : value;
      });
      parts.push(`${target} VALUES (${values.join(', ')});\n`);
    }
  }
  const body = parts.join('');
  return { body, counts, total: Object.values(counts).reduce((sum, n) => sum + n, 0), dataSha256: sha256(body) };
}

/** 完整的還原檔：單一交易，任何一筆失敗就全部不寫入 */
export function buildSqlFile(snapshot: DataSnapshot, exportedAt: Date) {
  const file = Buffer.from(`-- 預防保健電子表單：全部表單資料
-- 匯出時間：${exportedAt.toISOString()}（UTC）
-- 資料表版本：${journal.entries.at(-1)!.tag}
-- 資料 SHA-256：${snapshot.dataSha256}
-- 含民眾個人資料與健康資料，請妥善保管。
-- 還原：psql "資料庫連線字串" -v ON_ERROR_STOP=1 -f 本檔案
-- 只新增資料，不覆蓋、不刪除；資料庫已有相同編號時會整批停止，不會寫入任何一筆。

SET client_encoding = 'UTF8';
BEGIN;
SET LOCAL standard_conforming_strings = on;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL datestyle = 'ISO, YMD';
${snapshot.body}
-- 讓之後新增的操作紀錄接續編號
SELECT setval('"heal_care"."submission_events_id_seq"', GREATEST(
  (SELECT max("id") FROM "heal_care"."submission_events"),
  (SELECT "last_value" FROM "heal_care"."submission_events_id_seq")));

COMMIT;
`, 'utf8');
  return { file, fileSha256: sha256(file) };
}
