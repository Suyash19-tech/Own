import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Without keys the app still opens, with example people only. */
export const supabase = url && key ? createClient(url, key) : null;

/** Which ways of signing in are switched on for this project. */
export async function googleOn(): Promise<boolean> {
  try {
    const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key! } });
    return !!(await r.json()).external?.google;
  } catch {
    return false;
  }
}
