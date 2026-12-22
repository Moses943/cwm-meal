export const ONLINE_MS = 3 * 60 * 1000;
export const isOnline = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < ONLINE_MS;
const ago = (iso: string) => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
export default function Presence({ seen }: { seen?: string | null }) {
  const on = isOnline(seen);
  return <span className="inline-flex items-center gap-1 text-xs" title={on ? 'Online now' : seen ? `Last seen ${ago(seen)}` : 'Has not opened CWEMS yet'}>
    <span className={`inline-block h-2.5 w-2.5 rounded-full ${on ? 'bg-green-500 ring-2 ring-green-200' : 'bg-slate-300'}`} />
    <span className={on ? 'font-medium text-green-700' : 'text-slate-500'}>{on ? 'Online' : seen ? `Seen ${ago(seen)}` : 'Not yet'}</span></span>;
}
