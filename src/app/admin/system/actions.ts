'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth/dal';
import { checkExportFile, clearFormData, closeAllEntries } from '@/lib/system/data-reset';

// Server Action 等同公開 API：身分在這裡驗證，最高管理者權限由各服務依資料庫檢查

const SHA256 = /^[0-9a-f]{64}$/;

export async function closeEntries() {
  const user = await requireUser();
  const result = await closeAllEntries(user.id);
  refresh();
  return result;
}

export async function checkFile(fileSha256: string) {
  const user = await requireUser();
  if (typeof fileSha256 !== 'string' || !SHA256.test(fileSha256)) return { ok: false as const, reason: 'unknown_file' as const };
  return checkExportFile(user.id, fileSha256);
}

export async function clearAll(fileSha256: string, confirmation: string) {
  const user = await requireUser();
  if (typeof fileSha256 !== 'string' || !SHA256.test(fileSha256)) return { ok: false as const, reason: 'unknown_file' as const };
  const result = await clearFormData(user.id, fileSha256, confirmation);
  refresh();
  return result;
}
