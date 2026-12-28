import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
export default async function L({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  if (!['accounts.central_view', 'finance.record', 'finance.approve'].some(p => s.permissions.includes(p))) redirect('/dashboard');
  return children;
}
