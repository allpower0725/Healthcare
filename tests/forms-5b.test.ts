import { describe, expect, it } from 'vitest';
import type { FormValues } from '@/db/schema';
import { FIT_AGE_SLOTS, fitAgeSlots, fitDef } from '@/lib/forms/defs/fit';
import { hpDef, hpOnSet } from '@/lib/forms/defs/hp';
import { oralDef } from '@/lib/forms/defs/oral';
import { papDef } from '@/lib/forms/defs/pap';
import { type FormDef, missingStarred, sanitize, validateRules } from '@/lib/forms/engine';
import { fitPublicSample, hpPublicSample, oralPublicSample, papPublicSample } from './fixtures';

const NOW = new Date('2026-10-24T04:00:00Z');
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgo=';

/** 民眾區：樣本資料加上修改後清理、驗證 */
const publicKit = (def: FormDef, sample: () => FormValues) => ({
  clean: (patch: FormValues = {}) => sanitize(def, 'public', { ...sample(), ...patch }),
  errors: (patch: FormValues = {}) =>
    validateRules(def.publicRules, sanitize(def, 'public', { ...sample(), ...patch }), NOW),
  defaults: (patch: FormValues = {}) => {
    const pub = sanitize(def, 'public', { ...sample(), ...patch });
    return sanitize(def, 'staff', def.staffDefaults(pub, NOW), pub);
  },
});

describe('子宮頸抹片', () => {
  const { clean, errors, defaults } = publicKit(papDef, papPublicSample);

  it('完整填寫時通過驗證', () => {
    expect(errors()).toEqual({});
  });

  it('已停經時不問最後一次月經日期；未停經須填民國年，月、日可留空，但不可晚於今天', () => {
    const lmp = (y: string, m: string, d: string) => ({ 'pap.q11Y': y, 'pap.q11M': m, 'pap.q11D': d });
    expect(clean({ 'pap.q10': '1' })).toMatchObject(lmp('', '', ''));
    expect(errors({ 'pap.q10': '1', ...lmp('', '', '') })).toEqual({});
    expect(errors(lmp('', '', ''))).toEqual({ 'pap.q11': '請填寫最後一次月經的民國年' });
    expect(errors(lmp('', '9', '1'))).toEqual({ 'pap.q11': '請填寫民國年' });
    expect(errors(lmp('115', '', ''))).toEqual({});
    expect(errors(lmp('115', '9', ''))).toEqual({});
    expect(errors(lmp('115', '', '5'))).toEqual({ 'pap.q11': '填寫日時，請一併填寫月份' });
    expect(errors(lmp('115', '2', '30'))).toEqual({ 'pap.q11': '日期不存在，請再確認' });
    expect(errors(lmp('116', '', ''))).toEqual({ 'pap.q11': '日期不可晚於今天' });
    expect(errors({ 'pap.q11M': '11' })).toEqual({ 'pap.q11': '日期不可晚於今天' });
  });

  it('沒接種 HPV 疫苗時清掉接種年份', () => {
    expect(clean({ 'pap.q15': '2' })['pap.q15Year']).toBe('');
  });

  it('預設值：本國身分證預選本國籍，其餘預選外籍；帶入本院名稱、代碼與今天；採檢的抹片資料選項不預選，判讀機構、檢體種類、閱片方式預設合作病理中心', () => {
    expect(defaults()).toMatchObject({
      'pap.nationality': '1',
      'pap.van': '1',
      'pap.pay': '1',
      'pap.redo': '2',
      'pap.doubleCervix': '',
      'pap.collectorRole': '',
      'pap.withHpv': '',
      'pap.purpose': '',
      'pap.specimenType': '1',
      'pap.readMethod': '1',
      'pap.readOrgName': '聯合病理中心',
      'pap.readOrgCode': '4202020017',
      'pap.collectOrgName': '烏日澄清醫院',
      'pap.collectOrgCode': '1536151042',
      'pap.collectY': '115',
      'pap.collectM': '10',
      'pap.collectD': '24',
    });
    expect(defaults({ 'profile.idNo': 'P12345678' })['pap.nationality']).toBe('2');
  });

  it('抹片難以判讀之原因最多二個，抹片良好時清空；選項以外的診斷不收', () => {
    const poor = sanitize(papDef, 'staff', {
      'pap.quality': '3',
      'pap.qualityReason': ['1', '2', '8'],
      'pap.qualityReasonOther': '其他原因',
      'pap.dx': '14',
      'pap.dxOther': 'x',
      'pap.ctCode': 'ab',
    });
    // 第三個「其他」被截掉，其說明也跟著清空
    expect(poor).toMatchObject({
      'pap.qualityReason': ['1', '2'],
      'pap.qualityReasonOther': '',
      'pap.dx': '14',
      'pap.dxOther': 'x',
      'pap.ctCode': 'AB',
    });
    const good = sanitize(papDef, 'staff', { 'pap.quality': '1', 'pap.qualityReason': ['1'], 'pap.dx': '99' });
    expect(good).toMatchObject({ 'pap.qualityReason': [], 'pap.dx': '' });
  });

  it('＊欄位：抹片良好時不提醒難以判讀之原因', () => {
    expect(missingStarred(papDef, { 'pap.quality': '1' })).not.toContain('抹片尚可或難以判讀之原因');
    expect(missingStarred(papDef, { 'pap.quality': '2' })).toContain('抹片尚可或難以判讀之原因');
  });
});

describe('口腔黏膜檢查', () => {
  const { errors, defaults } = publicKit(oralDef, oralPublicSample);

  it('完整填寫時通過驗證', () => {
    expect(errors()).toEqual({});
  });

  it('性別必填；手機選填，有填時檢查格式', () => {
    expect(errors({ 'profile.sex': '', 'profile.mobile': '123' })).toEqual({
      'profile.sex': '請選擇一個選項',
      'profile.mobile': '請輸入含區碼的完整號碼，例如 0912345678 或 04-23456789',
    });
    expect(errors({ 'profile.mobile': '0987654321' })).toEqual({});
  });

  it('預設值：支付方式、篩檢地點、檢查醫師科別③、本院名稱及代碼、今天', () => {
    expect(defaults()).toMatchObject({
      'oral.pay': '1',
      'oral.site': '2',
      'oral.dept': '3',
      'oral.clinic': '烏日澄清醫院 1536151042',
      'oral.visitY': '115',
      'oral.visitM': '10',
      'oral.visitD': '24',
    });
  });

  it('未發現異常時清掉部位圖、轉診單與複檢結果', () => {
    const staff = {
      'oral.mapMarks': SIGNATURE,
      'oral.referHospital': '中國醫藥大學附設醫院',
      'oral.followed': '1',
      'oral.confirmY': '115',
      'oral.biopsy': '1',
      'oral.treat': '0',
    };
    expect(sanitize(oralDef, 'staff', { ...staff, 'oral.result': '0' })).toMatchObject({
      'oral.mapMarks': '',
      'oral.referHospital': '',
      'oral.followed': '',
      'oral.confirmY': '',
      'oral.biopsy': '',
      'oral.treat': '',
    });
    expect(sanitize(oralDef, 'staff', { ...staff, 'oral.result': '71' })).toMatchObject(staff);
  });

  it('上皮變異才填分級；有接受複檢才檢查複檢日期', () => {
    const clean = sanitize(oralDef, 'staff', { 'oral.result': '1', 'oral.pathDx': '21', 'oral.pathGrade': '23' });
    expect(clean['oral.pathGrade']).toBe('');
    const date = { 'oral.confirmY': '115', 'oral.confirmM': '2', 'oral.confirmD': '30' };
    expect(validateRules(oralDef.staffRules, { 'oral.result': '1', 'oral.followed': '0', ...date }, NOW)).toEqual({});
    expect(validateRules(oralDef.staffRules, { 'oral.result': '1', 'oral.followed': '1', ...date }, NOW)).toEqual({
      'oral.confirm': '日期不存在，請再確認',
    });
  });

  it('院所區選了需說明的選項，後面的輸入欄必填；沒選時不要求', () => {
    const staffErrors = (values: FormValues) => validateRules(oralDef.staffRules, sanitize(oralDef, 'staff', values), NOW);
    expect(staffErrors({ 'oral.result': '99', 'oral.followed': '0', 'oral.noReason': '6', 'oral.clinDx': '99', 'oral.pathDx': '99', 'oral.treat': '99' })).toEqual({
      'oral.resultOther': '請說明其他轉介原因',
      'oral.noReasonOther': '請說明其他沒有接受複檢的理由',
      'oral.clinDxOther': '請說明其他臨床診斷',
      'oral.pathDxOther': '請說明其他病理診斷',
      'oral.treatOther': '請說明其他治療',
    });
    expect(staffErrors({ 'oral.result': '1', 'oral.treat': '1' })).toEqual({ 'oral.treatHospital': '請填寫治療醫院名稱及代碼' });
    expect(staffErrors({ 'oral.result': '1', 'oral.treat': '2' })).toEqual({ 'oral.refuseReason': '請填寫拒絕治療理由' });
    expect(staffErrors({ 'oral.result': '1', 'oral.treat': '2', 'oral.refuseReason': '個人因素' })).toEqual({});
    // 未發現異常時，轉介後的說明欄隱藏也不檢查
    expect(staffErrors({ 'oral.result': '0', 'oral.treat': '99', 'oral.clinDx': '99' })).toEqual({});
  });
});

describe('胃幽門螺旋桿菌', () => {
  const { clean, errors, defaults } = publicKit(hpDef, hpPublicSample);

  it('完整填寫時通過驗證', () => {
    expect(errors()).toEqual({});
  });

  it('個人病史至少選一項，「無」與其他疾病互斥；選「無」時不問發生年份', () => {
    expect(errors({ 'hp.pmh': [] })).toEqual({ 'hp.pmh': '請至少選擇一項；沒有請選「無」' });
    expect(clean({ 'hp.pmh': ['none', 'gu'] })['hp.pmh']).toEqual(['gu']);
    expect(clean({ 'hp.pmh': ['none'] })).toMatchObject({ 'hp.pmh': ['none'], 'hp.pmhYear': '' });
  });

  it('原住民須填族別；不是原住民時清掉族別', () => {
    expect(errors({ 'profile.aboriginal': 'Y' })).toEqual({ 'profile.tribe': '請填寫族別' });
    expect(clean({ 'profile.tribe': '阿美族' })['profile.tribe']).toBe('');
  });

  it('家族病史選「有」須勾家人；選「無」時清掉家人與人數', () => {
    expect(errors({ 'hp.famHp': 'Y' })).toEqual({ 'hp.famHpRel': '請勾選是哪些家人' });
    expect(clean({ 'hp.famGc': 'N' })).toMatchObject({ 'hp.famGcRel': [], 'hp.famGcSib': '' });
  });

  it('有服藥須勾藥物；沒勾抗血小板藥物時清掉其細項', () => {
    expect(errors({ 'hp.meds': 'Y' })).toEqual({ 'hp.medList': '請勾選服用的藥物' });
    const meds = { 'hp.meds': 'Y', 'hp.antiplatelet': ['1'] };
    expect(clean({ ...meds, 'hp.medList': ['3'] })['hp.antiplatelet']).toEqual(['1']);
    expect(clean({ ...meds, 'hp.medList': ['1'] })['hp.antiplatelet']).toEqual([]);
  });

  it('勾選後的說明欄必填：職業、其他疾病、過敏藥物、其他藥名、生活型態其他；沒勾時不要求', () => {
    expect(errors({ 'hp.jobName': '' })).toEqual({ 'hp.jobName': '請填寫職業' });
    expect(errors({ 'hp.job': 'N', 'hp.jobName': '' })).toEqual({});
    expect(errors({ 'hp.pmh': ['gastritis', 'other'] })).toEqual({ 'hp.pmhOther': '請填寫其他疾病名稱' });
    expect(errors({ 'hp.allergy': 'Y' })).toEqual({ 'hp.allergyDrug': '請填寫過敏藥物名稱' });
    const meds = { 'hp.meds': 'Y', 'hp.medList': ['3', '4'], 'hp.antiplatelet': ['3'], 'hp.anticoag': ['2'] };
    expect(errors(meds)).toEqual({
      'hp.antiplateletOther': '請填寫其他抗血小板藥物名稱',
      'hp.anticoagOther': '請填寫其他抗凝血劑名稱',
    });
    expect(errors({ ...meds, 'hp.antiplateletOther': '百達生', 'hp.anticoagOther': '拜瑞妥' })).toEqual({});
    expect(errors({ 'hp.smoke': '3', 'hp.drink': '3', 'hp.betel': '3' })).toEqual({
      'hp.smokeOther': '請說明其他吸菸情形',
      'hp.drinkOther': '請說明其他喝酒情形',
      'hp.betelOther': '請說明其他嚼檳榔情形',
    });
  });

  it('畫面隱藏的舊勾選不觸發必填：改回沒服藥時不檢查其他藥名', () => {
    // 填寫中的資料保留隱藏欄位的值，規則要看上層題目的完整條件
    const raw = { ...hpPublicSample(), 'hp.meds': 'N', 'hp.medList': ['3'], 'hp.antiplatelet': ['3'], 'hp.antiplateletOther': '' };
    expect(validateRules(hpDef.publicRules, raw, NOW)).toEqual({});
    const famRaw = { ...hpPublicSample(), 'hp.famGc': 'N', 'hp.famGcSib': '' };
    expect(validateRules(hpDef.publicRules, famRaw, NOW)).toEqual({});
  });

  it('個人病史的發生年份、胃鏡檢查年份：民國年與「不詳」擇一必填', () => {
    expect(errors({ 'hp.pmhYear': '' })).toEqual({ 'hp.pmhYear': '請填寫發生的民國年，或勾選不詳' });
    expect(errors({ 'hp.pmhYear': '', 'hp.pmhYearU': '1' })).toEqual({});
    expect(errors({ 'hp.endoYearU': '' })).toEqual({ 'hp.endoYear': '請填寫檢查的民國年，或勾選不詳' });
    expect(errors({ 'hp.endoYearU': '', 'hp.endoYear': '112' })).toEqual({});
    expect(errors({ 'hp.pmh': ['none'], 'hp.pmhYear': '' })).toEqual({});
  });

  it('家族病史勾了兄弟姊妹、子女、其他：人數必填，胃癌家族史可改勾人數不詳；其他須填稱謂', () => {
    const hp = { 'hp.famHp': 'Y', 'hp.famHpRel': ['sibling', 'child', 'other'] };
    expect(errors(hp)).toEqual({
      'hp.famHpSib': '請填寫兄弟姊妹人數',
      'hp.famHpChild': '請填寫子女人數',
      'hp.famHpOther': '請填寫其他家人的稱謂及人數',
    });
    expect(errors({ ...hp, 'hp.famHpSib': '2', 'hp.famHpChild': '0', 'hp.famHpOther': '祖父' })).toEqual({
      'hp.famHpChild': '請填寫不小於 1 的數值',
      'hp.famHpOther': '請填寫其他家人的稱謂及人數',
    });
    expect(errors({ ...hp, 'hp.famHpSib': '2', 'hp.famHpChild': '1', 'hp.famHpOther': '祖父', 'hp.famHpOtherN': '1' })).toEqual({});
    expect(errors({ 'hp.famPu': 'Y', 'hp.famPuRel': ['other'], 'hp.famPuOtherN': '1' })).toEqual({
      'hp.famPuOther': '請填寫其他家人的稱謂及人數',
    });

    const gc = { 'hp.famGcRel': ['sibling', 'child', 'other'], 'hp.famGcSib': '' };
    expect(errors(gc)).toEqual({
      'hp.famGcSib': '請填寫兄弟姊妹人數，或勾選人數不詳',
      'hp.famGcChild': '請填寫子女人數，或勾選人數不詳',
      'hp.famGcOther': '請填寫其他家人的稱謂及人數，或勾選人數不詳',
    });
    expect(errors({ ...gc, 'hp.famGcSibU': '1', 'hp.famGcChild': '3', 'hp.famGcOther': '叔叔', 'hp.famGcOtherU': '1' })).toEqual({});
    expect(errors({ ...gc, 'hp.famGcSibU': '1', 'hp.famGcChildU': '1', 'hp.famGcOtherU': '1' })).toEqual({
      'hp.famGcOther': '請填寫其他家人的稱謂及人數，或勾選人數不詳',
    });
  });

  it('年份（人數）與「不詳」擇一', () => {
    const values: FormValues = {};
    const set = (key: string, value: string | string[]) => {
      values[key] = value;
    };
    hpOnSet('hp.pmhYear', '110', set);
    hpOnSet('hp.famGcChildU', '1', set);
    expect(values).toEqual({ 'hp.pmhYearU': '', 'hp.famGcChild': '' });
    hpOnSet('hp.endoYear', '', set);
    expect(values).not.toHaveProperty('hp.endoYearU');
  });

  it('預設值：支付方式、採檢單位與代碼、今天；第二次門診日期留空', () => {
    expect(defaults()).toMatchObject({
      'hp.pay': '1',
      'hp.unit': '烏日澄清醫院',
      'hp.unitCode': '1536151042',
      'hp.visitY': '115',
      'hp.visit2Y': '',
    });
  });
});

describe('糞便潛血檢查：民眾區', () => {
  const { clean, errors } = publicKit(fitDef, fitPublicSample);
  const noAnnex = { 'fit.smoke': '0', 'fit.famCrc': '0', 'fit.famCa': '2' };

  it('完整填寫時通過驗證', () => {
    expect(errors()).toEqual({});
  });

  it('吸菸及家族史都不是「有」時，附表不需填寫也不需簽名', () => {
    expect(errors({ ...noAnnex, 'fit.sigAnnex': '' })).toEqual({});
    expect(clean(noAnnex)).toMatchObject({
      'fit.smokeAge': '',
      'fit.annexConsent': '',
      'fit.smokeHabit': '',
      'fit.t1Rel': [],
      'fit.t1FatherAge1': '',
      'fit.sigAnnex': '',
    });
  });

  it('附表須選擇是否同意並簽名；不同意時不問吸菸習慣與家族罹癌表', () => {
    expect(errors({ 'fit.annexConsent': '', 'fit.sigAnnex': '' })).toEqual({
      'fit.annexConsent': '請選擇一個選項',
      'fit.sigAnnex': '請點選「點此簽名」完成簽名',
    });
    expect(errors({ 'fit.annexConsent': 'N' })).toEqual({});
    expect(clean({ 'fit.annexConsent': 'N' })).toMatchObject({
      'fit.smokeHabit': '',
      'fit.quitAge': '',
      'fit.t1Rel': [],
      'fit.t1SibAge2': '',
      'fit.sigAnnex': SIGNATURE,
    });
  });

  it('吸菸史為「有」才問吸菸習慣；家族史為「有」須勾家人', () => {
    expect(errors({ 'fit.smokeHabit': '' })).toEqual({ 'fit.smokeHabit': '請選擇一個選項' });
    expect(clean({ 'fit.smoke': '0' })).toMatchObject({ 'fit.smokeHabit': '', 'fit.quitAge': '' });
    expect(errors({ 'fit.t1Rel': [], 'fit.famCa': '1' })).toEqual({
      'fit.t1Rel': '請勾選是哪些家人',
      'fit.t2Rel': '請勾選是哪些家人',
    });
  });

  it('只留勾選家人的資料；父親、母親只有一個罹癌年紀，其他癌症才有癌別', () => {
    const values = clean({
      'fit.t1Rel': ['Sib'],
      'fit.t1FatherAge2': '70',
      'fit.t1SibN': '3',
      'fit.t1SibAge3': '7x0',
      'fit.t1SibType': '肺癌',
      'fit.famCa': '1',
      'fit.t2Rel': ['Mother'],
      'fit.t2MotherType': '乳癌',
    });
    expect(values).toMatchObject({
      'fit.t1FatherAge1': '',
      'fit.t1SibAge3': '70',
      'fit.t2MotherType': '乳癌',
    });
    expect(values).not.toHaveProperty('fit.t1FatherAge2');
    expect(values).not.toHaveProperty('fit.t1SibType');
    expect(values).not.toHaveProperty('fit.t1FatherN');
  });

  it('選了「有」後的年齡必填；勾選的家人：其他癌症的癌別、罹癌人數、每一格罹癌年紀都必填', () => {
    expect(errors({ 'fit.smokeAge': '', 'fit.quitAge': ' ' })).toEqual({
      'fit.smokeAge': '請填寫開始吸菸年齡',
      'fit.quitAge': '請填寫戒菸年齡',
    });
    expect(errors({ 'fit.t1FatherAge1': '', 'fit.t1SibN': '', 'fit.famCa': '1', 'fit.t2Rel': ['Child', 'Father'] })).toEqual({
      'fit.t1FatherAges': '請填寫每一位的罹癌年紀',
      'fit.t1SibN': '請填寫罹癌人數',
      'fit.t2FatherType': '請填寫癌別',
      'fit.t2FatherAges': '請填寫每一位的罹癌年紀',
      'fit.t2ChildN': '請填寫罹癌人數',
    });
    // 其他癌症的子女：人數填幾位，每一位都要填癌別與罹癌年紀
    expect(errors({ 'fit.famCa': '1', 'fit.t2Rel': ['Child'], 'fit.t2ChildN': '2', 'fit.t2ChildType1': '肝癌', 'fit.t2ChildAge1': '50', 'fit.t2ChildAge2': '61' })).toEqual({
      'fit.t2ChildTypes': '請填寫每一位的癌別',
    });
    expect(errors({ 'fit.t1SibN': '0' })).toEqual({ 'fit.t1SibN': '請填寫不小於 1 的數值' });
    expect(errors({ 'fit.t1SibN': '3' })).toEqual({ 'fit.t1SibAges': '請填寫每一位的罹癌年紀' });
    expect(errors({ 'fit.t1SibN': '3', 'fit.t1SibAge3': '70' })).toEqual({});
    expect(
      errors({ 'fit.famCa': '1', 'fit.t2Rel': ['Mother'], 'fit.t2MotherType': '乳癌', 'fit.t2MotherAge1': '52' }),
    ).toEqual({});
  });

  it('罹癌人數填幾位就留幾格罹癌年紀，最多 10 格；人數改少時清掉多出的年紀', () => {
    const ages = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`fit.t2ChildAge${i + 1}`, String(30 + i)]));
    const filled = (values: FormValues) => Object.keys(values).filter((k) => k.startsWith('fit.t2ChildAge') && values[k]);
    const types = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`fit.t2ChildType${i + 1}`, i % 2 ? '肝癌' : '肺癌']));
    const base = { 'fit.famCa': '1', 'fit.t2Rel': ['Child'], ...types, ...ages };
    expect(filled(clean({ ...base, 'fit.t2ChildN': '5' }))).toHaveLength(5);
    expect(filled(clean({ ...base, 'fit.t2ChildN': '05' }))).toHaveLength(5);
    expect(filled(clean({ ...base, 'fit.t2ChildN': '15' }))).toHaveLength(FIT_AGE_SLOTS);
    expect(clean({ ...base, 'fit.t2ChildN': '15' })).not.toHaveProperty('fit.t2ChildAge11');
    expect(clean({ ...base, 'fit.t2ChildN': '15' })).not.toHaveProperty('fit.t2ChildType11');
    expect(Object.keys(clean({ ...base, 'fit.t2ChildN': '3' })).filter((k) => k.startsWith('fit.t2ChildType') && clean({ ...base, 'fit.t2ChildN': '3' })[k])).toEqual([
      'fit.t2ChildType1',
      'fit.t2ChildType2',
      'fit.t2ChildType3',
    ]);
    // 改版前子女共填的一個癌別不再收
    expect(clean({ ...base, 'fit.t2ChildN': '3', 'fit.t2ChildType': '肝癌' })).not.toHaveProperty('fit.t2ChildType');
    expect(errors({ ...base, 'fit.t2ChildN': '15' })).toEqual({});
    expect(errors({ ...base, 'fit.t2ChildN': '5', 'fit.t2ChildAge5': '' })).toEqual({ 'fit.t2ChildAges': '請填寫每一位的罹癌年紀' });
    expect([fitAgeSlots(''), fitAgeSlots('03'), fitAgeSlots('12'), fitAgeSlots(['3'])]).toEqual([0, 3, 10, 0]);
  });
});

describe('糞便潛血檢查：院所區', () => {
  const { defaults } = publicKit(fitDef, fitPublicSample);

  it('預設值：本院名稱及代碼、今天；評值（一）帶入姓名、身分證號與預選的檢核項目；附表不適用時不帶訪問日期', () => {
    expect(defaults()).toMatchObject({
      'fit.pay': '1',
      'fit.site': '2',
      'fit.clinic': '烏日澄清醫院 1536151042',
      'fit.lab': '聯合醫事檢驗所/JY03290030',
      'fit.reagent': '0',
      'fit.visitY': '115',
      'fit.edu1Y': '115',
      'fit.edu1Name': '王大明',
      'fit.edu1Pid': 'A234567893',
      'fit.edu1S1': ['age'],
      'fit.edu1S2': ['purpose', 'method', 'body', 'report'],
      'fit.edu1S3': ['risk'],
      'fit.edu1S4': ['chart'],
      'fit.edu1S5': ['1'],
      'fit.edu1S6': ['1'],
      'fit.edu2Y': '',
      'fit.edu2S1': [],
      'fit.ivY': '115',
    });
    expect(defaults({ 'fit.smoke': '0', 'fit.famCrc': '0', 'fit.famCa': '0' })).toMatchObject({
      'fit.ivY': '',
      'fit.ivM': '',
      'fit.ivD': '',
    });
  });

  it('附表不適用時清掉訪問人員簽名（依民眾的答案判斷）', () => {
    const staff = { 'fit.sigInterviewer': SIGNATURE };
    expect(sanitize(fitDef, 'staff', staff, fitPublicSample())['fit.sigInterviewer']).toBe(SIGNATURE);
    const noAnnex = sanitize(fitDef, 'public', { ...fitPublicSample(), 'fit.smoke': '0', 'fit.famCrc': '0' });
    expect(sanitize(fitDef, 'staff', staff, noAnnex)['fit.sigInterviewer']).toBe('');
  });

  it('陰性時清掉確診結果；陽性未確診時只留理由', () => {
    const confirmed = {
      'fit.followed': '1',
      'fit.confirmHospital': '烏日澄清醫院',
      'fit.confirmY': '115',
      'fit.method': '1',
      'fit.dx': ['3'],
      'fit.polypCut': '2',
    };
    expect(sanitize(fitDef, 'staff', { ...confirmed, 'fit.result': '0' })).toMatchObject({
      'fit.followed': '',
      'fit.confirmHospital': '',
      'fit.confirmY': '',
      'fit.method': '',
      'fit.dx': [],
      'fit.polypCut': '',
    });
    expect(sanitize(fitDef, 'staff', { ...confirmed, 'fit.result': '1' })).toMatchObject(confirmed);
    expect(
      sanitize(fitDef, 'staff', {
        ...confirmed,
        'fit.result': '1',
        'fit.followed': '0',
        'fit.noReason': '6',
        'fit.noReasonOther': '個案另行就醫',
      }),
    ).toMatchObject({ 'fit.noReason': '6', 'fit.noReasonOther': '個案另行就醫', 'fit.confirmHospital': '', 'fit.dx': [] });
  });

  it('診斷「正常」與其他互斥；有息肉才問有無切除', () => {
    const base = { 'fit.result': '1', 'fit.followed': '1', 'fit.polypCut': '2' };
    expect(sanitize(fitDef, 'staff', { ...base, 'fit.dx': ['0', '3'] })).toMatchObject({
      'fit.dx': ['3'],
      'fit.polypCut': '2',
    });
    expect(sanitize(fitDef, 'staff', { ...base, 'fit.dx': ['0'] })).toMatchObject({ 'fit.dx': ['0'], 'fit.polypCut': '' });
  });

  it('衛教檢核表：步驟三「已說明危險因子」與「不適用」互斥；選項以外的值不收', () => {
    const clean = sanitize(fitDef, 'staff', { 'fit.edu1S3': ['risk', 'na'], 'fit.edu2S1': ['age', 'x'], 'fit.edu2S5': ['1'] });
    expect(clean).toMatchObject({ 'fit.edu1S3': ['risk'], 'fit.edu2S1': ['age'], 'fit.edu2S5': ['1'] });
  });

  it('確診日期只在有接受確診時檢查', () => {
    const date = { 'fit.confirmY': '115', 'fit.confirmM': '2', 'fit.confirmD': '30' };
    expect(validateRules(fitDef.staffRules, { 'fit.result': '1', 'fit.followed': '0', ...date }, NOW)).toEqual({});
    expect(validateRules(fitDef.staffRules, { 'fit.result': '1', 'fit.followed': '1', ...date }, NOW)).toEqual({
      'fit.confirm': '日期不存在，請再確認',
    });
  });
});
