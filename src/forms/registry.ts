'use client';

import type { ComponentType } from 'react';
import type { FormValues } from '@/db/schema';
import type { FormId } from '@/lib/forms/catalog';
import { adultOnSet } from '@/lib/forms/defs/adult';
import { prepareFitDraft } from '@/lib/forms/defs/fit';
import { hpOnSet } from '@/lib/forms/defs/hp';
import { laborUploadOnSet, prepareLaborUploadDraft } from '@/lib/forms/defs/labor-upload';
import { AdultPublic } from './adult/public';
import { AdultStaff } from './adult/staff';
import { FitPublic } from './fit/public';
import { FitStaff } from './fit/staff';
import { HpPublic } from './hp/public';
import { HpStaff } from './hp/staff';
import { HpvPublic, hpvOnSet } from './hpv/public';
import { HpvStaff } from './hpv/staff';
import { OralPublic } from './oral/public';
import { OralStaff } from './oral/staff';
import { PapPublic } from './pap/public';
import { PapStaff } from './pap/staff';
import { LaborPublic } from './labor/public';
import { LaborStaff } from './labor/staff';

export type FormUi = {
  Public: ComponentType<{ prefilled: boolean }>;
  /** publicData：民眾填寫內容（唯讀，例：自動計算需要性別、出生日期） */
  Staff: ComponentType<{ publicData: FormValues }>;
  /** 民眾或院所修改某欄位時的連動（例：自動帶入其他題） */
  onSet?: (key: string, value: string | string[], set: (key: string, value: string | string[]) => void) => void;
  prepareDraft?: (values: FormValues) => FormValues;
};

/** 已完成電子化的表單畫面（7 張） */
const FORM_UI: Partial<Record<FormId, FormUi>> = {
  hpv: { Public: HpvPublic, Staff: HpvStaff, onSet: hpvOnSet },
  pap: { Public: PapPublic, Staff: PapStaff },
  oral: { Public: OralPublic, Staff: OralStaff },
  hp: { Public: HpPublic, Staff: HpStaff, onSet: hpOnSet },
  fit: { Public: FitPublic, Staff: FitStaff, prepareDraft: prepareFitDraft },
  adult: { Public: AdultPublic, Staff: AdultStaff, onSet: adultOnSet },
  labor: { Public: LaborPublic, Staff: LaborStaff, onSet: laborUploadOnSet, prepareDraft: prepareLaborUploadDraft },
};

export function getFormUi(formId: FormId) {
  return FORM_UI[formId] ?? null;
}
