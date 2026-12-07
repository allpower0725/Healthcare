'use client';

import { useText } from '@/components/forms/context';
import { Checks, Choices, CountySelect, Field, Flag, ShowIf, TextInput } from '@/components/forms/fields';
import { ProfileSection, StepCard } from '@/components/forms/sections';
import { ADULT_BEHAVIORS, ADULT_DEPRESSION, ADULT_OPTIONS as O } from '@/lib/forms/defs/adult';
import { ABORIGINAL, SEX } from '@/lib/forms/profile';

function CurrentCounty() {
  const county = useText('profile.addrCounty');
  return county ? <span className="check__sub">（{county}）</span> : null;
}

/** 單選題清單：題號從 1 起算，選項超過兩個時直排。 */
function QuestionList({ questions }: { questions: typeof ADULT_BEHAVIORS }) {
  return questions.map((q, i) => (
    <Field
      key={q.key}
      rule={q.key}
      className="q"
      role="radiogroup"
      label={
        <>
          <span className="q__no">{i + 1}</span>
          {q.title}
        </>
      }
      validateOnBlur={false}
    >
      <Choices name={q.key} options={q.options} className={q.options.length > 2 ? 'choices--list' : undefined} />
    </Field>
  ));
}

/** 成人預防保健民眾填寫區（原表單紅框內的欄位）：基本資料 → 其他個人資料 → 疾病史與家族史 → 健康行為 → 憂鬱檢測 */
export function AdultPublic({ prefilled }: { prefilled: boolean }) {
  return (
    <>
      <ProfileSection step={1} prefilled={prefilled} />

      <StepCard no={2} title="其他個人資料" desc="其他表單有相同欄位時，也會自動帶入。">
        <Field rule="profile.sex" label="性別" role="radiogroup" validateOnBlur={false}>
          <Choices name="profile.sex" options={SEX} />
        </Field>
        <Field rule="profile.aboriginal" label="是否為原住民" role="radiogroup" validateOnBlur={false}>
          <Choices name="profile.aboriginal" options={ABORIGINAL} />
        </Field>
        <Field label="戶籍地" role="group">
          <Flag name="profile.regSame">
            與現住址相同 <CurrentCounty />
          </Flag>
        </Field>
        <ShowIf when="profile.regSame!=1">
          <Field rule="profile.regCounty" label="戶籍地縣市" htmlFor="a-regcounty">
            <CountySelect name="profile.regCounty" id="a-regcounty" />
          </Field>
        </ShowIf>
      </StepCard>

      <StepCard no={3} title="疾病史與家族史" desc="供醫師參考，請盡量詳細填寫。">
        <Field
          rule="adult.dx"
          className="q"
          role="group"
          label="疾病史：您曾被診斷有下列哪些疾病？（可複選）"
          validateOnBlur={false}
        >
          <Checks name="adult.dx" options={O.diseases} />
          <ShowIf when="adult.dx=other">
            <Field rule="adult.dxOther">
              <TextInput name="adult.dxOther" maxLength={20} placeholder="請填寫疾病名稱" ariaLabel="其他疾病名稱" />
            </Field>
          </ShowIf>
        </Field>

        <Field rule="adult.med" className="q" role="radiogroup" label="是否長期服藥？" validateOnBlur={false}>
          <Choices name="adult.med" options={O.med} />
          <ShowIf when="adult.med=1">
            <Field rule="adult.medCause">
              <TextInput
                name="adult.medCause"
                maxLength={20}
                placeholder="因為什麼疾病服藥"
                ariaLabel="長期服藥的病因"
              />
            </Field>
          </ShowIf>
        </Field>

        <Field
          rule="adult.fam"
          className="q"
          role="group"
          label="家族史：您的家人有下列哪些疾病？（可複選）"
          validateOnBlur={false}
        >
          <Checks name="adult.fam" options={O.family} />
          <ShowIf when="adult.fam=cancer">
            <Field rule="adult.famCancer" className="field--sub">
              <div className="inline-fields">
                <span className="affix affix--wide">
                  <span className="affix__text">癌症名稱</span>
                  <TextInput name="adult.famCancer" maxLength={12} ariaLabel="家族史癌症名稱" />
                </span>
              </div>
            </Field>
          </ShowIf>
          <ShowIf when="adult.fam=other">
            <Field rule="adult.famOther">
              <TextInput
                name="adult.famOther"
                maxLength={20}
                placeholder="請填寫其他疾病名稱"
                ariaLabel="家族史其他疾病名稱"
              />
            </Field>
          </ShowIf>
        </Field>
      </StepCard>

      <StepCard no={4} title="健康行為" desc="請依最近的實際情形回答。">
        <QuestionList questions={ADULT_BEHAVIORS} />
      </StepCard>

      <StepCard no={5} title="憂鬱檢測" desc="請依過去兩週的感受回答。">
        <QuestionList questions={ADULT_DEPRESSION} />
      </StepCard>
    </>
  );
}
