'use client';

import { Choices, Field } from '@/components/forms/fields';
import { ProfileSection, RegisteredRegionStep, StepCard } from '@/components/forms/sections';
import { HPV_QUESTIONS } from '@/lib/forms/defs/hpv';

/** HPV 民眾填寫區：基本資料 → 戶籍地址 → 健康狀況 */
export function HpvPublic({ prefilled }: { prefilled: boolean }) {
  return (
    <>
      <ProfileSection step={1} prefilled={prefilled} />

      <RegisteredRegionStep no={2} />

      <StepCard no={3} title="健康狀況" desc="請依最近一年的情況回答。不清楚或不想回答，可選「不知道/拒答」。">
        {HPV_QUESTIONS.map((q) => (
          <Field key={q.key} rule={q.key} className="q" role="radiogroup" label={q.title} validateOnBlur={false}>
            <Choices name={q.key} options={q.options} />
          </Field>
        ))}
      </StepCard>
    </>
  );
}

/** 民眾選了某些答案時自動帶入其他題（例：從未做過 HPV 檢測，結果題自動選「從未檢查過」） */
export function hpvOnSet(key: string, value: string | string[], set: (key: string, value: string) => void) {
  if (key === 'hpv.q16' && value === '5') set('hpv.q17', '4');
}
