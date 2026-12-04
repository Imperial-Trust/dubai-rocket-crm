# Architecture rules

- Campaign live monitoring is a read-only inline Contacts view using existing campaign snapshots and interaction statuses; queue previews mirror candidate selection without modifying or triggering dialing.
- Manual campaign phone edits share one dialog and normalization helper, update only phone fields under existing access policies, and preserve queue/opt-out state; history displays stored interaction destinations rather than the contact's mutable number.
- Code using tables or columns from migrations not yet applied to the live database imports the client and types from `src/integrations/supabase/repoClient.ts`, because the generated `types.ts` lists only the live schema; switch back and delete `repoClient.ts`/`repoSchema.ts` once it includes them.
