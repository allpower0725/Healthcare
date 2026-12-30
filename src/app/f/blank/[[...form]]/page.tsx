import '@/components/forms/print.css';
import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { FormIllustration } from '@/components/brand/form-illustration';
import { PrintDocumentButton } from '@/components/forms/print-document-button';
import { PendingLink } from '@/components/navigation/pending-link';
import { getFormPrint } from '@/forms/print-registry';
import { FORMS, type FormId } from '@/lib/forms/catalog';
import { PUBLIC_ENTRIES } from '@/lib/forms/directory';
import styles from './blank.module.css';

// 空白表單預覽：免登入，只輸出表單版型，不讀取資料庫、憑證或任何填寫內容。
const PATH = '/f/blank';
type Props = PageProps<'/f/blank/[[...form]]'>;

export function generateStaticParams() {
  return [{ form: [] }, ...PUBLIC_ENTRIES.map(({ slug }) => ({ form: [slug] }))];
}

/** 沒有指定表單時顯示第一張 */
async function selectedEntry(params: Props['params']) {
  const { form = [] } = await params;
  return form.length === 0 ? PUBLIC_ENTRIES[0] : form.length === 1 ? PUBLIC_ENTRIES.find(({ slug }) => slug === form[0]) : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const entry = await selectedEntry(params);
  return {
    title: { absolute: `${entry ? `${entry.name}－空白表單` : '空白表單預覽'}｜烏日澄清醫院` },
    robots: { index: false, follow: false },
  };
}

export default function BlankFormsPage({ params }: Props) {
  return <Suspense fallback={<p role="status">載入空白表單中…</p>}><BlankForms params={params} /></Suspense>;
}

async function BlankForms({ params }: Pick<Props, 'params'>) {
  const entry = await selectedEntry(params);
  if (!entry) notFound();

  return (
    <div className={styles.layout}>
      <header className={styles.head}>
        <img src="/brand/logo.svg" alt="烏日澄清醫院" width={160} height={30} />
        <div>
          <h1>空白表單預覽</h1>
          <p>選擇表單即可預覽，並列印或另存 PDF。內容皆為空白，不含任何填寫資料。</p>
        </div>
      </header>

      <nav className={styles.nav} aria-label="選擇表單">
        <ul role="list">
          {PUBLIC_ENTRIES.map(({ id, slug, name }) => (
            <li key={id}>
              <PendingLink className={styles.item} href={`${PATH}/${slug}`} scroll={false}
                aria-current={id === entry.id ? 'page' : undefined}>
                <span className={styles.art} aria-hidden="true"><FormIllustration formId={id} /></span>
                <span>{name}</span>
              </PendingLink>
            </li>
          ))}
        </ul>
      </nav>

      <main className={styles.main}>
        <div className={styles.bar}>
          <div>
            <h2>{entry.name}</h2>
            <p>{FORMS[entry.printFormId].officialTitle}</p>
          </div>
          <PrintDocumentButton href={`${PATH}/${entry.slug}`}>列印 / 另存 PDF</PrintDocumentButton>
        </div>
        {entry.printFormId !== entry.id && (
          <p className={styles.note}>{entry.name}沒有專屬紙本，預約後填寫並列印的是「{FORMS[entry.printFormId].name}」表單，以下為該表單。</p>
        )}
        <p className={styles.hint}>列印時紙張選 A4、邊界選「無」、縮放比例選「預設」；要存成 PDF，目的地請選「另存為 PDF」。</p>
        <div className={`ps-frame ${styles.sheets}`}><BlankSheets formId={entry.printFormId} /></div>
      </main>
    </div>
  );
}

/** 空白版型不隨時間或使用者改變，隨建置產生並長期快取（成人預防保健的年齡計算會讀取現在時間，須在快取內執行）。 */
async function BlankSheets({ formId }: { formId: FormId }) {
  'use cache';
  cacheLife('max');
  const Print = getFormPrint(formId);
  return Print && <Print data={{}} blank />;
}
