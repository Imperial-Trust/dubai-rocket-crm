# Deploying the security hardening

The `claude/security-hardening` branch makes every public edge function
authenticate its caller. The checks **fail closed**: if a secret below is
missing, the matching webhook or job is rejected with `401`. Complete this
checklist before the branch is merged and the functions are deployed.

## 1. Edge function secrets

Set these in the backend's edge function secrets.

| Secret | Used by | Where to get it |
|---|---|---|
| `TWILIO_AUTH_TOKEN` | `twilio-call-status`, `twilio-recording-webhook` | Already set for AI calling |
| `ELEVENLABS_WEBHOOK_SECRET` | `twilio-call-status` (post-call webhook) | ElevenLabs, Agents settings, post-call webhook secret |
| `META_APP_SECRET` | `receive-meta-lead`, `ai-whatsapp-bot` | Meta for Developers, App settings, Basic, App secret |
| `WHATSAPP_APP_SECRET` | `ai-whatsapp-bot` | Only if WhatsApp uses a different Meta app than lead ads |
| `META_VERIFY_TOKEN` | `receive-meta-lead` | Choose a new random value. The old one was hardcoded in a public repo |
| `WHATSAPP_VERIFY_TOKEN` | `ai-whatsapp-bot` | Choose a new random value. The old default was public |
| `RESEND_WEBHOOK_SECRET` | `resend-webhook`, `receive-email` | Resend, Webhooks, signing secret of the events webhook |
| `RESEND_INBOUND_WEBHOOK_SECRET` | `receive-email` | Resend, signing secret of the inbound webhook, if it differs from the one above |
| `PORTAL_PROPERTY_FINDER_SECRET` | `receive-portal-lead` | Only when Property Finder lead webhooks are switched on. A random value of at least 16 characters (Property Finder reportedly limits webhook secrets to 32). Use it as the webhook's signing secret, or append it to the URL as `&token=` |
| `PORTAL_BAYUT_SECRET` | `receive-portal-lead` | Only when a Bayut webhook or bridge exists. Random value, at least 16 characters |
| `PORTAL_DUBIZZLE_SECRET` | `receive-portal-lead` | Only when a dubizzle webhook or bridge exists. Random value, at least 16 characters |

Each portal stays switched off (every delivery gets `401`) until its secret is
set. Lead notification emails need no secret: they arrive through Resend inbound
and `receive-email`. The webhook contract is in
`supabase/functions/receive-portal-lead/index.ts` and
`supabase/functions/_shared/portals/generic.ts`.

The verify tokens are only asked for when a webhook subscription is created
or re-verified in Meta. Existing subscriptions keep delivering, but use the
new values the next time you edit them.

## 2. Scheduled jobs

`process-email-queue`, `process-meeting-reminders` and
`process-event-reminders` now require one of: an `x-cron-secret` header, the
service-role key, or a signed-in user. The schedules for these jobs are not in
this repository, so check how they are called today:

```sql
select jobid, jobname, schedule, command from cron.job;
```

If a job sends the anon key (or nothing), give it a secret. This follows the
pattern already used by `process-campaign-calls` (`verify_cron_secret`). Run
once per job, with the names below, keeping each job's current schedule:

| Function | Vault secret name |
|---|---|
| `process-email-queue` | `email_queue_cron` |
| `process-meeting-reminders` | `meeting_reminder_cron` |
| `process-event-reminders` | `event_reminder_cron` |

```sql
-- Example for the email queue. This has not been run against the live database:
-- review it, and copy the schedule from the existing job.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'email_queue_cron');

select cron.unschedule('<existing job name>');
select cron.schedule('process-email-queue', '<existing schedule>', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/process-email-queue',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'email_queue_cron')
    ),
    body := '{}'::jsonb
  );
$$);
```

## 3. Twilio callback URLs

Twilio signs the exact URL it calls. The checks assume the callbacks point at
`https://<project-ref>.supabase.co/functions/v1/twilio-call-status` and
`.../twilio-recording-webhook`. If a custom domain or proxy is used instead,
the signature will not match and the function needs that public URL.

## 4. After deploying, verify

- An unsigned request is refused:
  `curl -i -X POST https://<project-ref>.supabase.co/functions/v1/receive-email -d '{}'` returns `401`.
- A real inbound email, WhatsApp message, Meta lead and AI call still arrive.
- The email queue and reminders still run on schedule (check the function logs for `401`).

## 5. Job health alerts

Migration `20261204170000_job_runs_and_alerts.sql` adds `job_runs`, `system_alerts` and a
pg_cron job `check-job-health` (every 5 minutes). The five `process-*` functions record each run
in `job_runs`; failures show in **Settings → System health** and, once `TELEGRAM_BOT_TOKEN` is
set, critical ones go to admins with a Telegram chat id (at most once an hour per alert).

`net._http_response` does not say which URL a response belongs to. To let the health check
see failed or timed-out calls per job, change each job's cron command to go through
`public.cron_http_post`, which records the request id. Keep each job's current schedule and
secret name (`campaign_call_cron`, `ready_call_cron`, `email_queue_cron`,
`meeting_reminder_cron`, `event_reminder_cron`):

```sql
-- Not run against the live database: review it, and copy the schedule from the existing job.
select cron.schedule('process-email-queue', '<existing schedule>', $$
  select public.cron_http_post(
    'process-email-queue',
    'https://<project-ref>.supabase.co/functions/v1/process-email-queue',
    'email_queue_cron'
  );
$$);
```

Without this step the other checks still work: failed runs recorded by the functions, the
pg_cron command itself failing, and no successful run for more than 10 minutes.
