import { requestChange } from '@/app/(app)/changes/actions';
export type CField = { name: string; label: string; value: string | number | boolean | null | undefined; type?: 'text' | 'number' | 'date' | 'bool' | 'textarea' };
// Edit / Delete as a REQUEST. The record is not touched until the Director approves.
export default function ChangeButtons({ table, id, label, path, fields, canDelete = true, pending }: { table: string; id: string; label: string; path: string; fields: CField[]; canDelete?: boolean; pending?: boolean }) {
  if (pending) return <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Change waiting for the Director</span>;
  const common = <><input type="hidden" name="_path" value={path} /><input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={id} /><input type="hidden" name="label" value={label} /></>;
  return (<details className="text-sm"><summary className="cursor-pointer text-xs underline">Edit / Delete</summary>
    <div className="mt-2 space-y-3 rounded-lg border bg-slate-50 p-3">
      <form action={requestChange} className="grid gap-2 sm:grid-cols-2">{common}<input type="hidden" name="action" value="edit" />
        {fields.map(f => <label key={f.name} className={`text-xs ${f.type === 'textarea' ? 'sm:col-span-2' : ''}`}>{f.label}
          <input type="hidden" name={'o_' + f.name} value={String(f.value ?? '')} />
          {f.type === 'bool' ? <select name={'f_' + f.name} defaultValue={String(!!f.value)} className="input"><option value="true">Yes</option><option value="false">No</option></select>
            : f.type === 'textarea' ? <textarea name={'f_' + f.name} defaultValue={String(f.value ?? '')} rows={2} className="input" />
            : <input name={'f_' + f.name} type={f.type ?? 'text'} step={f.type === 'number' ? 'any' : undefined} defaultValue={String(f.value ?? '')} className="input" />}</label>)}
        <label className="text-xs sm:col-span-2">Why is this change needed? *<input name="reason" required className="input" /></label>
        <button className="btn sm:col-span-2 sm:w-fit">Send change for approval</button></form>
      {canDelete && <form action={requestChange} className="flex flex-wrap items-end gap-2 border-t pt-2">{common}<input type="hidden" name="action" value="delete" />
        <label className="min-w-48 flex-1 text-xs">Why should it be deleted? *<input name="reason" required className="input" /></label>
        <button className="rounded-md border border-red-400 px-3 py-1.5 text-sm text-red-700">Request delete</button></form>}
      <p className="text-[11px] text-slate-500">Nothing changes until the Director approves. Until then the old information stays.</p></div></details>);
}
