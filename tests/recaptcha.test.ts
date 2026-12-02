import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublicCaptchaConfig, verifyRecaptcha } from '@/lib/security/recaptcha';
import { PUBLIC_CAPTCHA_ACTIONS } from '@/lib/security/public-protection';
import { recordVerificationEvent } from '@/lib/security/verification-events';
vi.mock('@/lib/security/verification-events', () => ({ recordVerificationEvent: vi.fn(async () => true) }));

const good = () => ({ tokenProperties: { valid: true, hostname: 'wjcch-healthcare.vercel.app', action: PUBLIC_CAPTCHA_ACTIONS.submit }, riskAnalysis: { score: .9 } });
const respond = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.mocked(recordVerificationEvent).mockClear().mockResolvedValue(true);
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('VERCEL', ''); vi.stubEnv('VERCEL_ENV', '');
  vi.stubEnv('RECAPTCHA_DEV_BYPASS', 'false');
  vi.stubEnv('RECAPTCHA_SITE_KEY', 'public-site-key'); vi.stubEnv('RECAPTCHA_PROJECT_ID', 'test-project');
  vi.stubEnv('RECAPTCHA_API_KEY', 'test-server-key'); vi.stubEnv('RECAPTCHA_ALLOWED_HOSTNAMES', 'wjcch-healthcare.vercel.app');
  vi.stubEnv('RECAPTCHA_MIN_SCORE', '0.5'); respond(good());
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('reCAPTCHA 伺服器防護', () => {
  it('以 v1 assessment 驗證；只傳必要欄位，密鑰不放 URL 或前台設定', async () => {
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'fresh-token')).toEqual({ ok: true });
    const [url, request] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://recaptchaenterprise.googleapis.com/v1/projects/test-project/assessments');
    expect(request).toMatchObject({ method: 'POST', cache: 'no-store', headers: { 'X-Goog-Api-Key': 'test-server-key' } });
    expect(JSON.parse(request!.body as string)).toEqual({ event: { token: 'fresh-token', siteKey: 'public-site-key', expectedAction: 'public_submit' } });
    expect(getPublicCaptchaConfig()).toEqual({ mode: 'required', siteKey: 'public-site-key' });
    expect(console.warn).not.toHaveBeenCalled();
  });
  it.each([undefined, null, '', ' ', 12, {}, 'a'.repeat(16385)])('空白或不合法 token 不發出 assessment（%s）', async token => {
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, token)).toMatchObject({ ok: false, reason: 'verification_failed' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    new Date(Date.now() - 178461).toISOString(),
    new Date(Date.now() + 60000).toISOString(),
    'invalid',
  ])('Google 判定有效且評分為 1.0 時，建立時間 %s 不影響結果', async createTime => {
    const body = good();
    respond({ tokenProperties: { ...body.tokenProperties, createTime }, riskAnalysis: { score: 1 } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toEqual({ ok: true });
  });
  it.each(['EXPIRED', 'DUPE'])('Google 回傳 %s 時，即使評分為 1.0 仍拒絕', async invalidReason => {
    const body = good();
    respond({ tokenProperties: { ...body.tokenProperties, valid: false, invalidReason }, riskAnalysis: { score: 1 } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({
      ok: false, reason: 'verification_failed', reference: expect.stringMatching(/^RC-S03-/),
    });
    expect(recordVerificationEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      code: 'token_invalid', details: expect.objectContaining({ tokenValid: false, invalidReason }),
    }));
  });
  it.each([.1, -1, 1.1, '0.9', null, undefined])('拒絕低分或錯誤分數：%s', async score => {
    respond({ ...good(), riskAnalysis: { score } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false });
  });
  it('門檻可調整，回應新增未知欄位不影響驗證', async () => {
    vi.stubEnv('RECAPTCHA_MIN_SCORE', '.95');
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false });
    vi.stubEnv('RECAPTCHA_MIN_SCORE', '.9'); respond({ ...good(), futureField: 'ignored' });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toEqual({ ok: true });
  });
  it.each(['RECAPTCHA_SITE_KEY', 'RECAPTCHA_PROJECT_ID', 'RECAPTCHA_API_KEY', 'RECAPTCHA_ALLOWED_HOSTNAMES'])('缺少 %s 拒絕放行', async key => {
    vi.stubEnv(key, '');
    expect(getPublicCaptchaConfig()).toEqual({ mode: 'unavailable', siteKey: '' });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, reason: 'verification_unavailable' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['https://example.com', '*.vercel.app', 'localhost:3000', 'example.com,'])('不接受過寬或格式錯誤的 hostname 設定：%s', hostname => {
    vi.stubEnv('RECAPTCHA_ALLOWED_HOSTNAMES', hostname); expect(getPublicCaptchaConfig().mode).toBe('unavailable');
  });
  it.each(['NaN', '-1', '1.1'])('門檻設定無效時不放行：%s', async score => {
    vi.stubEnv('RECAPTCHA_MIN_SCORE', score);
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, reason: 'verification_unavailable' });
  });
  it('服務錯誤、非 JSON 及網路逾時皆安全拒絕，不外洩錯誤內容', async () => {
    respond({ error: 'remote details' }, 503);
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, reason: 'verification_unavailable' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('invalid json')));
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, reason: 'verification_unavailable' });
    vi.stubGlobal('fetch', vi.fn(async (_url, request) => {
      expect(request.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException('request timeout', 'TimeoutError');
    }));
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, reason: 'verification_unavailable' });
  });
  it('略過模式只允許明確開啟的本機 development，production／Vercel 均不能略過', async () => {
    vi.stubEnv('RECAPTCHA_API_KEY', ''); vi.stubEnv('RECAPTCHA_DEV_BYPASS', 'true');
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, '')).toMatchObject({ ok: false });
    vi.stubEnv('NODE_ENV', 'development');
    expect(getPublicCaptchaConfig().mode).toBe('development-bypass');
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, '')).toEqual({ ok: true });
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(getPublicCaptchaConfig().mode).toBe('unavailable');
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, '')).toMatchObject({ ok: false });
  });

  it('低分記錄動作、分數、門檻及白名單原因，不放寬原有拒絕結果', async () => {
    const body = good();
    respond({ ...body, tokenProperties: { ...body.tokenProperties, action: PUBLIC_CAPTCHA_ACTIONS.appointmentLookup },
      riskAnalysis: { score: .3, reasons: ['LOW_CONFIDENCE_SCORE', 'not-a-safe-code'] } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.appointmentLookup, 'private-token-value'))
      .toMatchObject({ ok: false, reason: 'verification_failed' });
    expect(console.warn).toHaveBeenCalledExactlyOnceWith('[reCAPTCHA]', expect.objectContaining({
      event: 'verification_rejected', action: 'appointment_lookup', code: 'score_below_threshold',
      tokenValid: true, actionMatches: true, hostnameAllowed: true,
      minScore: .5, score: .3, riskReasons: ['LOW_CONFIDENCE_SCORE'],
    }));
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('private-token-value');
  });

  it.each([
    [{ valid: undefined }, 'token_invalid'],
    [{ action: 'public_return' }, 'action_mismatch'],
    [{ hostname: 'unknown.example' }, 'hostname_mismatch'],
  ])('診斷可區分拒絕條件：%j', async (properties, code) => {
    const body = good(); respond({ ...body, tokenProperties: { ...body.tokenProperties, ...properties } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, reason: 'verification_failed' });
    expect(console.warn).toHaveBeenCalledExactlyOnceWith('[reCAPTCHA]', expect.objectContaining({ code }));
  });

  it('非預期外部欄位與錯誤全文不進日誌，避免憑證或個資外洩', async () => {
    const privateValue = 'private-input-or-credential';
    respond({ tokenProperties: { valid: false, invalidReason: privateValue, hostname: privateValue, action: privateValue },
      riskAnalysis: { score: .1, reasons: [privateValue] }, event: { token: privateValue }, extra: privateValue });
    await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, privateValue);
    expect(console.warn).toHaveBeenLastCalledWith('[reCAPTCHA]', expect.objectContaining({ invalidReason: 'UNRECOGNIZED', riskReasons: [] }));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error(privateValue); }));
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, privateValue)).toMatchObject({ ok: false, reason: 'verification_unavailable' });
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    for (const secret of [privateValue, 'test-server-key', 'public-site-key', 'test-project']) expect(logged).not.toContain(secret);
  });

  it('1.0 分仍可明確指出非分數拒絕；0.3 與 0.5 的門檻不改變動作檢查', async () => {
    for (const threshold of ['0.5', '0.3']) {
      vi.stubEnv('RECAPTCHA_MIN_SCORE', threshold);
      respond({ ...good(), tokenProperties: { ...good().tokenProperties, action: 'public_return' }, riskAnalysis: { score: 1 } });
      const result = await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'private-token');
      expect(result).toMatchObject({ ok: false, reason: 'verification_failed', diagnosticRecorded: true, reference: expect.stringMatching(/^RC-S04-/) });
      expect(recordVerificationEvent).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'server', code: 'action_mismatch', details: expect.objectContaining({ score: 1, minScore: Number(threshold) }) }));
    }
  });

  it('診斷資料庫故障不改變驗證結果，前台能辨識尚未成功保存', async () => {
    vi.mocked(recordVerificationEvent).mockResolvedValue(false);
    respond({ ...good(), riskAnalysis: { score: .3 } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toMatchObject({ ok: false, diagnosticRecorded: false, reference: expect.stringMatching(/^RC-S09-/) });
    respond({ ...good(), riskAnalysis: { score: 1 } });
    expect(await verifyRecaptcha(PUBLIC_CAPTCHA_ACTIONS.submit, 'token')).toEqual({ ok: true });
  });
});
