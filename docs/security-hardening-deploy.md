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
