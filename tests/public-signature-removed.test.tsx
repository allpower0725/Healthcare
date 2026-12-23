import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import type { FormValues } from '@/db/schema';
import { AdultPublic } from '@/forms/adult/public';
import { FitPrint } from '@/forms/fit/print';
import { FitPublic } from '@/forms/fit/public';
import { HpPrint } from '@/forms/hp/print';
import { HpPublic } from '@/forms/hp/public';
import { HpvPrint } from '@/forms/hpv/print';
import { HpvPublic } from '@/forms/hpv/public';
import { OralPrint } from '@/forms/oral/print';
import { OralPublic } from '@/forms/oral/public';
import { PapPrint } from '@/forms/pap/print';
import { PapPublic } from '@/forms/pap/public';
import { FORMS } from '@/lib/forms/catalog';
import { getFormDef } from '@/lib/forms/defs';
import type { FormDef } from '@/lib/forms/engine';
import { sanitize, validateRules } from '@/lib/forms/engine';
import { adultPublicSample, fitPublicSample, hpPublicSample, hpvPublicSample, oralPublicSample, papPublicSample } from './fixtures';

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgo=';
const CASES = [
  { id: 'hpv', Public: HpvPublic, Print: HpvPrint, sample: hpvPublicSample, keys: ['hpv.sigConsent'] },
  { id: 'pap', Public: PapPublic, Print: PapPrint, sample: papPublicSample, keys: ['pap.sigConsent'] },
  { id: 'oral', Public: OralPublic, Print: OralPrint, sample: oralPublicSample, keys: ['oral.sigConsent'] },
  { id: 'hp', Public: HpPublic, Print: HpPrint, sample: hpPublicSample, keys: ['hp.sigConsent'] },
  { id: 'fit', Public: FitPublic, Print: FitPrint, sample: fitPublicSample, keys: ['fit.sigConsent', 'fit.sigAnnex'] },
] as const;

function Preview({ def, data, Public }: { def: FormDef; data: FormValues; Public: (props: { prefilled: boolean }) => React.ReactNode }) {
  const form = useFormState(def, data, { rules: def.publicRules });
  return <FormContext.Provider value={form.ctx}><Public prefilled={false} /></FormContext.Provider>;
}

describe.each(CASES)('$id 民眾填寫不再簽名，紙本保留簽名欄', ({ id, Public, Print, sample, keys }) => {
  const def = getFormDef(id)!;
  const signs = (html: string) => html.match(/class="ps-sign[ "]/g)?.length ?? 0;

  it('畫面沒有簽名區塊，未簽名可通過驗證，舊畫面送來的簽名不寫入', () => {
    expect(renderToStaticMarkup(<Preview def={def} data={sample()} Public={Public} />)).not.toContain('簽名');
    const values = sanitize(def, 'public', { ...sample(), ...Object.fromEntries(keys.map((k) => [k, SIGNATURE])) });
    expect(validateRules(def.publicRules, values)).toEqual({});
    for (const key of keys) expect(values).not.toHaveProperty([key]);
  });

  it('紙本的簽名欄數量不變：新案件留白，歷史案件照印', () => {
    const blank = renderToStaticMarkup(<Print data={sample()} />);
    const signed = renderToStaticMarkup(<Print data={{ ...sample(), ...Object.fromEntries(keys.map((k) => [k, SIGNATURE])) }} />);
    expect(signs(blank)).toBeGreaterThanOrEqual(keys.length);
    expect(signs(blank)).toBe(signs(signed));
    expect(blank).not.toContain(SIGNATURE);
    expect(signed.split(SIGNATURE)).toHaveLength(keys.length + 1);
  });
});

it.each([...CASES, { id: 'adult', Public: AdultPublic, sample: adultPublicSample }] as const)('$id 表單開頭標示的步驟數與畫面一致', ({ id, Public, sample }) => {
  const html = renderToStaticMarkup(<Preview def={getFormDef(id)!} data={sample()} Public={Public} />);
  const numbers = [...html.matchAll(/class="step__no"[^>]*>(\d+)</g)].map((m) => Number(m[1]));
  expect(numbers).toEqual(Array.from({ length: FORMS[id].steps }, (_, i) => i + 1));
});
