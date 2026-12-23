'use client';

import { type MutableRefObject, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingOverlay } from '@/app/admin/loading-overlay';
import { useResultModal } from '@/components/feedback/result-modal';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import type { FormValues } from '@/db/schema';
import { LaborPublic } from '@/forms/labor/public';
import { getFormUi } from '@/forms/registry';
import type { FormId } from '@/lib/forms/catalog';
import { getFormDef } from '@/lib/forms/defs';
import { publicEditErrors, publicEditRules } from '@/lib/forms/public-edit';
import type { PublicEditResult } from '@/lib/submissions/service';
import { savePublic } from './[id]/actions';
import { PublicSubmissionContent } from './public-submission-content';
import { BeforeLeaveContext } from './submission-modal';
import styles from './submissions.module.css';

const ERRORS: Record<Exclude<PublicEditResult, { ok: true }>['reason'], string> = {
  conflict: '資料已被其他人更新，尚未儲存這次的修改。請重新整理頁面，確認最新內容後再修改。',
  invalid_status: '這份表單已不是「待院所確認」，無法修改。請重新整理頁面確認狀態。',
  not_ready: '民眾正在修改，無法同時修改。',
  locked: '這份表單已被鎖定，請重新整理頁面。',
  forbidden: '只有管理者可以修改民眾填寫的資料。',
  not_found: '找不到這筆資料。',
  invalid: '有欄位尚未填寫或格式不正確，請修正後再儲存。',
};
const LEAVE = '民眾資料的修改尚未儲存，離開後會遺失。確定要離開嗎？';

export const confirmDiscard = (dirty: MutableRefObject<boolean>) => !dirty.current || window.confirm(LEAVE);

type Props = {
  id: string;
  formId: FormId;
  values: FormValues;
  canEdit: boolean;
  /** 預約附的勞工表：姓名與出生日期須與預約一致，不能修改 */
  identityLocked?: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  /** 有尚未儲存的修改 */
  dirty: MutableRefObject<boolean>;
  /** 儲存；連線失敗時丟出例外 */
  save: (values: FormValues) => Promise<PublicEditResult | null>;
};

/** 民眾填寫內容；管理者可在「待院所確認」時切換成修改 */
export function PublicDataEditor(props: Props) {
  if (props.editing) return <EditForm {...props} />;
  return (
    <PublicSubmissionContent
      formId={props.formId}
      values={props.values}
      action={props.canEdit && (
        <div className={styles.publicEditBar}>
          <button type="button" className="btn btn--ghost btn--mini" onClick={() => props.onEditingChange(true)}>
            修改民眾資料
          </button>
          <span>管理者可在院所確認前修改，修改會留下紀錄。</span>
        </div>
      )}
    />
  );
}

function EditForm({ formId, values, identityLocked = false, onEditingChange, dirty, save }: Props) {
  const def = getFormDef(formId)!;
  const ui = getFormUi(formId)!;
  const router = useRouter();
  const showModal = useResultModal();
  const heading = useRef<HTMLHeadingElement>(null);
  const [changed, setChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const rules = useMemo(() => publicEditRules(def), [def]);
  const signed = useMemo(() => Object.values(values).some((v) => typeof v === 'string' && v.startsWith('data:image/')), [values]);
  const form = useFormState(def, ui.prepareDraft?.(values) ?? values, {
    rules,
    onSet: ui.onSet,
    onChange: () => {
      dirty.current = true;
      setChanged(true);
    },
  });

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
    const onUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current) event.preventDefault();
    };
    // 站內連結不會觸發 beforeunload，在導覽前先確認
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link || link.getAttribute('target') === '_blank' || confirmDiscard(dirty)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
      dirty.current = false;
    };
  }, [dirty]);

  function showInvalid(errors: Record<string, string>) {
    form.setErrors(errors);
    const [first] = Object.keys(errors);
    showModal({
      title: '修改尚未儲存', tone: 'warning', message: ERRORS.invalid, confirmLabel: '前往修正',
      onClose: () => document.getElementById(`field-${first}`)?.scrollIntoView({ block: 'center' }),
    });
  }

  async function submit() {
    if (saving) return;
    const errors = publicEditErrors(def, values, form.latest.current);
    if (Object.keys(errors).length > 0) return showInvalid(errors);
    form.setErrors({});
    if (!window.confirm(`確定要儲存對民眾資料的修改嗎？${signed ? '\n\n這份表單有民眾的電子簽名，儲存後會清除且無法復原，請列印後由民眾在紙本重新簽名。' : ''}`)) return;

    setSaving(true);
    try {
      const result = await save(form.latest.current);
      if (!result) {
        showModal({ title: '修改尚未儲存', tone: 'error', message: '院所填寫區尚未成功儲存，請檢查畫面提示後再試一次。目前修改內容仍保留。' });
      } else if (result.ok) {
        dirty.current = false;
        showModal({ title: '民眾資料已更新', tone: 'success', message: '修改已儲存，並記錄修改人員與時間。表單狀態仍為「待院所確認」。' });
        onEditingChange(false);
        router.refresh();
      } else if (result.reason === 'invalid') {
        showInvalid(result.errors);
      } else {
        showModal({ title: '修改尚未儲存', tone: 'error', message: ERRORS[result.reason] });
      }
    } catch {
      showModal({ title: '修改尚未儲存', tone: 'error', message: '儲存失敗，請檢查連線後再試一次。目前修改內容仍保留。' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`${styles.publicPart} ${styles.publicEditing}`} aria-labelledby="public-edit-title">
      {saving && <LoadingOverlay message="儲存修改中，請稍候…" />}
      <h2 id="public-edit-title" ref={heading} tabIndex={-1}>修改民眾填寫內容</h2>
      <p className="notice notice--warn">
        請先與民眾確認再修改。{identityLocked ? '姓名、證件與出生日期須與預約一致，不能修改。' : '證件種類與號碼不能修改。'}
        {signed && '這份表單有民眾的電子簽名，儲存修改後會清除，須在紙本重新簽名。'}
      </p>
      <FormContext.Provider value={form.ctx}>
        <fieldset className="public" disabled={saving}>
          <legend className="sr-only">修改民眾填寫內容</legend>
          {formId === 'labor' ? <LaborPublic prefilled={false} identityLocked={identityLocked} /> : <ui.Public prefilled={false} />}
        </fieldset>
      </FormContext.Provider>
      <div className={styles.publicEditActions}>
        <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => {
          if (!dirty.current || window.confirm('確定要放棄這次的修改嗎？')) onEditingChange(false);
        }}>
          取消修改
        </button>
        <button type="button" className="btn btn--primary" disabled={saving || !changed} onClick={() => void submit()}>
          儲存修改
        </button>
      </div>
    </section>
  );
}

/** 預約案件附的勞工健康檢查表；修改中先停用下方的列印與確認預約 */
export function AppointmentIntakeEditor({ id, version, values, canEdit, children }: {
  id: string;
  version: number;
  values: FormValues;
  canEdit: boolean;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const dirty = useRef(false);
  const beforeLeave = useContext(BeforeLeaveContext);
  useEffect(() => {
    if (!beforeLeave) return;
    beforeLeave.current = async () => confirmDiscard(dirty);
    return () => { beforeLeave.current = null; };
  }, [beforeLeave]);

  return (
    <>
      <PublicDataEditor id={id} formId="labor" values={values} canEdit={canEdit} identityLocked
        editing={editing} onEditingChange={setEditing} dirty={dirty} save={(next) => savePublic(id, version, next)} />
      <fieldset className={styles.plainFieldset} disabled={editing}>
        <legend className="sr-only">案件操作</legend>
        {editing && <p className="notice">請先儲存或取消民眾資料的修改，再列印或確認預約。</p>}
        {children}
      </fieldset>
    </>
  );
}
