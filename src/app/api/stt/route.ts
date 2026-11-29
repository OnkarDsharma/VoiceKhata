import { configured, env, notConfigured } from "@/lib/server/env";

/**
 * Production speech-to-text via Sarvam AI (Indian languages, code-mixed Hinglish).
 * Accepts multipart form-data: file=<audio blob>, language=hi-IN|en-IN|unknown.
 * The key stays on the server; the browser only sends audio.
 */
export async function POST(req: Request) {
  if (!configured.stt) return notConfigured("Cloud speech");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: "missing audio" }, { status: 400 });
  if (file.size > 8_000_000) return Response.json({ error: "audio too long" }, { status: 413 });
  const lang = String(form?.get("language") ?? "hi-IN");

  const out = new FormData();
  out.append("file", file, "speech.webm");
  out.append("model", env.sarvamModel);
  out.append("language_code", ["hi-IN", "en-IN", "unknown"].includes(lang) ? lang : "unknown");
  const res = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": env.sarvamKey! }, body: out });
  const json = (await res.json().catch(() => ({}))) as { transcript?: string; language_code?: string; error?: unknown };
  if (!res.ok) return Response.json({ error: "speech service error", detail: json.error ?? res.status }, { status: 502 });
  return Response.json({ transcript: json.transcript ?? "", language: json.language_code ?? lang });
}
