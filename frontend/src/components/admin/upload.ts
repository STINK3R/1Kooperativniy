import type { AdminApi } from './types';

export async function uploadFile(api: AdminApi, file: File, prefix: string): Promise<string> {
  const body = new FormData(); body.append('file', file); body.append('prefix', prefix);
  const result = await api('/api/admin/upload', { method: 'POST', body });
  if (typeof result.url !== 'string' || !result.url.startsWith('/uploads/')) throw new Error('Файл не загрузился');
  return result.url;
}
