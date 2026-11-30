import { configured, env, notConfigured } from "@/lib/server/env";

/**
 * Cloud speech-to-text. Uses Google Gemini when GEMINI_API_KEY is set, and
 * Sarvam AI when SARVAM_API_KEY is set. With both, Sarvam takes over if
 * Gemini fails (for example when the free tier's rate limit is hit).
 * Accepts multipart form-data: file=<audio blob>, language=hi-IN|en-IN|unknown,
 * hints=<optional newline-separated shop / product names>.
 * The keys stay on the server; the browser only sends audio.
 */
export async function POST(req: Request) {
  if (!configured.stt) return notConfigured("Cloud speech");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: "missing audio" }, { status: 400 });
  if (file.size > 8_000_000) return Response.json({ error: "audio too long" }, { status: 413 });
  const raw = String(form?.get("language") ?? "hi-IN");
  const lang = ["hi-IN", "en-IN", "unknown"].includes(raw) ? raw : "unknown";
  const hints = String(form?.get("hints") ?? "").slice(0, 4000);

  let geminiError: unknown = null;
  if (env.geminiKey) {
    try {
      return Response.json({ transcript: await gemini(file, lang, hints), language: lang, provider: "gemini" });
    } catch (e) {
      geminiError = e instanceof Error ? e.message : e;
      if (!env.sarvamKey) return Response.json({ error: "speech service error", detail: geminiError }, { status: 502 });
    }
  }

  const res = await sarvam(file, lang);
  if (!res.ok) return Response.json({ error: "speech service error", detail: res.detail, gemini: geminiError ?? undefined }, { status: 502 });
  return Response.json({ transcript: res.transcript, language: res.language ?? lang, provider: "sarvam" });
}

// No example sentences here on purpose: given a silent or noisy clip, Gemini
// tends to "transcribe" an example from the prompt, which would create a fake order.
const PROMPT = (lang: string, hints: string) => `Transcribe the attached audio clip: a short voice note from someone in an Indian distributor's sales team, usually about orders, payments, dues or stock, in Hindi, English or a mix of both.

Rules:
- Write only words that are actually spoken in this clip. Never guess, complete, translate, summarise or answer.
- If the clip is silence, noise, a beep or music, or the speech is unclear, return an empty transcript "".
- Write Hindi words in Roman letters (Hinglish), not Devanagari.
- Write spoken numbers and amounts as digits (e.g. "das" -> 10, "paanch hazaar" -> 5000). Keep fraction words as spoken ("dedh", "dhai", "aadha", "sawa", "sadhe").
${lang === "en-IN" ? "- The speaker mostly uses English.\n" : lang === "hi-IN" ? "- The speaker mostly uses Hindi / Hinglish.\n" : ""}${hints ? `\nSpelling list: shop, owner and product names this team uses. Use one of these spellings only when you clearly hear that name; never add a name that was not spoken.\n${hints}\n` : ""}`;

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";

// The model that last worked on this server instance. Google retires, restricts
// and overloads model names over time, so when one fails we ask which ones this
// key can use and try the next best.
let workingModel: string | null = null;
let modelList: { at: number; ids: string[] } | null = null;

/** Flash models this key can call, best first: "latest" aliases, then newest stable versions. */
async function flashModels(): Promise<string[]> {
  if (modelList && Date.now() - modelList.at < 3_600_000) return modelList.ids;
  const res = await fetch(`${GEMINI}/models?pageSize=1000`, { headers: { "x-goog-api-key": env.geminiKey! }, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return [];
  const { models = [] } = (await res.json().catch(() => ({}))) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const ids = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((id) => /flash/.test(id) && !/image|tts|live|audio|embed|exp|thinking|robotics|computer/.test(id));
  const version = (id: string) => (/-latest$/.test(id) ? 99 : Number(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0));
  const rank = (id: string) => version(id) * 10 - (/lite/.test(id) ? 3 : 0) - (/preview/.test(id) ? 1 : 0);
  modelList = { at: Date.now(), ids: ids.sort((x, y) => rank(y) - rank(x)) };
  return modelList.ids;
}

async function gemini(file: Blob, lang: string, hints: string) {
  const audio = Buffer.from(await file.arrayBuffer()).toString("base64");
  const mime = (file.type || "audio/wav").split(";")[0];
  const call = async (model: string) => {
    const generationConfig: Record<string, unknown> = {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: { type: "OBJECT", properties: { transcript: { type: "STRING" } }, required: ["transcript"] },
    };
    // 2.5 Flash "thinks" by default, which only adds delay for plain transcription.
    if (/^gemini-2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    const res = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.geminiKey!, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ inline_data: { mime_type: mime, data: audio } }, { text: PROMPT(lang, hints) }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      error?: { message?: string; status?: string };
    };
    return { res, json };
  };

  // 404: name gone or restricted for this key. 429/500/503: rate limit or overload
  // (common on the free tier for the newest model). Either way, try another model.
  const retryable = (status: number) => status === 404 || status === 429 || status >= 500;
  const tried: string[] = [];
  let model = workingModel ?? env.geminiModel;
  let { res, json } = await call(model);
  tried.push(model);
  if (retryable(res.status)) {
    const others = (await flashModels().catch(() => [] as string[])).filter((id) => !tried.includes(id));
    for (const next of others.slice(0, 3)) {
      console.warn(`[stt] Gemini model "${model}" failed with ${res.status}; trying "${next}".`);
      model = next;
      ({ res, json } = await call(model));
      tried.push(model);
      if (!retryable(res.status)) break;
    }
  }
  if (!res.ok) {
    const msg = `gemini ${res.status}${json.error?.status ? ` ${json.error.status}` : ""} (${tried.join(" → ")})${json.error?.message ? `: ${json.error.message.slice(0, 200)}` : ""}`;
    console.error(`[stt] ${msg}`);
    throw new Error(msg);
  }
  workingModel = model;
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try { return String((JSON.parse(text) as { transcript?: unknown }).transcript ?? "").trim(); }
  catch { return text.trim(); }
}

async function sarvam(file: Blob, lang: string) {
  const out = new FormData();
  out.append("file", file, file.type.includes("wav") ? "speech.wav" : "speech.webm");
  out.append("model", env.sarvamModel);
  out.append("language_code", lang);
  const res = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": env.sarvamKey! }, body: out });
  const json = (await res.json().catch(() => ({}))) as { transcript?: string; language_code?: string; error?: unknown };
  return { ok: res.ok, detail: json.error ?? res.status, transcript: json.transcript ?? "", language: json.language_code };
}
