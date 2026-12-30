import { APPOINTMENT_CATEGORY, APPOINTMENT_NAME, APPOINTMENT_PUBLIC_PATH, APPOINTMENT_SLUG } from '@/lib/appointments/catalog';
import { FORM_IDS, FORMS, type FormId } from './catalog';

export type PublicFormId = FormId | typeof APPOINTMENT_CATEGORY;

/** 民眾端所有項目：表單一覽與空白表單預覽共用，新增表單時兩處一起出現。 */
export const PUBLIC_ENTRIES: { id: PublicFormId; slug: string; href: string; name: string; description: string; printFormId: FormId }[] = [
  ...FORM_IDS.map((id) => ({
    id,
    slug: id,
    href: `/f/${id}`,
    name: FORMS[id].name,
    description: FORMS[id].officialTitle,
    printFormId: id,
  })),
  {
    id: APPOINTMENT_CATEGORY,
    slug: APPOINTMENT_SLUG,
    href: APPOINTMENT_PUBLIC_PATH,
    name: APPOINTMENT_NAME,
    description: '選擇健檢日期與套餐，或查詢既有預約',
    // 預約本身沒有專屬紙本；預約後填寫、列印的是勞工健康檢查表。
    printFormId: 'labor',
  },
];
