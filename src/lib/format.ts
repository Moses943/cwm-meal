import { redirect } from 'next/navigation';
export const fmtDate = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export const zmw = (n: number | string | null | undefined) => 'K' + Number(n ?? 0).toLocaleString('en-ZM', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const friendly = (m: string) => {
  if (/row-level security/i.test(m)) return 'You do not have permission to do that.';
  if (/duplicate key|unique constraint/i.test(m)) return 'That record already exists.';
  if (/violates check constraint/i.test(m)) return 'One of the values is not allowed. Please check the form.';
  if (/invalid input syntax/i.test(m)) return 'Please fill in every required field correctly.';
  return m.replace(/^[A-Z_]{4,}:\s*/, '');
};
export const back = (path: string, msg: string, ok = false): never => redirect(`${path}?${ok ? 'ok' : 'err'}=${encodeURIComponent(msg)}`);
