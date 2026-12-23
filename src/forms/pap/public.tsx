'use client';

import { Choices, Field, RocDateInputs, RocYearInput, ShowIf } from '@/components/forms/fields';
import { ProfileSection, RegisteredRegionStep, StepCard } from '@/components/forms/sections';
import { PAP_QUESTIONS } from '@/lib/forms/defs/pap';

function Question({ q }: { q: (typeof PAP_QUESTIONS)[number] }) {
  return (
    <Field rule={q.key} className="q" role="radiogroup" label={q.title} hint={q.hint} validateOnBlur={false}>
      <Choices name={q.key} options={q.options} />
      {q.key === 'pap.q15' && (
        <ShowIf when="pap.q15=1">
          <Field rule="pap.q15Year" label={<>接種年份 <span className="opt">選填</span></>} role="group">
            <RocYearInput name="pap.q15Year" label="HPV 疫苗接種年份（民國年，選填）" />
          </Field>
        </ShowIf>
      )}
    </Field>
  );
}

/** 子宮頸抹片民眾填寫區：基本資料 → 戶籍地址 → 健康狀況 */
export function PapPublic({ prefilled }: { prefilled: boolean }) {
  const [q9, q10, ...rest] = PAP_QUESTIONS;
  return (
    <>
      <ProfileSection step={1} prefilled={prefilled} />

      <RegisteredRegionStep no={2} />

      <StepCard no={3} title="健康狀況" desc="不清楚的題目可選「不知道」。">
        <Question q={q9} />
        <Question q={q10} />
        <ShowIf when="pap.q10!=1">
          <Field
            rule="pap.q11"
            className="q"
            role="group"
            label="最後一次月經日期"
            hint="請至少填寫民國年；記不清楚的月、日可留空。"
          >
            <RocDateInputs prefix="pap.q11" label="最後一次月經日期" />
          </Field>
        </ShowIf>
        {rest.map((q) => (
          <Question key={q.key} q={q} />
        ))}
      </StepCard>
    </>
  );
}
