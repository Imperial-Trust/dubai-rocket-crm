# Campaigns for Adam's AI Calling (preview only)

## What agents will see
A new **Campaigns** page in the sidebar (the old email "Campaigns" item is renamed **Email Campaigns** to avoid confusion).

1. **Campaign list** — cards with name, purpose, status badge (Draft / Running / Paused / Completed) and a progress bar.
2. **New campaign** — short, conversational form:
   - "What is the purpose?" Find a Property / Get a Listing / Off-Plan Inquiry / Other (custom text).
   - Fields change by purpose. Find a Property: Campaign Name, Community/Project, Property Type, Bedrooms, Unit Type/Layout, Specific Requirements, Budget/Target Price, What are we looking for?, Additional Instructions for Adam. Only the name is required.
   - **Call Settings**: Calls at the same time (default 1), Wait between calls (default 60 seconds), Start wrapping up after (default 4 minutes).
3. **Campaign page** with three tabs:
   - **Contacts** — upload CSV or Excel, match columns (Name, Phone, Community, Project, Property Type, Bedrooms, Unit No., Plot No., Size, Developer, Notes, or "Keep as extra info"), skip any column. Shows each contact's status, attempts and last result.
   - **Results** — Total Contacts, Called, Answered, Conversations, Interested, Not Interested, Follow Up, Leads Created, Remaining, Total Call Minutes. Click a contact to see duration, summary, opportunity found, follow-up, recording.
   - **Details** — edit the campaign brief and call settings.
   - Buttons always visible: **Start / Pause / Resume / Stop**.
4. **Add to Leads** button on any contact (and done automatically when Adam reports a real opportunity) — copies name, phone, property info and call notes into Fresh Leads, links back to the campaign.

Uploaded owners stay as campaign contacts and never appear in Fresh Leads unless converted.

## How calling works
- A background job runs every minute. For each **Running** campaign it starts at most "Calls at the same time" calls, only if the last call started at least "Wait between calls" ago, and only between **9:00 AM and 6:00 PM UAE time**. Outside that window nothing is dialled; the campaign simply waits.
- Adam only dials contacts belonging to that campaign.
- Pause/Stop take effect immediately for new calls; a call already in progress finishes normally.
- When every contact is done, the campaign is marked Completed.

## What Adam receives before each call
Campaign purpose, objective, property requirements, instructions, the contact's own row (including extra spreadsheet columns) and any matching CRM history — passed as call context on top of his existing Master Agent Prompt, framed as his **starting objective**, not a script. His identity, multilingual rules and opportunity discovery are untouched.

## Time limits
- **~4 minutes**: Adam is told (in his call context) to evaluate and steer to a natural close unless the conversation is productive.
- **~9–9:30 minutes**: he is told to wrap up gracefully, confirm the next step and hand over to a Sales Manager.
- **Hard failsafe**: the call is technically capped at about 12 minutes so a stuck call can't run forever, leaving room to finish a valuable exchange.

## Protections (system-enforced)
- Opt-outs: if Adam records "do not contact", the contact is blocked from all future campaign calls (matched by phone number across campaigns) and any matching lead is flagged.
- Existing leads marked do-not-call/do-not-contact are skipped.
- Attempt tracking: max 3 attempts per contact, at least 24 hours apart, no more than one attempt per day. These are **editable defaults, not legal rules** — I will flag them for you to confirm against the current UAE TDRA guidance rather than present them as law.
- Full history per contact: every attempt, outcome, duration and timestamp.

## Off-Plan Inquiry (future-ready)
The same campaign structure stores the project, ad source and submitted answers per contact, so Meta/Instagram inquiries can feed an Off-Plan campaign later without a rebuild. No Meta wiring today.

---

## Technical details
- **Tables** (with GRANTs + RLS; admins/managers manage all, creators manage their own): `call_campaigns` (purpose, purpose_custom, brief JSONB, status, concurrency, wait_seconds, wrapup_seconds, timestamps), `campaign_contacts` (campaign_id, full_name, phone, phone_normalized, property JSONB, extra JSONB, status, attempts, last_attempt_at, last_outcome, lead_id, do_not_contact), `campaign_call_attempts` (contact_id, interaction_id, outcome, duration, summary, opportunity, follow_up, recording_url), `contact_opt_outs` (phone_normalized unique).
- **Reuse**: extend `twilio-ai-call` to accept an optional `campaignContactId` (leadId becomes optional in that mode) and pass campaign context + timing instructions to the existing ElevenLabs agent as dynamic variables / prompt override, plus `max_duration` failsafe. `twilio-call-status` and `save-ai-call-result` get an optional link back to the attempt row. Existing lead calling stays as is.
- **New function** `process-campaign-calls` (cron every minute, vault-secret protected like `process-ready-to-call`). Atomic claim of a contact to avoid double-dialling. UAE window via `Asia/Dubai` time check server-side.
- **Import**: new function `import-campaign-contacts` (verified session, reuses the existing CSV/Excel parsing and mapper UI patterns from the lead import).
- No changes to the Master Agent Prompt file, the Ready-to-call automation, or email campaigns logic.

## Risk to flag now
Live phone calls currently run through the **ElevenLabs agent** (single global agent), while the Master Agent Prompt is wired to the separate OpenAI Realtime path that isn't yet connected to Twilio. Campaign context will be injected into the ElevenLabs call. For Adam's full Master Agent Prompt to apply on real calls, the ElevenLabs agent must allow prompt overrides (a setting in ElevenLabs Security), or we route calls through the OpenAI path later. I'll verify which applies and report.

Nothing will be published.
