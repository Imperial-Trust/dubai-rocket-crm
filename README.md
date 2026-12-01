# Dubai Sales Hub

Build a sophisticated but simple CRM web app inspired by Bitrix24, designed for Dubai real estate brokers. The CRM must be fast, modern, minimal, and optimized for daily sales operations. Keep UI straightforward and not overly complicated, but include powerful features.




PRODUCT NAME:
Imperial Trust CRM (brand-neutral; allow rename in settings)




TECH STACK:
- Frontend: React + TypeScript (Next.js preferred)
- Backend: Supabase (auth + database + storage)
- Use Supabase Row Level Security (RLS) + roles
- Responsive: Desktop-first, mobile usable
- Clean modern UI with dashboard layout, minimal clicks, premium feel
- Use clean table views, kanban pipeline, and a Bitrix-style timeline feed




PRIMARY GOAL:
Manage fresh leads, contacts, deals, WhatsApp, email, click-to-call, brochures, landing page chat, automations, integrations, and an AI agent that engages leads within a 3-minute SLA.




============================================================
DATABASE MODELS (Supabase tables)
============================================================
1) users
- id (uuid)
- full_name
- email
- role (admin/manager/agent)
- is_active (bool)
- phone_optional
- ai_enabled_user (bool default true)
- created_at




2) leads
- id
- created_at
- updated_at
- full_name
- phone
- email
- nationality
- language
- budget_min
- budget_max
- purpose (investment/end-user)
- preferred_area
- preferred_unit_type
- lead_notes
- tags (array)
- source (Meta/Google/TikTok/Referral/Website/WhatsApp/Other)
- source_campaign
- status (New/Contacted/Qualified/Meeting/Negotiation/Won/Lost)
- assigned_to (user_id)
- last_activity_at
- answered_at
- answered_by
- last_inbound_at
- utm_source
- utm_medium
- utm_campaign
- utm_term
- utm_content
- gclid
- landing_page_url
- referrer_url
- whatsapp_opt_in (bool)
- whatsapp_opt_in_source (checkbox/form/whatsapp)
- do_not_contact (bool default false)
- do_not_call (bool default false)
- ai_enabled_override (nullable bool)  // per-lead AI override
- ai_state (Idle/TimerRunning/AIEngaging/HumanTookOver/Disabled)
- ai_last_message_at
- won_lost_reason




3) contacts
- id
- created_at
- full_name
- phone
- email
- nationality
- language
- tags




4) companies (optional)
- id
- name
- industry
- contact_person_id




5) deals
- id
- created_at
- updated_at
- lead_id
- contact_id
- deal_name
- stage (New/Contacted/Qualified/Meeting/Negotiation/Won/Lost)
- value
- probability
- expected_close_date
- assigned_to




6) activities
- id
- created_at
- lead_id (nullable)
- deal_id (nullable)
- type (call/whatsapp/email/meeting/note/task/system/file_sent)
- title
- body
- due_date (nullable)
- completed (bool default false)
- created_by (user_id nullable)
- created_by_type (AI/Human/System)
- provider_message_id (nullable)
- metadata (json)




7) templates
- id
- created_at
- type (email/whatsapp)
- title
- content
- is_active (bool)




8) brochures
- id
- created_at
- title
- description
- file_url (Supabase storage)
- file_type (pdf/image/link)
- category (offplan/ready/investment/golden_visa/developer/project/other)
- tags (array)
- is_often_used (bool default false)
- is_active (bool default true)




9) quick_messages
- id
- created_at
- channel (whatsapp/email)
- title
- message
- is_often_used (bool default false)
- tags (array)
- is_active (bool default true)




10) properties (inventory module)
- id
- created_at
- project_name
- developer
- location
- unit_type
- starting_price
- handover_date
- payment_plan
- status (active/inactive/sold)
- notes




11) settings
- key
- value_json




12) opt_outs
- id
- lead_id
- channel (whatsapp/email/call)
- opted_out_at
- reason




13) integrations_logs
- id
- created_at
- provider (meta/google/whatsapp/twilio/email/webhook/chat)
- event_type
- status (success/fail)
- message
- payload_preview (json)




============================================================
ROLES & PERMISSIONS (Supabase RLS)
============================================================
- Admin: full access to all records and settings
- Manager: view all leads/deals, assign leads, monitor KPIs, manage templates/brochures
- Agent: view only assigned leads/deals by default, use WhatsApp/Email/Calls, manage tasks
- Respect data privacy with RLS policies




============================================================
CRM MODULES / PAGES
============================================================
1) Authentication
- login/logout
- role-based navigation




2) Dashboard
- KPI cards:
  - New leads today
  - Average response time (mins)
  - Leads not answered within 3 mins
  - Pipeline total value
  - Won deals this month
  - Agent performance
- Alerts:
  - SLA breaches
  - Overdue tasks
  - AI engaged leads
- Charts: leads by source + conversion by stage




3) Fresh Leads Inbox (highest priority view)
- queue sorted by newest
- show lead age timer in minutes
- quick actions: Call, WhatsApp, Email, Send Brochure, Assign, Mark Answered
- filters: source, assigned_to, stage, language, budget
- SLA color coding:
  - <3 mins green
  - 3-10 mins yellow
  - >10 mins red




4) Lead Profile (core view)
- full lead details editable
- actions bar:
  - Call
  - WhatsApp Chat
  - Send WhatsApp Message (in-app)
  - Send Brochure on WhatsApp
  - Email
  - Add task
  - Add note
  - Upload attachment
  - Create deal
- timeline feed (Bitrix-style):
  - created lead
  - AI events
  - calls/whatsapp/email/tasks/files
  - stage updates
- saved quick replies panel
- brochures panel




5) Deals Pipeline (Kanban)
- drag and drop stages: New → Contacted → Qualified → Meeting → Negotiation → Won/Lost
- deal value/probability
- won/lost reason required




6) Activities & Tasks
- my tasks
- follow-ups
- overdue tasks
- reminders
- optional calendar view




7) Contacts & Companies
- convert lead to contact
- prevent duplicates




8) Properties / Inventory
- simple list/filter
- attach properties to deals




9) Templates & Saved Messages
- WhatsApp templates
- Email templates
- Quick messages (saved messages, one click send)
- Often-used section




10) Brochures Library
- upload PDF and media brochures
- categorize + tag
- mark “Often Used”
- show quick selection widget inside lead profile




11) Integrations Page
- Meta Lead Ads
- Google Attribution + optional Sheets export
- WhatsApp Cloud API
- Twilio Voice
- Email provider
- Webhooks / widgets
- show connect, test, logs, enable/disable toggles




12) Settings
- user management
- pipeline stage customization
- automation rules
- AI controls (global ON/OFF)
- sandbox mode ON/OFF




============================================================
KEY FEATURES REQUIRED
============================================================




A) Click-to-call + logging
- phone numbers clickable using tel:+971...
- copy number button
- after clicking call, open “Log Call” modal:
  - Answered / No answer / Busy / Call back / Wrong number
  - note field
  - duration
- save activity




B) WhatsApp Integration (Full in-app messaging)
- Must support WhatsApp Business Platform / Cloud API so agents can:
  - send messages directly from inside the CRM
  - receive inbound replies
  - see conversation log per lead
- buttons:
  - Open WhatsApp (wa.me link)
  - Send in CRM (Cloud API)
- Features:
  - template selection
  - quick messages (saved messages)
  - file sending (brochures as PDF)
  - opt-out handling: if message includes STOP -> do_not_contact=true




C) Saved WhatsApp Messages (Often-used Quick Replies)
- Create a “Quick Messages” library:
  - title + message + tags
  - mark “Often used”
- On lead profile and inbox:
  - quick messages tray with search
  - one click send
- Log each sent message in timeline with content stored




D) Brochure sending (Critical)
- Create “Brochures Library” (Supabase storage):
  - upload PDFs and links
  - mark “Often used”
- In lead profile:
  - brochures tray
  - filter by category/tags
  - one click “Send via WhatsApp” (Cloud API)
- Log brochure sent into activities as type=file_sent
- Support sending 1 brochure or multiple attachments




E) Email Sending
- Individual email composer on lead profile
- templates selection
- mass emailing module:
  - filter leads
  - select group
  - send campaign
  - log campaign activity
- store email logs, failures, bounces




F) Landing page Chat Widget + Lead Form Widget
- Provide embed scripts that can be inserted on any domain/hosting:
  1) Lead form widget
  2) Live chat widget
- On submission:
  - create lead
  - store utms, landing url, referrer
  - assign lead round-robin
  - log first message in timeline
- Internal chat UI inside CRM:
  - show ongoing chats
  - agent replies from CRM




============================================================
AUTOMATIONS / RULES ENGINE
============================================================
- If lead New and no human activity within 10 mins → manager alert
- Stage Qualified → auto task: “Send project options”
- Stage Meeting → auto reminder before meeting
- No activity for 24h → follow-up task
- Duplicate detection by phone/email
- Lead scoring (optional): source + budget + urgency




============================================================
AI AGENT MODULE (Lead Interceptor within 3 min SLA)
============================================================




AI OBJECTIVE:
If a lead is not marked “Answered” within 3 minutes, the AI agent engages the lead via WhatsApp (policy compliant), qualifies the lead, logs everything, and alerts the human agent.




AI ENABLE TOGGLES (MUST IMPLEMENT):
AI is controlled at 3 levels:




1) Global AI switch (Settings):
- settings.ai_enabled_global true/false




2) Per-agent AI switch:
- users.ai_enabled_user true/false




3) Per-lead override:
- leads.ai_enabled_override:
  - false => AI disabled for that lead
  - true  => AI enabled for that lead
  - null  => follow global + agent rules




AI should engage ONLY IF:
- global ON
- agent AI ON
- per-lead override not false
- lead not answered within 3 minutes
- do_not_contact is false
- whatsapp_opt_in is true (if no opt-in, AI must not message; must create urgent task)




AI STATUS DISPLAY:
Lead Profile shows AI state:
- Disabled
- Timer Running
- AI Engaging
- Human Took Over




AI COMPLIANCE RULES (WhatsApp):
- If user has not messaged before OR outside 24-hour window:
  - send ONLY approved WhatsApp message template
- If within 24-hour inbound message:
  - send session message
- Always include opt-out: “Reply STOP to opt out”
- If STOP:
  - set do_not_contact=true
  - log opt-out




AI Conversation goals:
- qualify:
  - investment/end-user
  - budget
  - preferred area/project
  - unit type
  - timeline
  - best contact time
- short, respectful, professional
- must not promise guaranteed returns
- must offer human handoff (“Want an agent to call now?”)




Human Handoff:
- agent clicks “Take Over”
- AI stops immediately




AI CALL ON COMMAND (NOT automatic):
- agent/manager can press “Call Now via AI/VoIP”
- uses Twilio Voice API
- options:
  1) bridge agent to lead
  2) AI voice greeting then transfer to agent
- log call activity
- respect do_not_call=true




============================================================
INTEGRATIONS (REQUIRED)
============================================================




INTEGRATIONS PAGE must allow enable/disable toggles, connection status, testing tools, and logs.




A) META INTEGRATION (Lead Ads ingestion)
- Connect via Meta Graph API OAuth
- Select ad accounts, pages, lead forms
- Webhook endpoint to receive lead events in real time
- On new lead:
  - create lead source="Meta"
  - store ad metadata: campaign, adset, ad, form_id, page_id, leadgen_id
  - deduplicate by leadgen_id and phone/email
  - assign lead using routing rules
  - start 3-min SLA timer
- Test webhook button




B) GOOGLE INTEGRATION (Attribution + optional connection)
- Capture UTM + GCLID on landing forms/widgets
- Store utm and gclid in lead record
- Optional OAuth integration:
  - show basic campaign mapping
- Optional Google Sheets export:
  - select sheet
  - live append or daily scheduled export




C) DOMAINS / HOSTING / LANDING PAGES
Support lead capture from ANY website (Hostinger, WordPress, custom):
1) Webhook endpoint:
  - POST /api/leads with API key
  - JSON field mapping
2) Embed Lead Form Widget:
  - collects name/phone/email/message/opt-in checkbox
3) Chat Widget embed
4) Track and store:
  - utm params
  - landing page url
  - referrer
  - timestamp




D) WHATSAPP CLOUD API
- Connect WhatsApp Cloud API:
  - phone_number_id
  - business_account_id
  - access token
- Webhook endpoint for inbound messages
- Template management:
  - store approved template names and variables
- Message logs stored in timeline




E) EMAIL PROVIDER INTEGRATION
- Support SMTP (Microsoft 365 / Google) OR SendGrid/Mailgun
- Must support:
  - individual email
  - mass email campaigns
  - logs + failures




F) TELEPHONY / CALL INTEGRATION
- Twilio programmable voice integration
- outbound calls via API
- call logs saved




G) OTHER OPTIONAL CONNECTORS (placeholders)
- TikTok leads (webhook)
- Zapier/Make webhooks
- Calendly meeting sync




============================================================
INTEGRATIONS UI REQUIREMENTS
============================================================
- Integrations page cards: Meta, Google, WhatsApp, Email, Twilio, Webhooks, Widgets
- Each card includes:
  - connect button
  - status indicator
  - enable/disable toggle
  - test connection / test webhook button
  - logs viewer
- Logs table shows:
  - timestamp
  - provider
  - event type
  - status
  - payload preview




============================================================
SANDBOX MODE (TESTING)
============================================================
- settings.sandbox_mode true/false
- if sandbox_mode=true:
  - do not actually send WhatsApp/email/calls
  - instead log simulated actions in activities + integration logs




============================================================
DELIVERABLES
============================================================
- Fully working MVP
- Supabase schema + RLS policies
- Seed data
- All modules functional
- WhatsApp in-app chat + send brochures + quick messages
- Meta lead ingestion via webhook
- AI lead interceptor with ON/OFF toggles
- Documentation page inside app explaining:
  - integrations setup
  - opt-in rules
  - AI behavior
  - WhatsApp templates
  - sandbox mode

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://dubai-rocket-crm.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/9912ef68-e2c7-4072-9046-c1f138b1ae77).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
