import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import BlankFormsPage, { generateMetadata, generateStaticParams } from '@/app/f/blank/[[...form]]/page';
import { getFormPrint } from '@/forms/print-registry';
import { FORM_IDS } from '@/lib/forms/catalog';
import { PUBLIC_ENTRIES } from '@/lib/forms/directory';
import { LABOR_UPLOAD_PRINT_CHECKS, LABOR_UPLOAD_PRINT_TEXT } from '@/forms/labor/upload-print-layout';

vi.mock('next/cache', () => ({ cacheLife: () => {} }));

const PAGES = { hpv: 1, pap: 1, oral: 1, hp: 1, fit: 3, adult: 2, labor: 2 };
const props = (form?: string[]) => ({ params: Promise.resolve({ form }), searchParams: Promise.resolve({}) });

describe('空白表單預覽', () => {
  it('包含系統所有項目，每個項目都有自己的網址', () => {
    expect(PUBLIC_ENTRIES.map(({ id }) => id)).toEqual([...FORM_IDS, 'appointment']);
    expect(generateStaticParams()).toEqual([{ form: [] }, ...PUBLIC_ENTRIES.map(({ slug }) => ({ form: [slug] }))]);
  });

  it('每張表單完整輸出且不含任何資料，連同依答案才附上的頁面', () => {
    for (const formId of FORM_IDS) {
      const Print = getFormPrint(formId)!;
      const html = renderToStaticMarkup(<Print data={{}} blank />);
      expect(html.match(/class="ps-page/g), formId).toHaveLength(PAGES[formId]);
      expect(html, formId).not.toMatch(/class="[^"]* on"/);
      expect(html, formId).not.toMatch(/<span class="ps-fill"[^>]*>[^<]+</);
      expect(html, formId).not.toMatch(/<i>[^<]+<\/i>/);
      expect(html, formId).not.toContain('data:image');
    }
  });

  it('頁面標題依選擇的表單顯示、不供搜尋引擎收錄，且不使用登入或資料庫', async () => {
    expect(await generateMetadata(props(['labor']))).toMatchObject({ title: { absolute: '勞工健康檢查－空白表單｜烏日澄清醫院' }, robots: { index: false } });
    expect(await generateMetadata(props())).toMatchObject({ title: { absolute: expect.stringContaining(PUBLIC_ENTRIES[0].name) } });
    expect(BlankFormsPage).toBeTypeOf('function');
    expect(readFileSync('src/app/f/blank/[[...form]]/page.tsx', 'utf8')).not.toMatch(/requireUser|@\/db|submissions|cookies/);
  });
});

describe('勞工資料上傳同意書底稿', () => {
  const template = readFileSync('public/forms/labor-upload-template.svg', 'utf8');
  const glyphs = [...template.matchAll(/<use data-text="([^"]*)"[^>]*transform="matrix\(([^)]*)\)"[^>]*fill="(?!none)[^"]*"|<use data-text="([^"]*)"[^>]*transform="matrix\(([^)]*)\)" ?\/>/g)]
    .map((m) => ({ char: m[1] ?? m[3], at: (m[2] ?? m[4]).split(',').map(Number) }));
  const text = glyphs.map(({ char }) => char).join('');

  it('不再列印「藥品、醫材」，其餘條款保留', () => {
    expect(text).not.toMatch(/藥|醫材/);
    expect(text).toContain('個人自費檢驗（查）資料蒐集處理及利用同意書');
    expect(text).toContain('費檢驗（查）等資料之下列個人資料（包括姓名、身分證字號、生日、性別、自費檢驗（查）結果等資料），於本人簽署本同意書日期起算');
    expect(text).toContain('並得行使:申請查詢或請求閱覽、製給複製本、補充、更正、停止蒐集、處理或利用及請求刪除等權利。');
  });

  it('勾選框與年數的套印位置對齊重排後的底稿', () => {
    const near = (x: number, y: number, within = 0.2) => glyphs.find(({ at }) => Math.abs(at[4] - x) < within && Math.abs(at[5] - y) < 0.2)?.char;
    for (const { key, value, x, y } of LABOR_UPLOAD_PRINT_CHECKS) expect(near(x, y), `${key}=${value}`).toBe('□');
    const years = LABOR_UPLOAD_PRINT_TEXT.find(({ key }) => key === 'labor.uploadUseYears')!;
    expect(near(years.x + years.width, years.y, 2)).toBe('年');
  });
});
