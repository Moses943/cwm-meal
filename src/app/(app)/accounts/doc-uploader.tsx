'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { addFundingDoc } from './actions';
export default function DocUploader({ receipt, me }: { receipt: string; me: string }) {
  const r = useRouter(); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return; setErr('');
    if (f.size > 10 * 1024 * 1024) return setErr('Bigger than 10 MB.');
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) return setErr('Use JPG, PNG, WEBP or PDF.');
    setBusy(true);
    const path = `${me}/${receipt}-${Date.now()}-${f.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-60)}`;
    const { error } = await supabaseBrowser().storage.from('accounts-docs').upload(path, f, { contentType: f.type });
    if (error) { setBusy(false); return setErr(error.message); }
    const res = await addFundingDoc(receipt, path, f.name, f.type, f.size); setBusy(false); e.target.value = '';
    if (res.error) return setErr(res.error); r.refresh();
  }
  return <span className="print:hidden"><label className={`cursor-pointer text-xs underline ${busy ? 'opacity-50' : ''}`}>{busy ? 'Uploading…' : '+ Add document'}<input type="file" className="hidden" disabled={busy} accept="image/*,.pdf" onChange={pick} /></label>{err && <span className="ml-2 text-xs text-red-700">⚠ {err}</span>}</span>;
}
