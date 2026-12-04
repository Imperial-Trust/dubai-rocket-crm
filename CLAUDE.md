# Dubai Rocket CRM

React + Vite + TypeScript + Tailwind + shadcn/ui frontend, Supabase backend
(Postgres with row-level security, edge functions in `supabase/functions`).
Architecture rules live in `AGENTS.md`, read them before changing campaigns or calling.

## Commands

- `npm ci` installs from the lockfile (npm is the package manager)
- `npm run dev` starts the app, `npm run build` builds it
- `npm test` runs Vitest, `npm run lint` runs ESLint
- `npx tsc -p tsconfig.app.json --noEmit` type-checks the app
- `supabase start` runs a local backend (needs Docker); `supabase db reset` rebuilds it from the migrations
- `deno check --no-config supabase/functions/*/index.ts` type-checks the edge functions (as CI does)

CI (`.github/workflows/ci.yml`) runs all of these on every pull request.

## Rules

- Work on a branch and merge through a pull request. Never push to `main` directly.
- Edge functions run with `verify_jwt = false` (all but `twilio-stop-call` and `openai-realtime-session`), so each one must authenticate
  its caller itself: `requireUser` (`_shared/auth.ts`) for app calls, or a guard from
  `_shared/guards.ts` for webhooks and scheduled jobs. Never add an unauthenticated function.
- Schema changes go in a new file in `supabase/migrations` (`supabase migration new <name>`), the only migration system.
- Every new table needs row-level security policies in the same migration.
- Never commit secrets. Backend secrets live in the edge function secrets, not in the repo.
- Sanitize any user-authored HTML with `sanitizeHtml` (`src/lib/sanitizeHtml.ts`) before rendering it.
- Never show placeholder or invented data to users: screens read real Supabase data or show an empty state.
