import type { ComponentType } from 'react';
import type { PrintData } from '@/components/forms/print-kit';
import type { FormId } from '@/lib/forms/catalog';
import { AdultPrint } from './adult/print';
import { FitPrint } from './fit/print';
import { HpPrint } from './hp/print';
import { HpvPrint } from './hpv/print';
import { OralPrint } from './oral/print';
import { PapPrint } from './pap/print';
import { LaborPrint } from './labor/print';

/** 原樣紙本（7 張）；blank 為空白表單，連同依答案才附上的頁面一起印出 */
const FORM_PRINTS: Partial<Record<FormId, ComponentType<{ data: PrintData; blank?: boolean }>>> = {
  hpv: HpvPrint,
  pap: PapPrint,
  oral: OralPrint,
  hp: HpPrint,
  fit: FitPrint,
  adult: AdultPrint,
  labor: LaborPrint,
};

export function getFormPrint(formId: FormId) {
  return FORM_PRINTS[formId] ?? null;
}
