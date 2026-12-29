'use client';
import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
// Green bar at the top: who is online right now.
export default function OnlineBar({ me }: { me: string }) {
  const [names, setNames] = useState<string[] | null>(null);
  useEffect(() => {
    const load = () => { if (document.visibilityState !== 'visible') return; void supabaseBrowser().rpc('online_people').then(({ data, error }) => { if (!error) setNames(((data ?? []) as { full_name: string }[]).map(x => x.full_name)); }, () => undefined); };
    load(); const t = setInterval(load, 30000); document.addEventListener('visibilitychange', load);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, []);
  const list = names ?? [me];
  const others = list.filter(n => n !== me);
  return (<div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 bg-green-700 px-3 py-1.5 text-xs text-white print:hidden">
    <span className="inline-flex items-center gap-1 rounded-full bg-green-900/60 px-2 py-0.5 font-semibold"><span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-green-300" />Online ({others.length + 1})</span>
    <span className="font-medium">You{others.length ? ', ' + others.join(', ') : ''}</span></div>);
}
