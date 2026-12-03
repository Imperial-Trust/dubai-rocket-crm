# Handover: moving Dubai Rocket CRM from Lovable to Claude Code

Written on 2026-12-03 at the end of the cloud session that started the move,
for the local Claude Code session that continues it. Read this, `CLAUDE.md`
and `docs/security-hardening-deploy.md` before doing anything.

## Goal

Two people will develop this CRM with Claude Code only, then switch Lovable
off: the person running this session (called "the owner" below, as the one
directing the project) and Ahmed. The GitHub repository belongs to Ahmed's
account, `therealestateprinceofdubai-maker`, and the person running this
session is a collaborator with write access. Repository settings (visibility,
collaborators, branch protection, the Claude GitHub App) are therefore
Ahmed's to change. It is not yet known whose account holds the Lovable
project and its backend: ask. Lovable is dismissed only after everything
needed has been exported from it and the app runs without it.

## Where things stand

- `main` is the code as Lovable left it. It is what production runs.
- `claude/security-hardening` (4 commits plus this note) is pushed but
  **not merged and not deployed**. No pull request has been opened yet.
- The repository is still **public**. Ahmed, as the repository owner, needs to make it private.

### What the branch contains

- Authentication on every public edge function (webhook signatures, cron
  secret, login). Helpers: `supabase/functions/_shared/guards.ts` and
  `_shared/webhook-signatures.ts`.
- DOMPurify sanitizing of email signature HTML (`src/lib/sanitizeHtml.ts`).
- CI in `.github/workflows/ci.yml`, a regenerated `package-lock.json`
  (`npm ci` failed before), and `CLAUDE.md`.

### How it was checked

- From a clean `npm ci`: lint, `tsc`, 22 tests and the build pass.
- The edge functions were only syntax-checked. The cloud environment could
  not reach `esm.sh` and `deno.land`, so `deno check` could not run on them.
  Run `deno check supabase/functions/*/index.ts` locally before merging.
- CI has never run. It starts on the first pull request.

## Do not merge the branch until

The new checks fail closed, so deploying without these stops inbound email,
WhatsApp, Meta leads, call results, the email queue and reminders (401).

1. The secrets in `docs/security-hardening-deploy.md` are set in the backend.
2. The three scheduled jobs send `x-cron-secret` (same document).
3. The owner agrees to the merge.

Lovable syncs with `main`, so assume a merge to `main` is deployed by Lovable.

## Open questions, to answer first

The owner does not know how to manage backend secrets and asked for Claude
to do the browser steps. Using Claude in Chrome, **read only**, find out in
the Lovable project `dubai-rocket-crm`:

1. Is the backend Lovable Cloud, or a Supabase project the owner controls?
   (project ref `oseniwbfkvwtswylqcar`). This decides the whole exit plan.
2. Which secret **names** exist (never read out or copy values into chat).
   Expected to exist: `TWILIO_AUTH_TOKEN`. Unknown: `ELEVENLABS_WEBHOOK_SECRET`,
   `RESEND_WEBHOOK_SECRET`, `WHATSAPP_VERIFY_TOKEN`. Certainly missing:
   `META_APP_SECRET`, `META_VERIFY_TOKEN`.
3. How the scheduled jobs are defined (`select jobid, jobname, schedule, command from cron.job;`).
4. Hosting: the live app is `crm.imperialtrust.ae`, served by Lovable.

Adding or changing a secret, a cron job, or anything in production needs
the owner's approval each time.

## Lovable exit checklist

1. Backend ownership: if it is Lovable Cloud, migrate database, auth users,
   storage and edge functions to a Supabase project the owner controls.
2. Export every edge function secret (Twilio, OpenAI, ElevenLabs, Resend,
   Meta, Telegram). They are not in the repo: all 606 commits were scanned
   and only the public anon key and the old Meta verify token were found.
3. Record the scheduled jobs and vault secrets.
4. Move hosting of `crm.imperialtrust.ae` to a new host (Vercel, Netlify or
   Cloudflare Pages) and confirm the app works there.
5. Replace `https://dubai-rocket-crm.lovable.app` in
   `supabase/functions/receive-meta-lead/index.ts` (Telegram lead links).
6. Done: Supabase migrations are the only migration system. The seven
   Drizzle migrations now live in `supabase/migrations`, dated from the
   Drizzle journal, and Drizzle is removed.
7. Remove `bun.lock`, `bun.lockb` and `.lovable/` once Lovable is off.
   They were kept so Lovable keeps building in the meantime.
8. Only then disconnect GitHub in Lovable and cancel the plan.

## Known issues not yet addressed

- Six screens run on `src/data/mockData.ts` with no tables behind them:
  Dashboard, Deals Pipeline, Properties, Brochures, Quick Messages, Users.
  Building them for real is the next product work. Ask the owner for priorities.
- The `email-attachments` storage bucket is public, because sent emails link
  to attachments by public URL. Closing it needs signed links first.
- TypeScript strict mode is off and ESLint reports about 230 warnings
  (mostly `any`). React Query is installed but unused. Several screens poll
  every 3 to 30 seconds. Improve these as each area is touched.
- The older ElevenLabs calling path (`twilio-ai-call`, `twilio-call-status`,
  `twilio-recording-webhook`) is still used by Fresh Leads, so it was secured, not removed.
- Three company phone numbers are hardcoded in the calling functions.

## Working with two people

Each person uses their own Claude sessions. One task, one branch, one pull
request, merged into `main` after CI passes. Start new work from the latest `main`.
