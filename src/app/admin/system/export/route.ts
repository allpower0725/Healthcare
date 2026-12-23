import { getSession } from '@/lib/auth/dal';
import { exportFormData } from '@/lib/system/data-reset';

const CHUNK = 256 * 1024;
const NO_STORE = { 'Cache-Control': 'no-store' };

/** 下載全部表單資料。用 POST：每次下載都會留下紀錄，也不會被連結或預先載入觸發。 */
export async function POST() {
  const current = await getSession();
  if (!current || current.session.purpose !== 'full') {
    return Response.json({ reason: 'signed_out' }, { status: 401, headers: NO_STORE });
  }
  try {
    const result = await exportFormData(current.user.id);
    if (!result.ok) {
      return Response.json({ reason: result.reason }, { status: result.reason === 'forbidden' ? 403 : 409, headers: NO_STORE });
    }
    const { file, fileName, fileSha256 } = result;
    // 分段傳送：Vercel 未分段的回應上限為 4.5 MB
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= file.length) return controller.close();
        controller.enqueue(new Uint8Array(file.subarray(offset, offset + CHUNK)));
        offset += CHUNK;
      },
    });
    return new Response(stream, {
      headers: {
        ...NO_STORE,
        'Content-Type': 'application/sql; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'X-File-Name': fileName,
        'X-File-Sha256': fileSha256,
      },
    });
  } catch {
    // 只記錄固定訊息：資料庫錯誤可能帶有民眾資料
    console.error('[system] export_failed');
    return Response.json({ reason: 'failed' }, { status: 500, headers: NO_STORE });
  }
}
