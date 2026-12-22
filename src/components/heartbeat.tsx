'use client';
import { useEffect } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
// Tells CWEMS this person has the system open, so the Director can see a green dot.
export default function Heartbeat() {
  useEffect(() => {
    const ping = () => { if (document.visibilityState === 'visible') void supabaseBrowser().rpc('touch_presence').then(() => undefined, () => undefined); };
    ping(); const t = setInterval(ping, 60000); document.addEventListener('visibilitychange', ping);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', ping); };
  }, []);
  return null;
}
