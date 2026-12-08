import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import type { FormValues } from '@/db/schema';
import { FitPublic } from '@/forms/fit/public';
import { FitPrint } from '@/forms/fit/print';
import { fitDef, prepareFitDraft } from '@/lib/forms/defs/fit';
import { fitPublicSample } from './fixtures';

function render(values: FormValues, readOnly = false) {
  function Preview() {
    const form = useFormState(fitDef, values, { rules: fitDef.publicRules, readOnly });
    return (
      <FormContext.Provider value={form.ctx}>
        <FitPublic prefilled={false} />
      </FormContext.Provider>
    );
  }
  return renderToStaticMarkup(<Preview />);
}
const ageInputs = (html: string, base: string) => html.match(new RegExp(`name="${base.replace('.', '\\.')}Age\\d+"`, 'g')) ?? [];
const typeInputs = (html: string, base: string) => html.match(new RegExp(`name="${base.replace('.', '\\.')}Type\\d+"`, 'g')) ?? [];
const otherCancer = (patch: FormValues): FormValues => ({
  ...fitPublicSample(),
  'fit.famCa': '1',
  'fit.t2Rel': ['Child', 'Mother'],
  'fit.t2MotherType': '乳癌',
  ...patch,
});

describe('糞便潛血附表：罹癌年紀格數', () => {
  it('子女罹癌人數填幾位就出現幾格罹癌年紀；未填人數時不出現；母親固定一格', () => {
    expect(ageInputs(render(otherCancer({ 'fit.t2ChildN': '' })), 'fit.t2Child')).toHaveLength(0);
    expect(ageInputs(render(otherCancer({ 'fit.t2ChildN': '5' })), 'fit.t2Child')).toHaveLength(5);
    expect(ageInputs(render(otherCancer({ 'fit.t2ChildN': '1' })), 'fit.t2Child')).toHaveLength(1);
    expect(ageInputs(render(otherCancer({ 'fit.t2ChildN': '5' })), 'fit.t2Mother')).toHaveLength(1);
  });

  it('超過 10 位時只出現 10 格並提示填最年輕的 10 位', () => {
    const html = render(otherCancer({ 'fit.t2ChildN': '12' }));
    expect(ageInputs(html, 'fit.t2Child')).toHaveLength(10);
    expect(html).toContain('超過 10 位時，請填最年輕的 10 位。');
  });

  it('癌別、罹癌人數、罹癌年紀不再標示選填，錯誤訊息可定位到各自欄位', () => {
    const html = render(otherCancer({ 'fit.t2ChildN': '2' }));
    const annex = html.slice(html.indexOf('id="field-fit.smoke"'));
    expect(annex).not.toMatch(/選填/);
    expect(annex).toContain('超過 10 位時，請填最年輕的 10 位。');
    for (const id of ['fit.t2ChildTypes', 'fit.t2ChildN', 'fit.t2ChildAges', 'fit.t2MotherAges', 'fit.smokeAge', 'fit.quitAge']) {
      expect(html, id).toContain(`id="field-${id}"`);
    }
  });

  it('唯讀檢視保留改版前的資料：沒填人數但已填的年紀照樣列出', () => {
    const old = { ...fitPublicSample(), 'fit.t1SibN': '', 'fit.t1SibAge1': '55', 'fit.t1SibAge2': '61' };
    expect(ageInputs(render(old, true), 'fit.t1Sib')).toHaveLength(2);
    expect(ageInputs(render(old), 'fit.t1Sib')).toHaveLength(0);
  });

  it('其他癌症的子女：罹癌人數填幾位，就出現幾列「第 i 位」的癌別與罹癌年紀；母親仍只有一個癌別', () => {
    const html = render(otherCancer({ 'fit.t2ChildN': '3' }));
    expect(typeInputs(html, 'fit.t2Child')).toHaveLength(3);
    expect(ageInputs(html, 'fit.t2Child')).toHaveLength(3);
    expect(html).toContain('aria-label="子女第 3 位癌別"');
    expect(html).toContain('aria-label="子女第 3 位罹癌年紀"');
    expect(html).not.toContain('name="fit.t2ChildType"');
    expect(html).toContain('name="fit.t2MotherType"');
    expect(typeInputs(render(otherCancer({ 'fit.t2ChildN': '' })), 'fit.t2Child')).toHaveLength(0);
    expect(typeInputs(render(otherCancer({ 'fit.t2ChildN': '15' })), 'fit.t2Child')).toHaveLength(10);
    // 大腸直腸癌家族史沒有癌別
    expect(typeInputs(render(fitPublicSample()), 'fit.t1Sib')).toHaveLength(0);
  });

  it('改版前子女共填一個癌別：唯讀檢視照樣列出；修改重送時帶入每一位的癌別', () => {
    const old = otherCancer({ 'fit.t2ChildN': '2', 'fit.t2ChildType': '肝癌', 'fit.t2ChildAge1': '50', 'fit.t2ChildAge2': '61' });
    expect(render(old, true)).toContain('癌別（改版前共填一項）：肝癌');
    expect(render(old)).not.toContain('改版前');
    const draft = prepareFitDraft(old);
    expect(draft).not.toHaveProperty('fit.t2ChildType');
    expect(draft).toMatchObject({ 'fit.t2ChildType1': '肝癌', 'fit.t2ChildType2': '肝癌', 'fit.t2MotherType': '乳癌' });
    expect(draft).not.toHaveProperty('fit.t2ChildType3');
    // 已有每一位癌別的新資料不受影響
    const current = otherCancer({ 'fit.t2ChildN': '1', 'fit.t2ChildType1': '胃癌' });
    expect(prepareFitDraft(current)).toEqual(current);
  });

  it('紙本其他癌症表：每一位的癌別印在同一位的年紀上方；舊資料的共用癌別印在合併的一格', () => {
    const data = otherCancer({
      'fit.t2ChildN': '4',
      'fit.t2ChildType1': '肝癌',
      'fit.t2ChildAge1': '60',
      'fit.t2ChildType2': '肺癌',
      'fit.t2ChildAge2': '45',
      'fit.t2ChildType3': '胃癌',
      'fit.t2ChildAge3': '70',
      'fit.t2ChildType4': '乳癌',
      'fit.t2ChildAge4': '38',
      'fit.t2MotherAge1': '66',
    });
    const html = renderToStaticMarkup(<FitPrint data={data} />);
    const other = html.split('<table class="ps-table pf-fam">')[2];
    const row = (title: string) => {
      const start = other.indexOf(`<th class="c">${title}</th>`);
      return [...other.slice(start, other.indexOf('</tr>', start)).matchAll(/<td class="c"[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
    };
    // 父親、母親各一格，子女三格（最年輕的三位：38、45、60）
    expect(row('癌別').slice(0, 5)).toEqual(['', '乳癌', '乳癌', '肺癌', '肝癌']);
    expect(row('罹癌年紀').slice(0, 5)).toEqual(['', '66', '38', '45', '60']);

    const legacy = renderToStaticMarkup(
      <FitPrint data={otherCancer({ 'fit.t2ChildN': '2', 'fit.t2ChildType': '肝癌', 'fit.t2ChildAge1': '50', 'fit.t2ChildAge2': '61' })} />,
    );
    expect(legacy.split('<table class="ps-table pf-fam">')[2]).toContain('<td class="c" colSpan="3">肝癌</td>');
  });

  it('紙本每類家人三格：超過三位時列最年輕的三位', () => {
    const data = {
      ...fitPublicSample(),
      'fit.t1SibN': '5',
      'fit.t1SibAge1': '55',
      'fit.t1SibAge2': '61',
      'fit.t1SibAge3': '48',
      'fit.t1SibAge4': '70',
      'fit.t1SibAge5': '52',
    };
    const html = renderToStaticMarkup(<FitPrint data={data} />);
    const table = html.slice(html.indexOf('<table class="ps-table pf-fam">'));
    const row = table.slice(table.indexOf('<th class="c">罹癌年紀</th>'), table.indexOf('</tr>', table.indexOf('罹癌年紀')));
    const cells = [...row.matchAll(/<td class="c">([^<]*)<\/td>/g)].map((m) => m[1]);
    // 父親、母親各一格，子女三格，兄弟姊妹三格……
    expect(cells.slice(0, 8)).toEqual(['68', '', '', '', '', '48', '52', '55']);
    const few = renderToStaticMarkup(<FitPrint data={fitPublicSample()} />);
    expect(few).toContain('<td class="c">55</td><td class="c">61</td><td class="c"></td>');
  });
});
