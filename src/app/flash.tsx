export default function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  // Fixed at the top of the screen so it is seen on phones even when the page is scrolled down.
  return <div role="status" className={`fixed inset-x-2 top-2 z-50 mx-auto max-w-xl rounded-lg border-2 p-3 text-sm font-medium shadow-lg ${err ? 'border-red-400 bg-red-50 text-red-800' : 'border-green-500 bg-green-50 text-green-900'}`}>{err ? '⚠ ' : '✓ '}{err ?? ok}</div>;
}
