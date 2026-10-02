# CSV Lead Import + "Ready to call" Automation

Nothing is published. Changes stay in the preview and backend only.

## Things I found that change the brief

1. **An import already exists.** Fresh Leads already has an "Import" button using a spreadsheet mapper. I will upgrade it rather than build a second one, so there aren't two import buttons.
2. **`ai-voice-call` does not dial a phone.** It is an in-browser test chat (text + generated audio). The function that actually rings a number through Twilio + Adam is `twilio-ai-call`. The plan uses `twilio-ai-call`. Say so if you really want `ai-voice-call`.
3. **Every 5 minutes = 288 checks a day**, even when no lead is ready, which keeps the database awake and adds Cloud cost. Simpler option: start the call the moment a lead is set to "Ready to call". I'll build the 5-minute check as you asked unless you pick the instant option.
4. **Imported leads are unassigned**, so they won't be called until someone assigns them. That matches your rule (assigned_to must be set).

## Part 1 - CSV import (upgrade existing dialog)

- Rename button to "Import Leads"; accept `.csv` (keep .xlsx/.xls working).
- Mapper: Full Name, Phone, Email, Budget (single column -> budget_max), Budget Min/Max, Preferred Area, Source, plus the other lead fields; "Notes (custom)" lets any extra column be appended to notes as `Column: value`. Skip allowed for every column.
- Import: status = New, assigned_to = empty, created_at = now, created_by = importer (so non-admins still see their imports).
- Validation per row: missing name, missing phone, phone not a number, duplicate phone. Source values not in the CRM list become "Other".
- Summary screen: "X leads imported successfully", duplicates count, and a table of failed rows (row number + reason).
- List refreshes immediately after import.

## Part 2 - "Ready to call" automation

- Add lead statuses **Ready to call** and **Called** (status selector, filters, badges).
- New backend job `process-ready-to-call`, run every 5 minutes:
  - Finds leads with status Ready to call, assigned, and not opted out (do_not_call / do_not_contact).
  - Marks each lead as in progress (so it isn't dialled twice), calls `twilio-ai-call` with phone, name and the assigned Sales Manager's name/email/phone.
  - Logs an activity: type `ai_call`, "Automated AI call started".
- Completion: on each run it also checks earlier attempts. When the call finished (from existing call status/recording updates) or 2 minutes passed, it sets the lead to **Called** and adds an `ai_call` activity with outcome, duration, recording link and summary if available ("timed out" otherwise).
- The job is protected by a secret header so only the scheduler can run it.

## Testing

- Import: upload a 5-row sample CSV (3 good, 1 missing phone, 1 duplicate) in the preview and screenshot the mapper and summary.
- Automation: confirm the schedule exists and runs. For a real call test I need you to name one test lead with your own phone number - I won't dial real clients.

## Technical details

- Files: `src/components/email/ExcelImportDialog.tsx`, `src/pages/FreshLeads.tsx`, `src/types/crm.ts`, status selector/badge components, `supabase/functions/import-contacts/index.ts`, new `supabase/functions/process-ready-to-call/index.ts`, `supabase/config.toml`.
- No new tables. `activities.metadata` stores interaction id, call sid, outcome, recording URL. Lead "in progress" tracked via `ai_state = 'AIEngaging'` plus the activity.
- Schedule via pg_cron + pg_net, `*/5 * * * *`, with a CRON secret header.
