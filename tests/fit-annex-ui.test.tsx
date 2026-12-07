import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import type { FormValues } from '@/db/schema';
import { FitPublic } from '@/forms/fit/public';
import { FitPrint } from '@/forms/fit/print';
import { fitDef } from '@/lib/forms/defs/fit';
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
const otherCancer = (patch: FormValues): FormValues => ({
  ...fitPublicSample(),
  'fit.famCa': '1',
  'fit.t2Rel': ['Child', 'Mother'],
  'fit.t2ChildType': '肝癌',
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
    for (const id of ['fit.t2ChildType', 'fit.t2ChildN', 'fit.t2ChildAges', 'fit.t2MotherAges', 'fit.smokeAge', 'fit.quitAge']) {
      expect(html, id).toContain(`id="field-${id}"`);
    }
  });

  it('唯讀檢視保留改版前的資料：沒填人數但已填的年紀照樣列出', () => {
    const old = { ...fitPublicSample(), 'fit.t1SibN': '', 'fit.t1SibAge1': '55', 'fit.t1SibAge2': '61' };
    expect(ageInputs(render(old, true), 'fit.t1Sib')).toHaveLength(2);
    expect(ageInputs(render(old), 'fit.t1Sib')).toHaveLength(0);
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
