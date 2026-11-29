import { configured, env, notConfigured } from "@/lib/server/env";

/** Natural Indian voices via Sarvam AI (bulbul). Optional — the app falls back to on-device voices. */
export async function POST(req: Request) {
  if (!configured.tts) return notConfigured("Cloud voice");
  const body = (await req.json().catch(() => null)) as { text?: string; lang?: string } | null;
  const text = String(body?.text ?? "").slice(0, 1500);
  if (!text) return Response.json({ error: "missing text" }, { status: 400 });
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": env.sarvamKey!, "Content-Type": "application/json" },
    body: JSON.stringify({
      inputs: [text], target_language_code: body?.lang === "en" ? "en-IN" : "hi-IN",
      model: process.env.SARVAM_TTS_MODEL ?? "bulbul:v2", speaker: process.env.SARVAM_TTS_SPEAKER ?? "anushka",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { audios?: string[]; error?: unknown };
  if (!res.ok || !json.audios?.[0]) return Response.json({ error: "voice service error", detail: json.error ?? res.status }, { status: 502 });
  return new Response(Buffer.from(json.audios.join(""), "base64"), { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
}
