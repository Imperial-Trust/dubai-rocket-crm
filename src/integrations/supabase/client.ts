import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { brokeredPreviewStorage } from './previewAuthStorage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

// Run edge functions in Mumbai (ap-south-1), next to the database, instead of wherever
// the request lands. Sent as the forceFunctionRegion query parameter rather than the
// x-region header, so it needs no CORS change in the functions.
const FUNCTION_REGION = "ap-south-1";
const regionFetch: typeof fetch = (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (raw.startsWith(`${SUPABASE_URL}/functions/v1/`)) {
    const url = new URL(raw);
    if (!url.searchParams.has("forceFunctionRegion")) url.searchParams.set("forceFunctionRegion", FUNCTION_REGION);
    return typeof input === "string" || input instanceof URL ? fetch(url, init) : fetch(new Request(url, input), init);
  }
  return fetch(input, init);
};

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: regionFetch },
  auth: {
    storage: brokeredPreviewStorage(),
    persistSession: true,
    autoRefreshToken: true,
  }
});