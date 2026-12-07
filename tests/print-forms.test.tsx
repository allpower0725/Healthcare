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

  it('六張表單每頁右上角都有病歷號填寫欄；勞工健檢各頁都不加', () => {
    for (const formId of FORM_IDS) {
      const Print = getFormPrint(formId)!;
      const data = formId === 'labor' ? { ...laborPublicSample(), 'labor.uploadConsent': 'Y' } : formId === 'fit' ? fitPublicSample() : {};
      const all = pages(renderToStaticMarkup(<Print data={data} />));
      expect(all.length, formId).toBeGreaterThanOrEqual(formId === 'labor' ? 2 : 1); // 勞工健檢含資料上傳同意書頁
      for (const page of all) {
        const expected = formId === 'labor' ? 0 : 1;
        expect(page.match(/<p class="ps-mrn">病歷號：<span class="ps-mrn__line"><\/span><\/p>/g) ?? [], formId).toHaveLength(expected);
      }
    }
  });

  it('院所區填寫的病歷號帶入每頁右上角，保留前導零', () => {
    for (const formId of CHART_NO_FORMS) {
      const Print = getFormPrint(formId)!;
      const base = formId === 'fit' ? fitPublicSample() : {};
      const all = pages(renderToStaticMarkup(<Print data={{ ...base, [chartNoKey(formId)]: '0012345' }} />));
      expect(all.length, formId).toBeGreaterThan(0);
      for (const page of all) {
        expect(page, formId).toContain('<p class="ps-mrn">病歷號：<span class="ps-mrn__line">0012345</span></p>');
      }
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
    expect(record).not.toContain('ps-mrn');
    expect(wordmark.match(/>烏日澄清醫院<\/text>/g)!.length).toBeGreaterThan(20);
  });

  it('糞便潛血的衛教指引檢核表使用加大 2px 的字級', () => {
    const all = pages(renderToStaticMarkup(<FitPrint data={fitPublicSample()} />));
    expect(all.filter((page) => page.startsWith('<article class="ps-page pf-edu"'))).toHaveLength(1);
    expect(all.find((page) => page.includes('pf-edu'))).toContain('大腸癌篩檢衛教指引檢核表');
    expect(readFileSync('src/components/forms/print.css', 'utf8')).toContain('.pf-edu { font-size: calc(10pt + 2px); }');
  });

  it('成人預防保健紙本在健康行為後列出憂鬱檢測，並以欄位對齊身體檢查勾選框', () => {
    const html = renderToStaticMarkup(<AdultPrint data={adultPublicSample()} />);
    const behavior = html.indexOf('<th>健康行為</th>');
    const depression = html.indexOf('<th>憂鬱檢測</th>');
    expect(behavior).toBeGreaterThan(0);
    expect(depression).toBeGreaterThan(behavior);
    expect(depression).toBeLessThan(html.indexOf('<th>身體檢查</th>'));
    const row = html.slice(depression, html.indexOf('</tr>', depression));
    expect(row).toContain('一、過去兩週，你是否感覺情緒低落、沮喪或沒有希望？');
    expect(row).toContain('二、過去兩週，你是否感覺做事情失去興趣或樂趣？');
    // 範例：第一題答否、第二題答是
    expect(row.match(/<span class="ps-cb on"><\/span>(否|是)/g)).toEqual(['<span class="ps-cb on"></span>否', '<span class="ps-cb on"></span>是']);
    const exam = html.slice(html.indexOf('<div class="pa-exam">'));
    for (const name of ['淋巴腺腫大', '甲狀腺腫大', '胸部', '心臟聽診', '呼吸聽診', '腹部', '四肢', '其他異常']) {
      expect(exam).toContain(`<span class="pa-exam__name">${name}</span>`);
    }
  });
});
