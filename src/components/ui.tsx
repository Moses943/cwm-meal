import type { ReactNode } from 'react';
export const Page = ({ title, children }: { title: string; children: ReactNode }) => <div className="space-y-4"><h1 className="text-xl font-bold">{title}</h1>{children}</div>;
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`rounded-xl border bg-white p-3 ${className}`}>{children}</div>;
export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{head.map(h => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>);
export const Td = ({ children, className = '' }: { children?: ReactNode; className?: string }) => <td className={`border-t px-3 py-2 ${className}`}>{children}</td>;
export const Empty = ({ n, text }: { n: number; text: string }) => (n ? null : <p className="rounded-xl border bg-white p-4 text-center text-sm text-slate-400">{text}</p>);
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="text-xs">{label}{children}</label>;
export const Pick = ({ name, items }: { name: string; items: { id: string; text: string }[] }) => <select name={name} className="input min-w-[12rem]" required defaultValue="">{items.length ? <><option value="" disabled>Choose…</option>{items.map(i => <option key={i.id} value={i.id}>{i.text}</option>)}</> : <option value="" disabled>No one available yet</option>}</select>;
export const FormBar = ({ action, path, children, button }: { action: (fd: FormData) => Promise<void>; path: string; children: ReactNode; button: string }) => (
  <form action={action} className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3"><input type="hidden" name="_path" value={path} />{children}<button className="btn">{button}</button></form>);
