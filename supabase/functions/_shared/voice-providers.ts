// Server-side registry of AI Calling voice providers. Add a provider by adding an entry here.

export const OPENAI_REALTIME_VOICES = [
  "marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse",
];

export const SPEAKING_STYLES: Record<string, { openai: string; elevenlabs: { stability: number; similarity_boost: number; style: number } }> = {
  natural: { openai: "Speak naturally and conversationally, like a real person on the phone.", elevenlabs: { stability: 0.5, similarity_boost: 0.75, style: 0.0 } },
  warm: { openai: "Speak warmly and kindly, with a friendly, reassuring tone.", elevenlabs: { stability: 0.45, similarity_boost: 0.75, style: 0.3 } },
  professional: { openai: "Speak in a polished, professional and composed tone.", elevenlabs: { stability: 0.7, similarity_boost: 0.8, style: 0.0 } },
  confident: { openai: "Speak with confidence and authority, clear and assured.", elevenlabs: { stability: 0.6, similarity_boost: 0.8, style: 0.35 } },
  friendly: { openai: "Speak in an upbeat, friendly and approachable way.", elevenlabs: { stability: 0.4, similarity_boost: 0.75, style: 0.4 } },
  concise: { openai: "Speak briefly and to the point. Keep sentences short.", elevenlabs: { stability: 0.65, similarity_boost: 0.75, style: 0.0 } },
  calm: { openai: "Speak calmly and slowly, with a relaxed, soothing tone.", elevenlabs: { stability: 0.8, similarity_boost: 0.75, style: 0.0 } },
  energetic: { openai: "Speak with energy and enthusiasm, lively but not rushed.", elevenlabs: { stability: 0.3, similarity_boost: 0.75, style: 0.6 } },
};

export function styleInstruction(style?: string | null) {
  return SPEAKING_STYLES[style ?? "natural"]?.openai ?? SPEAKING_STYLES.natural.openai;
}
