'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useRef, useState } from 'react';
import { LoadingOverlay } from '@/app/admin/loading-overlay';
import { useResultModal } from '@/components/feedback/result-modal';
import adminStyles from '../admin.module.css';
import { checkFile, clearAll, closeEntries } from './actions';
import styles from './system.module.css';

const CONFIRMATION = '清空全部資料';
const ERRORS: Record<string, string> = {
  signed_out: '登入已逾時，請重新登入後再試。',
  forbidden: '只有最高管理者可以使用這項功能。',
  still_open: '仍有表單或預約入口開放中，請先完成步驟 1。',
  empty: '目前沒有任何資料。',
  unknown_file: '這不是系統產生的檔案，或檔案內容不完整。請選擇剛才下載的檔案，或重新下載。',
  changed: '下載之後資料有異動，這份檔案已不是最新內容。請重新下載後再核對。',
  not_confirmed: `請輸入「${CONFIRMATION}」。`,
  busy: '目前有其他人正在使用資料，請稍後再試一次。',
};
const NETWORK = '連線失敗，請檢查網路後再試一次。';

async function sha256(data: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await data.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ResetPanel({ total, openNames }: { total: number; openNames: string[] }) {
  const router = useRouter();
  const showModal = useResultModal();
  const picker = useRef<HTMLInputElement>(null);
  const [waiting, setWaiting] = useState('');
  const [verified, setVerified] = useState<{ name: string; hash: string } | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const closed = openNames.length === 0;
  const ready = closed && total > 0;

  function resetFile() {
    setVerified(null);
    setConfirmation('');
    if (picker.current) picker.current.value = '';
  }

  /** 等待遮罩結束後才顯示結果 */
  async function run(message: string, failTitle: string, job: () => Promise<Parameters<typeof showModal>[0]>) {
    if (waiting) return;
    setWaiting(message);
    let result: Parameters<typeof showModal>[0];
    try {
      result = await job();
    } catch {
      result = { title: failTitle, tone: 'error', message: NETWORK };
    }
    setWaiting('');
    showModal(result);
  }
  const failed = (title: string, reason: string) => ({ title, tone: 'error' as const, message: ERRORS[reason] ?? '操作失敗，請稍後再試一次。' });

  function close() {
    if (!window.confirm('確定要關閉所有表單與預約入口嗎？民眾將無法填寫，直到您重新開放。')) return;
    void run('關閉入口中…', '入口尚未關閉', async () => {
      const result = await closeEntries();
      return result.ok
        ? { title: '所有入口已關閉', tone: 'success', message: '民眾目前無法填寫表單或預約。需要時請到「表單管理」逐一重新開放。' }
        : failed('入口尚未關閉', 'forbidden');
    });
  }

  function download() {
    void run('整理資料並下載中，請稍候…', '下載未完成', async () => {
      const response = await fetch('/admin/system/export', { method: 'POST' });
      const fileName = response.headers.get('X-File-Name');
      if (!response.ok || !fileName) {
        const { reason } = await response.json().catch(() => ({ reason: 'failed' }));
        return failed('下載未完成', reason);
      }
      const blob = await response.blob();
      if ((await sha256(blob)) !== response.headers.get('X-File-Sha256')) {
        return { title: '下載未完成', tone: 'error', message: '檔案傳送不完整，沒有儲存。請再下載一次。' };
      }
      save(blob, fileName);
      resetFile();
      router.refresh();
      return {
        title: '檔案已下載', tone: 'success',
        message: `請確認「${fileName}」已存到安全的位置，再進行步驟 3。檔案含民眾個人與健康資料，請勿用一般郵件或通訊軟體傳送。`,
      };
    });
  }

  function check(file: File | undefined) {
    setVerified(null);
    setConfirmation('');
    if (!file) return;
    void run('核對檔案中…', '檔案尚未核對', async () => {
      const hash = await sha256(file);
      const result = await checkFile(hash);
      if (!result.ok) {
        resetFile();
        return failed('檔案核對未通過', result.reason);
      }
      setVerified({ name: file.name, hash });
      return { title: '檔案核對正確', tone: 'success', message: '檔案內容完整，而且與系統目前的資料相同。' };
    });
  }

  function clear() {
    if (!verified) return;
    if (!window.confirm('最後確認：清空後，系統內的表單、操作紀錄、預約與通知紀錄都會刪除，只能用下載的檔案還原。確定要清空嗎？')) return;
    void run('清空資料中，請勿關閉頁面…', '資料尚未清空', async () => {
      const result = await clearAll(verified.hash, confirmation.trim());
      if (!result.ok) {
        if (result.reason === 'changed' || result.reason === 'unknown_file' || result.reason === 'empty') resetFile();
        return failed('資料尚未清空', result.reason);
      }
      resetFile();
      return {
        title: '資料已清空', tone: 'success',
        message: `已刪除表單 ${result.counts.submissions} 筆、預約 ${result.counts.appointments} 筆與相關紀錄。請妥善保管下載的檔案；需要重新開始時，請到「表單管理」開放入口。`,
      };
    });
  }

  return (
    <section className={adminStyles.card} aria-labelledby="reset-title">
      {waiting && <LoadingOverlay message={waiting} />}
      <h2 className={styles.title} id="reset-title">下載並清空</h2>
      <div className="notice notice--warn">
        清空前請先確認：若已有正式病人的資料，請依院方規定的保存年限處理。HIS 院內同步啟用後，網站清空會使院內資料庫的副本一併移除。
      </div>

      <ol className={styles.steps}>
        <Step no={1} title="關閉所有入口" done={closed}>
          {closed ? <p>所有表單與預約入口都已關閉。</p> : (
            <>
              <p>仍開放中：{openNames.join('、')}</p>
              <button type="button" className="btn btn--ghost" onClick={close}>關閉所有入口</button>
            </>
          )}
        </Step>

        <Step no={2} title="下載 SQL 檔">
          <p>{total === 0 ? '目前沒有資料可以下載。' : '檔案包含全部資料，可用來寫回資料庫。含民眾個人與健康資料，請妥善保管。'}</p>
          <button type="button" className="btn btn--primary" disabled={!ready} onClick={download}>下載全部資料</button>
        </Step>

        <Step no={3} title="核對檔案" done={verified !== null}>
          <p>選擇剛才下載的檔案，確認已存好且內容完整。檔案只在這台電腦核對，不會上傳。</p>
          <input ref={picker} className={styles.picker} type="file" accept=".sql" aria-label="選擇下載的 SQL 檔"
            disabled={!ready} onChange={(event) => check(event.target.files?.[0])} />
          {verified && <p className={styles.ok} role="status">核對正確：{verified.name}</p>}
        </Step>

        <Step no={4} title="清空資料">
          <label className="label" htmlFor="clear-confirmation">輸入「{CONFIRMATION}」以確認</label>
          <input id="clear-confirmation" className={`input ${styles.confirm}`} value={confirmation} autoComplete="off"
            disabled={!ready || !verified} onChange={(event) => setConfirmation(event.target.value)} />
          <button type="button" className="btn btn--danger" disabled={!ready || !verified || confirmation.trim() !== CONFIRMATION} onClick={clear}>
            清空全部資料
          </button>
        </Step>
      </ol>
    </section>
  );
}

function Step({ no, title, done = false, children }: { no: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <li className={done ? styles.done : undefined}>
      <span className={styles.no} aria-hidden="true">{done ? '✓' : no}</span>
      <div className={styles.stepBody}>
        <h3>{title}{done && <span className="sr-only">（已完成）</span>}</h3>
        {children}
      </div>
    </li>
  );
}
