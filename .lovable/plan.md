# AI Calling: which voice provider is used (findings only)

No code or data was changed. This is a report of current behavior.

## Short answer
Every real phone call uses **ElevenLabs** as a complete voice agent: it listens, thinks and speaks, and it places the call through Twilio. **OpenAI is never used on a phone call today.** There is no choosing between providers, no fallback, no on/off switch, no per-campaign setting and no routing by language or agent.

## Campaign path (Damac Lagoon)
```text
Start button -> campaign status set to "running" (that's all the browser does)
  -> every-minute background job (process-campaign-calls)
     -> 9am-6pm UAE only, wait/opt-out/retry checks
     -> ElevenLabs "Twilio outbound call" request
        agent = ELEVENLABS_AGENT_ID, number = ELEVENLABS_PHONE_NUMBER_ID
        + campaign brief / contact info / call guidance as variables
  -> ElevenLabs dials through its linked Twilio number and runs the whole conversation
  -> call status/transcript come back from ElevenLabs (twilio-call-status)
```
- The ElevenLabs details are fixed secret settings shared by everything that calls. No campaign or contact can change them.
- If ElevenLabs settings are missing or ElevenLabs returns an error, the job pauses the campaign. It does **not** switch to OpenAI.
- The Damac Lagoon campaign is currently a **draft** (purpose Find a Property, 1 call at a time, 60 seconds between calls). If Start were pressed now, it would use **ElevenLabs** for every call. Calls would only begin between 9am and 6pm UAE time; it is 23:35 UAE now, so the first call would be made after 9:00 tomorrow.

## Other calling paths (same result)
- **"AI Call" on a lead's profile** and the **Ready-to-call automation** both go through twilio-ai-call. That is the same ElevenLabs agent and Twilio link with the lead's details as variables.
- **AI Hub / AI Engagement test chat** (ai-voice-call) is not a phone call. The text replies come from Lovable AI (Gemini), and ElevenLabs only turns that text into speech. This is the only place where ElevenLabs is "just the voice".

## Where OpenAI exists
- openai-realtime-session can create an OpenAI live-voice session with the full Master Agent Prompt and CRM context. **Nothing in the app or any background job calls it**, and it isn't connected to Twilio.
- save-ai-call-result (for storing structured OpenAI call results) is also not used by any current calling path.

## What this means for Adam's instructions
On real calls, Adam follows whatever prompt is configured inside the ElevenLabs agent itself, plus the variables the CRM sends. The Master Agent Prompt saved in the CRM is only used by the unused OpenAI path. Calls only follow it if the same text was put into the ElevenLabs agent, and that can't be confirmed from here. The variables are only spoken or used if the ElevenLabs agent's prompt references them (for example campaign_brief, contact_info, call_guidance).
