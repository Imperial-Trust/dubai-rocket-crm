// Text models called directly on OpenAI's API (these used to go through Lovable's AI gateway).
// Both models can be changed with an edge function secret, without a code change.

export const OPENAI_API = "https://api.openai.com/v1";

/** Short, high-volume tasks: email drafts, sequences, channel choice, voice and WhatsApp replies. */
export const OPENAI_FAST_MODEL = Deno.env.get("OPENAI_FAST_MODEL") || "gpt-6-luna";

/** Post-call summaries, where quality matters more than cost. */
export const OPENAI_SUMMARY_MODEL = Deno.env.get("OPENAI_SUMMARY_MODEL") || "gpt-6-astra";

/**
 * Extra Chat Completions parameters for OPENAI_FAST_MODEL. gpt-6-luna only supports
 * function calling in Chat Completions with reasoning_effort "none".
 */
export const FAST_MODEL_OPTIONS = { reasoning_effort: "none" } as const;

export function openaiApiKey(): string {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) throw new Error("OPENAI_API_KEY is not configured");
  return key;
}
