'use client';

import { useFormContext, useText } from '@/components/forms/context';
import { Choices, Field, Flag, ShowIf, TextInput } from '@/components/forms/fields';
import { StepCard } from '@/components/forms/sections';
import { SignatureField } from '@/components/forms/signature';
import { LABOR_UPLOAD_CONSENT, LABOR_UPLOAD_REPRESENTATIVE, LABOR_UPLOAD_USE, LABOR_UPLOAD_YEARS, laborUploadDate } from '@/lib/forms/defs/labor-upload';
import { todayIsoTaipei } from '@/lib/forms/format';
import { HOSPITAL_NAME } from '@/lib/forms/hospital';

function YearsField({ name, label }: { name: string; label: string }) {
  return <Field rule={name} label={label} htmlFor={name} hint="請填 1–999 的整數年數。">
    <div className="rocdate"><span className="date-part date-part--year">
      <TextInput name={name} id={name} digits maxLength={3} /><span className="rocdate__unit">年</span>
    </span></div>
  </Field>;
}

function RocDate({ iso }: { iso: string | null }) {
  if (!iso) return <>尚未填寫</>;
  const [year, month, day] = iso.split('-').map(Number);
  return <time dateTime={iso} suppressHydrationWarning>民國 {year - 1911} 年 {month} 月 {day} 日</time>;
}

function ConsentTerms({ name }: { name: string }) {
  const { readOnly, values } = useFormContext();
  const yearsMode = useText('labor.uploadYearsMode');
  const years = useText('labor.uploadYears');
  const useMode = useText('labor.uploadUseMode');
  const useYears = useText('labor.uploadUseYears');
  const today = readOnly ? null : todayIsoTaipei();
  const from = laborUploadDate(values, 'labor.uploadFrom') ?? today;
  const signed = laborUploadDate(values, 'labor.uploadSigned') ?? today;
  const coverage = yearsMode === 'seven' ? '7 年' : yearsMode === 'custom' ? (years ? `${years} 年` : '自訂年數') : '7 年或自訂年數';
  const usePeriod = useMode === 'permanent' ? '永久' : useMode === 'custom' ? (useYears ? `${useYears} 年內` : '自訂年數內') : '永久或自訂年數內';

  return <div className="labor-consent__clauses">
    <h3>完整同意書與個人資料權利</h3>
    <p className="labor-consent__document-title">個人自費檢驗（查）、藥品、醫材資料蒐集處理及利用同意書</p>
    <Field rule="labor.uploadFrom" validateOnBlur={false}>
      <p>本人 <strong>{name || '尚未填寫'}</strong> 同意{HOSPITAL_NAME}提供本人自 <strong><RocDate iso={from} /></strong> 起算 <strong>{coverage}</strong>內，於該機構接受自費檢驗（查）、藥品、醫材之個人資料，包括姓名、身分證字號、生日、性別、自費檢驗（查）結果、藥品及醫材等資料。</p>
    </Field>
    <Field rule="labor.uploadSigned" validateOnBlur={false}>
      <p>上述資料自本同意書簽署日期 <strong><RocDate iso={signed} /></strong> 起算 <strong>{usePeriod}</strong>，提供予衛生福利部中央健康保險署（下稱健保署）載入本人之健康存摺。另經本人勾選同意時，亦提供至健保醫療資訊雲端查詢系統。上述資料得於本人醫療需要範圍內予以蒐集、處理或利用。</p>
    </Field>
    <p>本人已瞭解就提供之個人資料得依個人資料保護法第 3 條規定，保留隨時取消本同意書之權利，並得行使：申請查詢或請求閱覽、製給複製本、補充、更正、停止蒐集、處理或利用及請求刪除等權利。</p>
    <p>此致　{HOSPITAL_NAME}、衛生福利部中央健康保險署</p>
  </div>;
}

export function LaborUploadConsent() {
  const { readOnly } = useFormContext();
  const consent = useText('labor.uploadConsent');
  const name = useText('profile.name');
  const representativeName = useText('labor.uploadRepresentativeName');
  return <StepCard title="資料上傳同意書" className="labor-consent" desc="同意後，您可在健康存摺查閱依本同意書提供的自費檢驗（查）、藥品及醫材資料。">
    <div className="labor-consent__terms">
      <ConsentTerms name={name} />
      <div className="labor-consent__decision">
        {readOnly && !consent && <p className="field__hint">資料上傳同意書：尚未填寫。</p>}
        <Field rule="labor.uploadConsent" label="是否同意上述個人資料蒐集、處理及利用？" role="radiogroup" validateOnBlur={false} hint="選擇不同意，仍可完成本份健檢問卷。">
          <Choices name="labor.uploadConsent" options={LABOR_UPLOAD_CONSENT} className="labor-consent__answers" />
        </Field>
      </div>
    </div>
    <ShowIf when="labor.uploadConsent=Y">
      <section className="labor-consent__section">
        <h3>設定資料期間與提供方式</h3>
        <div className="labor-consent__periods">
          <div className="labor-consent__period">
            <Field rule="labor.uploadYearsMode" label="提供幾年內的資料？" role="radiogroup" validateOnBlur={false} hint="自資料起算日期算起。">
              <Choices name="labor.uploadYearsMode" options={LABOR_UPLOAD_YEARS} className="choices--list" />
            </Field>
            <ShowIf when="labor.uploadYearsMode=custom"><YearsField name="labor.uploadYears" label="涵蓋資料的年數" /></ShowIf>
          </div>
          <div className="labor-consent__period">
            <Field rule="labor.uploadUseMode" label="同意健保署利用多久？" role="radiogroup" validateOnBlur={false} hint="自簽署日期算起。">
              <Choices name="labor.uploadUseMode" options={LABOR_UPLOAD_USE} className="choices--list" />
            </Field>
            <ShowIf when="labor.uploadUseMode=custom"><YearsField name="labor.uploadUseYears" label="自簽署日起的利用年數" /></ShowIf>
          </div>
        </div>
        <Field label={<>提供方式 <span className="opt">雲端查詢選填</span></>} hint="已包含健康存摺。" validateOnBlur={false}>
          <Flag name="labor.uploadCloud">另同意提供至健保醫療資訊雲端查詢系統</Flag>
        </Field>
        <Field rule="labor.uploadHasRepresentative" label="是否有法定代理人？" role="radiogroup" validateOnBlur={false}>
          <Choices name="labor.uploadHasRepresentative" options={LABOR_UPLOAD_REPRESENTATIVE} />
        </Field>
        <ShowIf when="labor.uploadHasRepresentative=Y">
          <Field rule="labor.uploadRepresentativeName" label="法定代理人姓名" htmlFor="labor-representative-name">
            <TextInput name="labor.uploadRepresentativeName" id="labor-representative-name" maxLength={40} />
          </Field>
          <Field rule="labor.uploadRepresentativeIdNo" label="法定代理人身分證號／證件號" htmlFor="labor-representative-id">
            <TextInput name="labor.uploadRepresentativeIdNo" id="labor-representative-id" uppercase maxLength={20} />
          </Field>
        </ShowIf>
        <Field rule="labor.uploadSignature" label="立同意書人簽名" validateOnBlur={false} hint="請先確認上方資料與同意範圍再簽名。修改後需重新簽名。">
          <SignatureField name="labor.uploadSignature" signer={name || '立同意書人'} />
        </Field>
        <ShowIf when="labor.uploadHasRepresentative=Y">
          <Field rule="labor.uploadRepresentativeSignature" label="法定代理人簽名" validateOnBlur={false}>
            <SignatureField name="labor.uploadRepresentativeSignature" signer={representativeName || '法定代理人'} />
          </Field>
        </ShowIf>
      </section>
    </ShowIf>
  </StepCard>;
}
