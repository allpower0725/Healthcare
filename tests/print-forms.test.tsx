import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FORM_IDS } from '@/lib/forms/catalog';
import { CHART_NO_FORMS, chartNoKey } from '@/lib/forms/chart-no';
import { getFormPrint } from '@/forms/print-registry';
import { LaborPrint } from '@/forms/labor/print';
import { AdultPrint } from '@/forms/adult/print';
import { FitPrint } from '@/forms/fit/print';
import { adultPublicSample, fitPublicSample, laborPublicSample } from './fixtures';

const pages = (html: string) => html.split(/(?=<(?:article|section) class="ps-page)/).slice(1);

describe('列印表單共用版面', () => {
  it('紙本統一使用標楷體，不再指定明體或 Times New Roman', () => {
    const css = readFileSync('src/components/forms/print.css', 'utf8');
    expect(css).toMatch(/\.ps \{[^}]*font-family: "DFKai-SB", "BiauKai", "標楷體"/);
    expect(css).not.toMatch(/PMingLiU|MingLiU|Times New Roman|JhengHei/);
    // 勞工健檢底稿的文字改由標楷體繪製，原字形只保留勾選框與底線。
    const template = readFileSync('public/forms/labor-template.svg', 'utf8');
    expect(template).toContain('font-family="DFKai-SB, BiauKai, 標楷體');
    expect(template).not.toContain('JhengHei');
    const glyphs = new Set([...template.matchAll(/<use data-text="([^"]*)"/g)].map((m) => m[1]));
    expect([...glyphs].sort()).toEqual(['_', '□']);
  });

  it('勞工健檢紀錄只有主標題與一～六大項標題用粗體，原稿粗框勾選框也改為一般勾選框', () => {
    const template = readFileSync('public/forms/labor-template.svg', 'utf8');
    const bold = [...template.matchAll(/<text [^>]*font-weight="700"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
    expect(bold).toEqual(['一、基本資料', '二、作業經歷', '三、檢查時期（原因）：', '四、既往病史', '五、生活習慣', '六、自覺症狀：']);
    expect(template.match(/font-weight/g)).toHaveLength(bold.length);
    expect(template).not.toMatch(/<path transform=/);
    const [record] = pages(renderToStaticMarkup(<LaborPrint data={laborPublicSample()} />));
    const values = record.slice(record.indexOf('<svg class="labor-print-values"'));
    expect(values).not.toMatch(/font-weight|<b>|<strong>/);
  });

  it('六張表單每頁右上角都有病歷號填寫欄；勞工健檢只有檢查紀錄頁有，資料上傳同意書頁不加', () => {
    for (const formId of FORM_IDS) {
      const Print = getFormPrint(formId)!;
      const data = formId === 'labor' ? { ...laborPublicSample(), 'labor.uploadConsent': 'Y' } : formId === 'fit' ? fitPublicSample() : {};
      const all = pages(renderToStaticMarkup(<Print data={data} />));
      expect(all.length, formId).toBeGreaterThanOrEqual(formId === 'labor' ? 2 : 1); // 勞工健檢含資料上傳同意書頁
      all.forEach((page, index) => {
        const expected = formId === 'labor' && index > 0 ? 0 : 1;
        expect(page.match(/<p class="ps-mrn">病歷號：<span class="ps-mrn__line"><\/span><\/p>/g) ?? [], formId).toHaveLength(expected);
      });
    }
  });

  it('右上角病歷號較原位置下移 3px，避免列印時上緣被裁切', () => {
    const css = readFileSync('src/components/forms/print.css', 'utf8');
    expect(css).toMatch(/\.ps \.ps-mrn \{[^}]*top: calc\(3\.6mm \+ 3px\);/);
  });

  it('院所區填寫的病歷號帶入每頁右上角（勞工健檢為檢查紀錄頁），保留前導零', () => {
    for (const formId of CHART_NO_FORMS) {
      const Print = getFormPrint(formId)!;
      const base = formId === 'fit' ? fitPublicSample() : formId === 'labor' ? { ...laborPublicSample(), 'labor.uploadConsent': 'Y' } : {};
      const all = pages(renderToStaticMarkup(<Print data={{ ...base, [chartNoKey(formId)]: '0012345' }} />));
      expect(all.length, formId).toBeGreaterThan(0);
      const withChartNo = formId === 'labor' ? all.slice(0, 1) : all;
      for (const page of withChartNo) {
        expect(page, formId).toContain('<p class="ps-mrn">病歷號：<span class="ps-mrn__line">0012345</span></p>');
      }
      if (formId === 'labor') expect(all.slice(1).join(''), formId).not.toContain('ps-mrn');
    }
  });

  it('現住址在「樓」後面印出「之」與樓之幾', () => {
    for (const formId of ['hpv', 'pap', 'oral', 'hp', 'fit', 'adult'] as const) {
      const Print = getFormPrint(formId)!;
      const base = formId === 'fit' ? fitPublicSample() : formId === 'adult' ? adultPublicSample() : {};
      const html = renderToStaticMarkup(<Print data={{ ...base, 'profile.addrFloor': '5', 'profile.addrFloorSub': '3' }} />);
      expect(html, formId).toMatch(/<span class="ps-fill"[^>]*>5<\/span>樓之<span class="ps-fill"[^>]*>3<\/span>/);
    }
  });

  it('勞工健檢紀錄移除院名副標，改為斜 45 度重複的粗體浮水印', () => {
    const [record] = pages(renderToStaticMarkup(<LaborPrint data={laborPublicSample()} />));
    const heading = record.slice(record.indexOf('<g class="labor-print-heading"'));
    expect(heading.slice(0, heading.indexOf('</g>'))).not.toContain('烏日澄清醫院');
    const wordmark = record.slice(record.indexOf('<svg class="labor-print-wordmark"'), record.indexOf('</svg>') + 6);
    expect(wordmark).toContain('aria-hidden="true"');
    expect(wordmark).toContain('transform="rotate(-45 298 421)"');
    expect(wordmark).toContain('font-weight="700"');
    expect(record.match(/class="ps-mrn"/g)).toHaveLength(1);
    expect(wordmark.match(/>烏日澄清醫院<\/text>/g)!.length).toBeGreaterThan(20);
  });

  it('勞工健檢紀錄頁底稿與套印值等比放大 1.12 倍、縮小邊界，仍為一張 A4', () => {
    const [record] = pages(renderToStaticMarkup(<LaborPrint data={laborPublicSample()} />));
    const sheet = record.match(/<div class="labor-print-sheet" style="([^"]*)">/);
    expect(sheet).not.toBeNull();
    const style = Object.fromEntries(sheet![1].split(';').filter(Boolean).map((rule) => rule.split(':').map((s) => parseFloat(s) || s.trim())));
    expect(style.width).toBeCloseTo(112);
    expect(style.height).toBeCloseTo(112);
    const toPt = (percent: number, size: number) => percent / 100 * size;
    // 內容範圍（底稿座標 x 34.9～510.3、y 48～751）放大後仍在紙張內並保留至少 7mm（約 19.8pt）邊界。
    const left = toPt(style.left as number, 596), top = toPt(style.top as number, 842);
    expect(left + 34.9 * 1.12).toBeGreaterThan(19.8);
    expect(left + 510.3 * 1.12).toBeLessThan(596 - 19.8);
    expect(top + 751 * 1.12).toBeLessThan(842 - 19.8);
    expect(top + 48 * 1.12).toBeGreaterThan(26); // 主標題在右上角病歷號下方
    expect(record.slice(record.indexOf('labor-print-sheet'))).toContain('class="labor-print-template"');
    expect(record.match(/class="ps-page"/g)).toHaveLength(1);
  });

  it('糞便潛血的衛教指引檢核表使用加大 2px 的字級', () => {
    const all = pages(renderToStaticMarkup(<FitPrint data={fitPublicSample()} />));
    expect(all.filter((page) => page.startsWith('<article class="ps-page pf-edu"'))).toHaveLength(1);
    expect(all.find((page) => page.includes('pf-edu'))).toContain('大腸癌篩檢衛教指引檢核表');
    expect(readFileSync('src/components/forms/print.css', 'utf8')).toContain('.pf-edu { font-size: calc(10pt + 2px); }');
  });

  it('成人預防保健紙本不列憂鬱檢測（舊資料也不印），並以欄位對齊身體檢查勾選框', () => {
    const html = renderToStaticMarkup(<AdultPrint data={{ ...adultPublicSample(), 'adult.depMood': 'N', 'adult.depInterest': 'Y' }} />);
    expect(html.indexOf('<th>健康行為</th>')).toBeGreaterThan(0);
    expect(html).not.toContain('憂鬱檢測');
    expect(html).not.toContain('過去兩週');
    const exam = html.slice(html.indexOf('<div class="pa-exam">'));
    for (const name of ['淋巴腺腫大', '甲狀腺腫大', '胸部', '心臟聽診', '呼吸聽診', '腹部', '四肢', '其他異常']) {
      expect(exam).toContain(`<span class="pa-exam__name">${name}</span>`);
    }
  });
});
