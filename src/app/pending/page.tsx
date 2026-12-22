import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';

export default async function Pending({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: claimed } = await supabase.rpc('claim_invite');
  if (claimed) redirect('/dashboard');
  return (
    <main className="flex min-h-screen items-center justify-center p-4"><div className="w-full max-w-sm space-y-3 rounded-2xl border bg-white p-6 text-center shadow-sm">
      <img src="/logo.jpg" alt="Cornerstone Widows" className="mx-auto mb-2 h-24 w-24 object-contain" /><div className="text-xs font-semibold tracking-widest text-brand">CORNERSTONE WIDOWS MINISTRY</div>
      <h1 className="text-lg font-semibold">{r === 'inactive' ? 'Your access is switched off' : 'This email is not registered'}</h1>
      <p className="text-sm text-slate-600">{r === 'inactive' ? 'Please contact the Project Director.' : `${user.email} has not been registered by the Director, so it cannot use CWEMS. Ask the Director to register your CWM email (for example yournamecwm26@gmail.com), then sign in again.`}</p>
      <form action="/auth/signout" method="post"><button className="btn">Sign out</button></form></div></main>);
}
