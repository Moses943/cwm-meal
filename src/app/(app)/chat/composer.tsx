'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { sendMessage, type Att } from './actions';
const MAX = 10 * 1024 * 1024;
export default function Composer({ to, me }: { to: string | null; me: string }) {
  const r = useRouter(); const fileRef = useRef<HTMLInputElement>(null);
  const [body, setBody] = useState(''); const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  function pick(list: FileList | null) {
    const f = [...(list ?? [])]; setErr('');
    if (f.length > 5) return setErr('Choose up to 5 files at a time.');
    const big = f.find(x => x.size > MAX); if (big) return setErr(`"${big.name}" is bigger than 10 MB.`);
    setFiles(f);
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    if (!body.trim() && !files.length) return setErr('Write a message or choose a file.');
    setBusy(true); setErr('');
    try {
      const db = supabaseBrowser(); const atts: Att[] = [];
      for (const f of files) {
        const safe = f.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
        const path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safe}`;
        const { error } = await db.storage.from('chat').upload(path, f, { contentType: f.type || 'application/octet-stream' });
        if (error) throw new Error(`Could not upload "${f.name}": ${error.message}`);
        atts.push({ path, name: f.name, type: f.type, size: f.size });
      }
      const res = await sendMessage(to, body, atts);
      if (res.error) throw new Error(res.error);
      setBody(''); setFiles([]); if (fileRef.current) fileRef.current.value = ''; r.refresh();
    } catch (x: any) { setErr(x.message ?? 'Could not send. Try again.'); }
    setBusy(false);
  }
  return (<form onSubmit={send} className="space-y-2 rounded-xl border bg-white p-3">
    {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">⚠ {err}</p>}
    <textarea value={body} onChange={e => setBody(e.target.value)} rows={2} maxLength={4000} placeholder={to ? 'Write a private message…' : 'Write a message to everyone…'} className="w-full rounded-lg border p-2 text-sm" />
    {files.length > 0 && <ul className="text-xs text-slate-600">{files.map((f, i) => <li key={i}>📎 {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)</li>)}</ul>}
    <div className="flex items-center justify-between gap-2">
      <label className="cursor-pointer rounded-lg border px-3 py-1.5 text-sm hover:bg-brand-light">📎 Add picture / file
        <input ref={fileRef} type="file" multiple className="hidden" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt" onChange={e => pick(e.target.files)} /></label>
      <button disabled={busy} className="rounded-lg bg-brand px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Sending…' : 'Send'}</button>
    </div></form>);
}
