'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
export default function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const r = useRouter();
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('details[open]')) r.refresh(); }, seconds * 1000); return () => clearInterval(t); }, [r, seconds]);
  return null;
}
