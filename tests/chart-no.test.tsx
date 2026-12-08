import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import { getFormUi } from '@/forms/registry';
import { FORM_IDS } from '@/lib/forms/catalog';
import { CHART_NO_FORMS, type ChartNoFormId, chartNoKey } from '@/lib/forms/chart-no';
import { getFormDef } from '@/lib/forms/defs';
import { sanitize } from '@/lib/forms/engine';

describe('院所區病歷號', () => {
  it('七張表單院所區都有選填的病歷號：最多 20 字、不列入確認送出提醒', () => {
    for (const formId of CHART_NO_FORMS) {
      const def = getFormDef(formId)!;
      const key = chartNoKey(formId);
      expect(def.fields[key], formId).toMatchObject({ part: 'staff', kind: 'text', maxLength: 20 });
      expect(def.fields[key].showIf, formId).toBeUndefined();
      expect(sanitize(def, 'staff', { [key]: ' 0012345 ' })[key], formId).toBe('0012345');
      expect(sanitize(def, 'staff', { [key]: '1'.repeat(25) })[key], formId).toHaveLength(20);
      expect(def.starred.flatMap((s) => s.keys), formId).not.toContain(key);
    }
    expect([...CHART_NO_FORMS].sort()).toEqual([...FORM_IDS].sort());
    expect(Object.keys(getFormDef('labor')!.fields).filter((key) => key.endsWith('.chartNo'))).toEqual(['labor.chartNo']);
  });

  it.each(CHART_NO_FORMS)('%s 的院所填寫區只有一個病歷號輸入框，標示選填並帶出已存的值', (formId: ChartNoFormId) => {
    const key = chartNoKey(formId);
    function Preview() {
      const def = getFormDef(formId)!;
      const ui = getFormUi(formId)!;
      const form = useFormState(def, { [key]: '0012345' }, { rules: def.staffRules });
      return <FormContext.Provider value={form.ctx}><ui.Staff publicData={{}} /></FormContext.Provider>;
    }
    const html = renderToStaticMarkup(<Preview />);
    const id = `s-${formId}-chartNo`;
    expect(html.match(new RegExp(`name="${key.replace('.', '\\.')}"`, 'g')), formId).toHaveLength(1);
    expect(html).toContain(`<label class="field__label" for="${id}">病歷號 <span class="opt">選填</span></label>`);
    expect(html).toMatch(new RegExp(`<input[^>]*id="${id}"[^>]*value="0012345"|<input[^>]*value="0012345"[^>]*id="${id}"`));
    expect(html).toContain(formId === 'labor' ? '填寫後會印在健康檢查紀錄右上角。' : '填寫後會印在紙本每頁右上角。');
  });
});
