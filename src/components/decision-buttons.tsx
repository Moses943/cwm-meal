'use client';
import { useRef } from 'react';
// Approve and Reject buttons that always send the right decision, on every phone browser.
export default function DecisionButtons() {
  const r = useRef<HTMLInputElement>(null);
  const go = (v: string) => (e: React.MouseEvent<HTMLButtonElement>) => { if (r.current) r.current.value = v; e.currentTarget.form?.requestSubmit(); };
  return (<><input ref={r} type="hidden" name="decision" defaultValue="" />
    <button type="button" onClick={go('approve')} className="btn">Approve</button>
    <button type="button" onClick={go('reject')} className="rounded-md border px-3 py-1.5 text-sm">Reject</button></>);
}
