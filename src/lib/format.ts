import { redirect } from 'next/navigation';
export const fmtDate = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export const zmw = (n: number | string) => 'K' + Number(n).toLocaleString('en-ZM', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const friendly = (m: string) => m.replace(/^[A-Z_]{4,}:\s*/, '');
export const back = (path: string, msg: string, ok = false): never => redirect(`${path}?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
