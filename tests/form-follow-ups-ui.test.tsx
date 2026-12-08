import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import type { FormValues } from '@/db/schema';
import { HpPublic } from '@/forms/hp/public';
import { hpDef } from '@/lib/forms/defs/hp';
import { sanitize } from '@/lib/forms/engine';
import { hpPublicSample } from './fixtures';

function renderHp(values: FormValues) {
  function Preview() {
    const form = useFormState(hpDef, values, { rules: hpDef.publicRules });
    return (
      <FormContext.Provider value={form.ctx}>
        <HpPublic prefilled={false} />
      </FormContext.Provider>
    );
  }
  return renderToStaticMarkup(<Preview />);
}

describe('胃幽門螺旋桿菌：勾選後的說明欄', () => {
  it('必填的說明欄各有可定位的欄位與錯誤訊息位置，不再標示選填', () => {
    const html = renderHp({
      ...hpPublicSample(),
      'hp.pmh': ['gastritis', 'other'],
      'hp.allergy': 'Y',
      'hp.famHp': 'Y',
      'hp.famHpRel': ['sibling', 'child', 'other'],
      'hp.famGcRel': ['sibling', 'child', 'other'],
      'hp.meds': 'Y',
      'hp.medList': ['3', '4'],
      'hp.antiplatelet': ['3'],
      'hp.anticoag': ['2'],
      'hp.smoke': '3',
    });
    for (const id of [
      'hp.jobName',
      'hp.pmhOther',
      'hp.pmhYear',
      'hp.endoYear',
      'hp.allergyDrug',
      'hp.famHpSib',
      'hp.famHpChild',
      'hp.famHpOther',
      'hp.famGcSib',
      'hp.famGcChild',
      'hp.famGcOther',
      'hp.antiplateletOther',
      'hp.anticoagOther',
      'hp.smokeOther',
    ]) {
      expect(html, id).toContain(`id="field-${id}"`);
    }
    for (const placeholder of ['請填寫職業（選填）', '請填寫其他疾病（選填）', '過敏藥物名稱（選填）', '藥名（選填）', '請說明（選填）']) {
      expect(html).not.toContain(placeholder);
    }
    expect(html).toContain('請填民國年；不記得請勾選「不詳」。');
  });
});

describe('現住址：幾樓之幾', () => {
  it('「樓」後面多一個「之」的選填欄，值會保留', () => {
    const html = renderHp({ ...hpPublicSample(), 'profile.addrFloor': '5', 'profile.addrFloorSub': '3' });
    expect(html).toMatch(/name="profile\.addrFloor"[^>]*value="5"/);
    expect(html).toContain('<span class="affix__text">之</span>');
    expect(html).toMatch(/aria-label="樓之幾（選填）"[^>]*value="3"|value="3"[^>]*aria-label="樓之幾（選填）"/);
    expect(sanitize(hpDef, 'public', { 'profile.addrFloorSub': ' 3 ' })['profile.addrFloorSub']).toBe('3');
  });
});
