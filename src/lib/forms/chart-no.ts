// 院所區選填的病歷號：列印時帶入紙本右上角的「病歷號」欄（勞工健檢只印在檢查紀錄頁，資料上傳同意書頁不加）。
// 子宮頸抹片沿用原表單第 16 項的 pap.chartNo，不另設欄位。
import type { FormId } from './catalog';
import type { FieldSpec } from './engine';

export const CHART_NO_MAX_LENGTH = 20;

/** 列印右上角有病歷號欄的表單 */
export const CHART_NO_FORMS = ['labor', 'hpv', 'pap', 'oral', 'hp', 'fit', 'adult'] as const satisfies readonly FormId[];

export type ChartNoFormId = (typeof CHART_NO_FORMS)[number];

export const chartNoKey = (formId: ChartNoFormId) => `${formId}.chartNo`;

/** 院所區的病歷號欄位定義（選填，不列入必填檢查） */
export const chartNoField = (formId: ChartNoFormId): Record<string, FieldSpec> => ({
  [chartNoKey(formId)]: { part: 'staff', kind: 'text', maxLength: CHART_NO_MAX_LENGTH },
});
