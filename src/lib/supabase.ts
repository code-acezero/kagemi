import { createClient } from '@supabase/supabase-js';

// Singleton instance container
let supabaseInstance: any = null;

const SUPABASE_TIMEOUT_MS = 10000;

/**
 * Custom fetch wrapper with AbortController timeout so slow/stalled
 * Supabase requests on Vercel fail cleanly instead of hanging until 504.
 */
function fetchWithSupabaseTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.signal) {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

/**
 * Standard Supabase client factory.
 * Uses localStorage by default for session storage, which is highly reliable
 * for client-side auth and prevents disconnection on reload.
 */
export const getSupabaseBrowserClient = () => {
  if (!supabaseInstance) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.warn('⚠️ Missing Supabase env variables: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY');
    }

    supabaseInstance = createClient<any>(url, key, {
      global: {
        fetch: fetchWithSupabaseTimeout,
      },
    });
  }
  return supabaseInstance;
};

// Lazy proxy prevents build-time static evaluation crashes when env vars are not set during Vercel build
export const supabase: any = new Proxy({} as any, {
  get(_target, prop) {
    const client = getSupabaseBrowserClient();
    const val = client[prop];
    if (typeof val === 'function') {
      return val.bind(client);
    }
    return val;
  }
});
