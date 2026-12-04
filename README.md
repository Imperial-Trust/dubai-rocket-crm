# Imperial Trust CRM

The sales CRM of Imperial Trust, a Dubai real estate brokerage. Agents use it to
work fresh leads, call and message property owners, run AI calling and email
campaigns, and keep every interaction on one timeline.

Live at `crm.imperialtrust.ae`. The repository and some internal names still say
`dubai-rocket-crm` and "Dubai Sales Hub", from when the app was built in Lovable.

> **Status (December 2026):** the project is moving off Lovable to a Supabase
> project and hosting that the team controls. See [docs/HANDOVER.md](docs/HANDOVER.md)
> for where that stands and [docs/security-hardening-deploy.md](docs/security-hardening-deploy.md)
> for the backend checklist.

## What it does

| Area | Screens | Backed by |
|---|---|---|
| Leads | Fresh Leads inbox, lead profile with timeline | `leads`, `activities` |
| AI calling | Campaigns, live monitoring, per-contact history | `call_campaigns`, `campaign_contacts`, `campaign_call_attempts`, `ai_call_results` |
| Email | Mailbox, email campaigns, AI-drafted sequences | `emails`, `email_queue`, `email_campaigns`, `ai_email_sequences` |
| WhatsApp | Bulk sending, AI WhatsApp replies | `ai_channel_interactions` |
| Calendar | Meetings and reminders | `meetings`, `calendar_events` and their reminder tables |
| Admin | Users, roles, departments, integrations, settings | `profiles`, `user_roles`, `departments` |

Lead sources: Meta Lead Ads (webhook and import), CSV contact imports, inbound
email and inbound calls.

**Not built yet:** Dashboard, Deals Pipeline, Properties, Brochures, Quick
Messages and Users still show placeholder data from `src/data/mockData.ts`, with
no tables behind them. The lead profile uses it for some panels too.

## Tech stack

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, shadcn/ui
- **Backend:** Supabase: Postgres with row-level security, Auth, Storage, and
  edge functions (Deno) in `supabase/functions`
- **Providers:** Twilio (voice), OpenAI (realtime voice and text),
  ElevenLabs (voices), Resend (email in and out), Meta (Lead Ads, WhatsApp
  Cloud API), Telegram (team notifications), Dubai Land Department (DLD) API
- **Tooling:** npm, ESLint, Vitest, GitHub Actions

## Repository layout

```
src/
  pages/            one file per screen (routes are in src/App.tsx)
  components/       shared UI, shadcn/ui components in components/ui
  integrations/     generated Supabase client and database types
  lib/              helpers (sanitizeHtml, email HTML normalization)
  data/mockData.ts  placeholder data for the screens not built yet
supabase/
  migrations/       the database schema, the only migration system
  functions/        35 edge functions
  functions/_shared shared code: auth, webhook signatures, AI prompts, providers
  config.toml       per-function settings (verify_jwt = false for 33 of 35)
docs/               handover notes and deploy checklists
```

## Running it locally

You need Node.js 22, npm, and for a local backend the
[Supabase CLI](https://supabase.com/docs/guides/local-development) and Docker.

```sh
npm ci
npm run dev
```

The frontend reads three variables from `.env`:

| Variable | What it is |
|---|---|
| `VITE_SUPABASE_URL` | The Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The project's public anon key |
| `VITE_SUPABASE_PROJECT_ID` | The project ref |

All three are public values. Never put a service-role key or any provider
secret in `.env`.

### Local backend

```sh
supabase start      # starts Postgres, Auth and Storage in Docker
supabase db reset   # rebuilds the database from supabase/migrations
```

`supabase start` prints the local URL and anon key to use in `.env` while
developing against it.

## Checks

| Command | What it checks |
|---|---|
| `npm run lint` | ESLint |
| `npx tsc -p tsconfig.app.json --noEmit` | TypeScript, frontend |
| `npm test` | Vitest |
| `npm run build` | Production build |
| `deno check --no-config supabase/functions/*/index.ts` | TypeScript, edge functions |

CI runs all of them on every pull request and on every push to `main`
([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Backend

### Database

The schema lives only in `supabase/migrations`. To change it:

```sh
supabase migration new <what_it_does>
# write the SQL, then check it builds from scratch:
supabase db reset
```

Every new table needs row-level security and its policies in the same
migration.

### Edge functions

Webhooks and scheduled jobs can't send a Supabase user token, so functions run
with `verify_jwt = false` and each one checks its caller itself. The two left
out of `config.toml` (`twilio-stop-call`, `openai-realtime-session`) keep
Supabase's default token check as well, which is fine because only the
signed-in app calls them. Each function checks its caller with one of:

- **Called by the app:** `requireUser` in `_shared/auth.ts` (signed-in user).
- **Webhooks:** the provider's signature, checked in
  `_shared/webhook-signatures.ts` (Twilio, ElevenLabs, Meta, WhatsApp, Resend);
  property portals use a per-portal shared secret, checked in `_shared/portal-auth.ts`.
- **Scheduled jobs:** an `x-cron-secret` header, checked in `_shared/guards.ts`.

The checks fail closed: if a secret is missing, the request gets `401`. Never
add a function without one of these checks.

| Group | Functions |
|---|---|
| AI calling | `ai-call-control`, `ai-call-listen`, `ai-call-recording`, `ai-calling-voices`, `ai-voice-call`, `openai-call-status`, `openai-realtime-session`, `openai-sip-webhook`, `process-campaign-calls`, `process-ready-to-call`, `save-ai-call-result`, `elevenlabs-tts-preview` |
| Twilio | `twilio-ai-call`, `twilio-call-status`, `twilio-inbound-voice`, `twilio-recording-webhook`, `twilio-stop-call` |
| Email | `send-email`, `receive-email`, `resend-webhook`, `process-email-queue`, `ai-email-draft`, `ai-email-sequence` |
| WhatsApp and AI | `send-whatsapp`, `ai-whatsapp-bot`, `ai-orchestrator` |
| Leads | `receive-meta-lead`, `receive-portal-lead`, `import-meta-leads`, `import-contacts` |
| Meetings | `schedule-meeting`, `cancel-meeting`, `process-meeting-reminders`, `process-event-reminders` |
| Users | `create-user`, `forgot-password` |

### Secrets

Provider keys are edge function secrets in Supabase, never in this repository.
The full list, and where each value comes from, is in
[docs/security-hardening-deploy.md](docs/security-hardening-deploy.md).

### Scheduled jobs

`process-campaign-calls`, `process-ready-to-call`, `process-email-queue`,
`process-meeting-reminders` and `process-event-reminders` are meant to run on a
schedule with `pg_cron`. Each job sends an `x-cron-secret` header whose value is
kept in Supabase Vault. The schedules are not in the migrations, so they are set
up per project; the SQL is in the deploy checklist.

## Deploying the backend

From a branch that has been merged to `main`, with the CLI linked to the
project (`supabase link --project-ref <ref>`):

```sh
supabase db push --remote --dry-run   # lists the migrations it would apply
supabase db push --remote             # applies them
supabase functions deploy --remote --use-api
```

The CLI asks for confirmation before it changes the hosted project.

## How we work

- Two people develop this CRM, each with their own Claude Code sessions.
- One task, one branch, one pull request. Never push to `main` directly.
- Merge to `main` only after CI passes.
- Start new work from the latest `main`.

Project rules for Claude Code are in [CLAUDE.md](CLAUDE.md), and architecture
rules for campaigns and calling in [AGENTS.md](AGENTS.md).
