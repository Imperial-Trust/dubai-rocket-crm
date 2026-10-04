# AI Calling audit: current state vs. requested Media Streams design (inspection only)

Decision: no changes for now. This audit is for information only; approving it builds nothing.

Nothing was changed. Evidence comes from the current code: `process-campaign-calls/index.ts`, `openai-sip-webhook/index.ts`, `openai-call-status/index.ts`, `_shared/openai-realtime.ts` and `_shared/ai-calling-openai.ts`, plus the project's saved secret names.

## Audit table

| Requirement | Status | Evidence |
|---|---|---|
| Native OpenAI Realtime speech-to-speech | Implemented | `openai-sip-webhook` accepts the call through `POST /v1/realtime/calls/{id}/accept` with `type: "realtime"`. OpenAI handles audio in and audio out, with no separate speech-to-text or text-to-speech services. |
| Model `gpt-realtime-2.1` | Not implemented | `_shared/openai-realtime.ts:5` has `OPENAI_REALTIME_MODEL = env \|\| "gpt-realtime"`. The `OPENAI_REALTIME_MODEL` secret is not set, so calls use `gpt-realtime`. Nothing in the code or settings references `gpt-realtime-2.1`, and its availability was not checked (no call to the OpenAI model list was made). |
| Architecture | Direct SIP | `process-campaign-calls` (~line 316) dials through Twilio's REST API with the instruction `<Dial answerOnBridge><Sip>sip:<OPENAI_PROJECT_ID>@sip.api.openai.com</Sip></Dial>`. It is not a speech-to-text, then text, then text-to-speech chain. |
| Twilio Media Streams (`<Connect><Stream>`) plus our own WebSocket bridge | Not implemented | Nothing in the code references `Connect`, `Stream` or a media WebSocket. The only WebSocket is OpenAI's sideband channel (`wss://api.openai.com/v1/realtime?call_id=`), which carries control messages and events, not audio. |
| Model selection | Partial | Changeable only through the `OPENAI_REALTIME_MODEL` secret. There is no setting in the app. |
| Voice selection | Partial | The default is `cedar`, a male voice (changed in the previous pass; before that it was `marin`, a female voice). It can be overridden with the `OPENAI_REALTIME_VOICE` secret, which is not set. No admin screen exists to change the voice: the AI Calling pages contain no voice setting. |
| Audio format (μ-law / 8 kHz) | Implemented natively, no conversion needed | Over SIP, Twilio and OpenAI agree on the phone audio format (G.711) between themselves. The code sets no audio format and converts no audio. Conversion would only be needed with Media Streams. |
| Semantic voice detection | Implemented | `openai-sip-webhook`: `turn_detection: { type: "semantic_vad", eagerness: "low", interrupt_response: true, create_response: true }`. |
| Interruption / barge-in | Implemented by OpenAI | `interrupt_response: true` makes OpenAI cancel its reply and stop sending audio when the caller talks over Adam. Over SIP there is no audio queued on Twilio's side to clear, so a "clear" message does not apply. The code does not send `response.cancel` itself, and doesn't need to. |
| Streaming and latency | Implemented (lowest-hop design) | Audio flows phone → Twilio → OpenAI SIP directly. Our servers are not in the audio path; edge functions handle only control: accepting the call, transcripts, tools and hang-up. |
| Adam's instructions, CRM and property context | Implemented | `buildInstructions()` combines Master Agent Prompt V1 (or the `AI_MASTER_AGENT_PROMPT` override), the campaign brief, contact info and call guidance from the call record, plus the AI Calling rules (phone style, opportunity discovery, ending the call). Tools: `submit_call_result` (with `additional_opportunities`) and `end_call`. Results are saved to `ai_call_results`, call records, opt-outs, leads and activities. |
| Server-side secrets | Implemented | Present: `OPENAI_API_KEY`, `OPENAI_PROJECT_ID`, `OPENAI_WEBHOOK_SECRET`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`. Not set (code defaults apply): `OPENAI_REALTIME_MODEL`, `OPENAI_REALTIME_VOICE`, `AI_MASTER_AGENT_PROMPT`. The calling job checks for missing secrets and fails closed. OpenAI and Twilio webhook signatures are verified. |
| Logging and debugging | Partial | Logged: OpenAI accept failures, sideband errors, Realtime `error` events, save-result failures, Twilio hang-up failures, missing-configuration errors, a per-run summary from the calling job, the Twilio call status and recording callback, and on the call record the OpenAI call ID, Twilio call SID, hang-up reason/time and transcript per turn. **Not logged:** "Twilio connected", session-started or session-updated events, the model and voice actually used, speech started/stopped, response started, interruptions, or cancellations. No `console.log` is made per event. |

## Is moving to Media Streams necessary?

No, not for naturalness or barge-in. Direct SIP is the architecture OpenAI recommends for phone calls:
- Audio skips our servers, which means lower delay and no conversion work.
- OpenAI already handles semantic voice detection and cutting off its own reply when interrupted.
- Edge functions are a poor fit for holding minute-long, two-way audio connections. The earlier lost transcript came from exactly this problem with the sideband connection.

A Media Streams bridge would replace the whole architecture. It would mean:
- A new always-on WebSocket server (ideally hosted outside edge functions).
- Converting μ-law ↔ PCM audio, or configuring `g711_ulaw` on both sides.
- Our own interruption handling: `response.cancel`, truncating the conversation, and Twilio `clear` messages.
- Changes to how calls are dialled, and new failure points.

It is only worth it if you need per-frame audio control: custom audio processing, recording outside Twilio, or switching AI providers in the middle of a call.

Naturalness on the current design is mainly shaped by three things:
- the model version
- the voice
- the voice-detection eagerness setting and the prompt

## Files to change if the Media Streams design is still wanted

- `process-campaign-calls/index.ts`: dial with `<Connect><Stream url="wss://...">` instead of `<Dial><Sip>`.
- New WebSocket bridge service: Twilio media events ↔ OpenAI Realtime WebSocket, audio format setup, barge-in (`input_audio_buffer.speech_started` → `response.cancel`, `conversation.item.truncate`, Twilio `clear`), transcripts, tools and hang-up.
- `openai-sip-webhook/index.ts` and the OpenAI webhook registration: retire them or keep them as a fallback.
- `_shared/openai-realtime.ts`: session config with `g711_ulaw` audio formats.
- `openai-call-status/index.ts`: probably unchanged.

## Smaller, non-disruptive options on the current SIP design (for decision)

1. Check through the OpenAI model list whether `gpt-realtime-2.1` is available to this project. If it is, set `OPENAI_REALTIME_MODEL`; no code change is needed.
2. Add an admin voice picker to AI Calling settings, saved and read by `openai-sip-webhook`.
3. Add event-level logging in the sideband: model and voice at session start, speech started/stopped, response started/done, interruptions, and WebSocket open/close.
