import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { SystemResetCounts } from '@/db/schema';
import { APPOINTMENT_NAME } from '@/lib/appointments/catalog';
import { requireSuperadmin } from '@/lib/auth/dal';
import { FORMS } from '@/lib/forms/catalog';
import { getSystemOverview } from '@/lib/system/data-reset';
import { formatDateTime } from '@/lib/time';
import adminStyles from '../admin.module.css';
import { LoadingOverlay } from '../loading-overlay';
import { ResetPanel } from './reset-panel';
import styles from './system.module.css';

export const metadata: Metadata = { title: '系統設置' };

export default function SystemPage() {
  return (
    <>
      <div className={adminStyles.pageHead}>
        <h1>系統設置</h1>
        <p>下載全部表單資料，並在核對檔案後清空，讓系統重新開始。只有最高管理者可以使用。</p>
      </div>
      <Suspense fallback={<LoadingOverlay message="載入中，請稍候…" />}>
        <SystemContent />
      </Suspense>
    </>
  );
}

const describe = (counts: SystemResetCounts) =>
  `表單 ${counts.submissions}、操作紀錄 ${counts.submission_events}、預約 ${counts.appointments}、通知紀錄 ${counts.appointment_notices}`;

async function SystemContent() {
  await requireSuperadmin();
  const { counts, openForms, bookingOpen, history } = await getSystemOverview();
  const openNames = [...openForms.map((id) => FORMS[id].shortName), ...(bookingOpen ? [APPOINTMENT_NAME] : [])];

  return (
    <div className={styles.stack}>
      <section className={adminStyles.card} aria-labelledby="data-title">
        <h2 className={styles.title} id="data-title">目前的資料</h2>
        <dl className={styles.counts}>
          <div><dt>表單</dt><dd>{counts.submissions}</dd></div>
          <div><dt>操作紀錄</dt><dd>{counts.submission_events}</dd></div>
          <div><dt>預約</dt><dd>{counts.appointments}</dd></div>
          <div><dt>通知紀錄</dt><dd>{counts.appointment_notices}</dd></div>
        </dl>
        <p className={styles.hint}>以上資料會一起下載及清空。使用者帳號、表單開放設定與預約設定會保留。</p>
      </section>

      <ResetPanel total={Object.values(counts).reduce((sum, n) => sum + n, 0)} openNames={openNames} />

      <section className={adminStyles.card} aria-labelledby="restore-title">
        <h2 className={styles.title} id="restore-title">如何還原</h2>
        <p className={styles.hint}>
          網頁不提供上傳還原。請資訊人員用 PostgreSQL 的 psql 工具，把下載的檔案寫回資料庫。只會新增資料，不會覆蓋；已有相同案件時會整批停止。
        </p>
        <pre className={styles.command}><code>psql &quot;資料庫連線字串&quot; -v ON_ERROR_STOP=1 -f 下載的檔案.sql</code></pre>
      </section>

      <section className={adminStyles.card} aria-labelledby="history-title">
        <h2 className={styles.title} id="history-title">下載與清空紀錄</h2>
        {history.length === 0 ? (
          <p className={styles.hint}>目前沒有紀錄。</p>
        ) : (
          <ul className={styles.history}>
            {history.map((item) => (
              <li key={item.id}>
                <span className={item.action === 'cleared' ? styles.cleared : styles.exported}>
                  {item.action === 'cleared' ? '清空' : '下載'}
                </span>
                <div>
                  <b>{formatDateTime(item.createdAt)}　{item.actorName}</b>
                  <span>{describe(item.counts)}</span>
                  <span className={styles.file}>{item.fileName}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
