'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { DOC_KINDS } from '@/lib/regfields';
import { addDocument } from './docs-actions';
export default function DocsUploader({ ben, me, fixed }: { ben: string; me: string; fixed?: string }) {
  const r = useRouter(); const [kind, setKind] = useState(fixed ?? 'photo'); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return; setErr(''); setMsg('');
    if (f.size > 10 * 1024 * 1024) return setErr('The file is bigger than 10 MB.');
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) return setErr('Use a JPG, PNG, WEBP picture or a PDF.');
    setBusy(true);
    const path = `${me}/${ben}-${Date.now()}-${f.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-60)}`;
    const { error } = await supabaseBrowser().storage.from('beneficiary-docs').upload(path, f, { contentType: f.type });
    if (error) { setBusy(false); return setErr('Could not upload: ' + error.message); }
    const res = await addDocument(ben, kind, path, f.name, f.type, f.size);
    setBusy(false); e.target.value = '';
    if (res.error) return setErr(res.error);
    setMsg(`Saved: ${f.name}`); r.refresh();
  }
  return (<div className="space-y-2 print:hidden"><div className="flex flex-wrap items-center gap-2">
    {!fixed && <select value={kind} onChange={e => setKind(e.target.value)} className="input w-56">{DOC_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
    <label className={`btn cursor-pointer ${busy ? 'opacity-50' : ''}`}>{busy ? 'Uploading…' : fixed ? 'Upload signed form' : 'Choose file'}<input type="file" className="hidden" disabled={busy} accept="image/*,.pdf" onChange={pick} /></label></div>
    {msg && <p className="text-sm text-green-700">✓ {msg}</p>}{err && <p className="text-sm text-red-700">⚠ {err}</p>}</div>);
}
