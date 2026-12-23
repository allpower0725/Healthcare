// 管理者修改民眾資料時的檢查（瀏覽器與伺服器共用，不可引用伺服器專用模組）
import type { FormValues } from '@/db/schema';
import { type FormDef, sanitize, validateRules } from './engine';

/** 證件種類與號碼由伺服器既有資料固定，不在修改範圍；早期案件沒有證件種類，也不因此擋下。 */
export function publicEditRules(def: FormDef) {
  return def.publicRules.filter((rule) => rule.type !== 'identity');
}

/**
 * 沿用民眾送出的規則，但原本就未通過、這次也沒改到的題目不擋：
 * 改版後才新增的必填題，舊案件沒有答案，不應要求院所代填。
 */
export function publicEditErrors(def: FormDef, original: FormValues, next: FormValues, now = new Date()) {
  const rules = publicEditRules(def);
  const before = sanitize(def, 'public', original);
  const after = sanitize(def, 'public', next);
  const existing = validateRules(rules, before, now);
  const unchanged = (key: string) => JSON.stringify(before[key]) === JSON.stringify(after[key]);
  return validateRules(rules.filter((rule) => !(rule.id in existing && rule.keys.every(unchanged))), after, now);
}
