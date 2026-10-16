import { requireUser } from "../_shared/auth.ts";
import { OPENAI_REALTIME_VOICES, SPEAKING_STYLES } from "../_shared/voice-providers.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SAMPLE = "Hi, this is Adam from Imperial Trust dot A E. I was reaching out regarding your property in Dubai.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const auth = await requireUser(req, cors);
  if (!auth.ok) return auth.response;
  try {
    const { action, provider, voice, style } = await req.json();

    if (action === "list") {
      if (provider === "openai") {
        return json({ voices: OPENAI_REALTIME_VOICES.map((v) => ({ id: v, name: v[0].toUpperCase() + v.slice(1) })) });
      }
      if (provider === "elevenlabs") {
        const key = Deno.env.get("ELEVENLABS_API_KEY");
        if (!key) return json({ error: "ElevenLabs is not connected" }, 400);
        const r = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": key } });
        if (!r.ok) return json({ error: `ElevenLabs error ${r.status}` }, 502);
        const d = await r.json();
        return json({ voices: (d.voices ?? []).map((v: any) => ({ id: v.voice_id, name: v.name, category: v.category })) });
      }
      return json({ error: "Unknown provider" }, 400);
    }

    if (action === "preview") {
      const s = SPEAKING_STYLES[style] ?? SPEAKING_STYLES.natural;
      if (provider === "openai") {
        if (!OPENAI_REALTIME_VOICES.includes(voice)) return json({ error: "Unsupported voice" }, 400);
        const r = await fetch("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: { Authorization: `Bearer ${Deno.env.get("OPENAI_API_KEY")}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: "gpt-4o-mini-tts", voice, input: SAMPLE, instructions: s.openai, response_format: "mp3" }),
        });
        if (!r.ok) return json({ error: `OpenAI error ${r.status}` }, 502);
        return new Response(await r.arrayBuffer(), { headers: { ...cors, "Content-Type": "audio/mpeg" } });
      }
      if (provider === "elevenlabs") {
        if (!voice || !/^[A-Za-z0-9]+$/.test(voice)) return json({ error: "Invalid voice" }, 400);
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
          method: "POST",
          headers: { "xi-api-key": Deno.env.get("ELEVENLABS_API_KEY") ?? "", "Content-Type": "application/json" },
          body: JSON.stringify({ text: SAMPLE, model_id: "eleven_turbo_v2_5", voice_settings: s.elevenlabs }),
        });
        if (!r.ok) return json({ error: `ElevenLabs error ${r.status}` }, 502);
        return new Response(await r.arrayBuffer(), { headers: { ...cors, "Content-Type": "audio/mpeg" } });
      }
      return json({ error: "Unknown provider" }, 400);
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("ai-calling-voices", e instanceof Error ? e.message : e);
    return json({ error: "Voice request failed" }, 500);
  }
});
