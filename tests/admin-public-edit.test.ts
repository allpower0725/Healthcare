import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { appointments, formSettings, submissionEvents, submissions } from '@/db/schema';
import { returnToPublic, completeSubmission, createPublicSubmission, resubmitPublic, savePublicData, voidSubmission } from '@/lib/submissions/service';
import { hpvPublicSample, laborPublicSample } from './fixtures';
import { createUser, resetDb } from './helpers';

const DEVICE = 'device-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

beforeEach(async () => {
  await resetDb();
  await db.update(formSettings).set({ isOpen: true });
});

async function submit() {
  const result = await createPublicSubmission('hpv', hpvPublicSample(), DEVICE);
  if (!result.ok) throw new Error(result.reason);
  return result.id;
}
const get = async (id: string) => (await db.select().from(submissions).where(eq(submissions.id, id)))[0];
const edits = (id: string) => db.select({ actorId: submissionEvents.actorId }).from(submissionEvents)
  .where(and(eq(submissionEvents.submissionId, id), eq(submissionEvents.action, 'edited')));

describe('管理者修改民眾填寫的資料', () => {
  it('管理者與最高管理者可修改；狀態、送出時間不變，查詢欄位同步並留下紀錄', async () => {
    const id = await submit();
    const before = await get(id);
    for (const [role, name] of [['admin', '王大美'], ['superadmin', '王中美']] as const) {
      const actor = await createUser({ role });
      const row = await get(id);
      expect(await savePublicData(actor.id, id, row.version, { ...row.publicData, 'profile.name': name, 'profile.birthD': '19' }))
        .toEqual({ ok: true, version: row.version + 1 });
      expect(await get(id)).toMatchObject({ status: 'submitted', name, birthDate: '1983-05-19', publicSubmittedAt: before.publicSubmittedAt });
      expect((await edits(id)).at(-1)).toEqual({ actorId: actor.id });
    }
  });

  it('一般人員、停用的管理者不能修改', async () => {
    const id = await submit();
    for (const fields of [{ role: 'staff' }, { role: 'admin', status: 'disabled' }] as const) {
      const actor = await createUser(fields);
      expect(await savePublicData(actor.id, id, 1, { ...hpvPublicSample(), 'profile.name': '改名' })).toEqual({ ok: false, reason: 'forbidden' });
    }
    expect(await get(id)).toMatchObject({ name: '王小美', version: 1 });
  });

  it('只限待院所確認：民眾修改中、已完成、已作廢及版本不符都擋下', async () => {
    const admin = await createUser({ role: 'admin' });
    const next = { ...hpvPublicSample(), 'profile.name': '改名' };
    const returned = await submit();
    expect(await savePublicData(admin.id, returned, 9, next)).toEqual({ ok: false, reason: 'conflict' });
    await returnToPublic(returned, DEVICE);
    expect(await savePublicData(admin.id, returned, 2, next)).toEqual({ ok: false, reason: 'invalid_status' });
    await resubmitPublic(returned, DEVICE, hpvPublicSample());
    await completeSubmission(admin.id, returned, 3, {});
    expect(await savePublicData(admin.id, returned, 4, next)).toEqual({ ok: false, reason: 'invalid_status' });
    const voided = await submit();
    await voidSubmission(admin.id, voided);
    expect(await savePublicData(admin.id, voided, 2, next)).toEqual({ ok: false, reason: 'invalid_status' });
    expect(await edits(returned)).toHaveLength(0);
  });

  it('證件種類與號碼固定，格式錯誤或清空必填時不寫入', async () => {
    const admin = await createUser({ role: 'admin' });
    const id = await submit();
    const { publicData } = await get(id);
    expect(await savePublicData(admin.id, id, 1, { ...publicData, 'hpv.q9': '' })).toMatchObject({ ok: false, reason: 'invalid', errors: { 'hpv.q9': expect.any(String) } });
    expect((await get(id)).version).toBe(1);
    expect(await savePublicData(admin.id, id, 1, { ...publicData, 'profile.idNo': 'B123456780', 'profile.idType': 'passport', 'profile.name': '改名' })).toMatchObject({ ok: true });
    const row = await get(id);
    expect(row).toMatchObject({ idNo: 'A234567893', name: '改名' });
    expect(row.publicData).toMatchObject({ 'profile.idNo': 'A234567893', 'profile.idType': publicData['profile.idType'] });
  });

  it('舊案件原本缺少的必填題不擋，但改到的題目仍要正確；簽名只在實際修改後清除', async () => {
    const admin = await createUser({ role: 'admin' });
    const id = await submit();
    const { publicData } = await get(id);
    const { 'profile.idType': _type, 'hpv.q10': _q10, ...old } = publicData;
    const legacy = { ...old, 'hpv.sigConsent': PNG };
    await db.update(submissions).set({ publicData: legacy }).where(eq(submissions.id, id));

    expect(await savePublicData(admin.id, id, 1, legacy)).toEqual({ ok: true, version: 1 });
    expect((await get(id)).publicData['hpv.sigConsent']).toBe(PNG);
    expect(await edits(id)).toHaveLength(0);

    expect(await savePublicData(admin.id, id, 1, { ...legacy, 'profile.phone': '123' })).toMatchObject({ ok: false, errors: { 'profile.phone': expect.any(String) } });
    expect(await savePublicData(admin.id, id, 1, { ...legacy, 'profile.phone': '0922333444' })).toEqual({ ok: true, version: 2 });
    const row = await get(id);
    expect(row.publicData['profile.phone']).toBe('0922333444');
    expect(row.publicData).not.toHaveProperty(['hpv.sigConsent']);
  });

  it('預約附的勞工表：待確認時可改問卷，姓名生日維持預約資料；確認後不可改', async () => {
    const admin = await createUser({ role: 'admin' });
    const created = await createPublicSubmission('labor', laborPublicSample(), DEVICE);
    if (!created.ok) throw new Error(created.reason);
    const row = await get(created.id);
    const [booking] = await db.insert(appointments).values({ idNo: row.idNo, name: row.name, birthDate: row.birthDate!,
      appointmentDate: '2099-01-05', packageCode: 'new_worker', submissionId: row.id }).returning();

    const next = { ...row.publicData, 'labor.company': '修改後公司', 'profile.name': '別人', 'profile.birthY': '50' };
    expect(await savePublicData(admin.id, row.id, 1, next)).toEqual({ ok: true, version: 2 });
    const saved = await get(row.id);
    expect(saved).toMatchObject({ name: row.name, birthDate: row.birthDate });
    expect(saved.publicData['labor.company']).toBe('修改後公司');

    await db.update(appointments).set({ status: 'confirmed' }).where(eq(appointments.id, booking.id));
    expect(await savePublicData(admin.id, row.id, 2, { ...next, 'labor.company': '再改' })).toEqual({ ok: false, reason: 'invalid_status' });
  });
});
