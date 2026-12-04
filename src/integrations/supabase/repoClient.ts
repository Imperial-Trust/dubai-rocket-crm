// The same client as ./client, typed with the schema in supabase/migrations (./repoSchema) rather than
// the generated types, which only list what the live database has. Use it only for tables or columns
// from migrations that are not applied yet; they fail at runtime until the migration is applied.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase as liveClient } from "./client";
import type { Database } from "./repoSchema";

export type { Database, Json } from "./repoSchema";
export const supabase = liveClient as unknown as SupabaseClient<Database>;
