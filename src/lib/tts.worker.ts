// On-device text-to-speech (Meta MMS-TTS via transformers.js, WebAssembly).
// Used when the OS has no Hindi/English voice — e.g. Chrome/Brave on Linux,
// where speechSynthesis.getVoices() is empty. Free, keyless; ~30 MB per language, cached.

import { pipeline, type TextToAudioPipeline } from "@huggingface/transformers";

const MODELS = { hi: "Xenova/mms-tts-hin", en: "Xenova/mms-tts-eng" } as const;
const cache = new Map<string, Promise<TextToAudioPipeline>>();

function load(lang: "hi" | "en") {
  let p = cache.get(lang);
  if (!p) {
    p = pipeline("text-to-speech", MODELS[lang], {
      device: "wasm",
      dtype: "q8",
      progress_callback: (e: { status: string; progress?: number; file?: string }) => {
        if (e.status === "progress" && typeof e.progress === "number") postMessage({ type: "progress", file: e.file, progress: e.progress });
      },
    }) as Promise<TextToAudioPipeline>;
    cache.set(lang, p);
  }
  return p;
}

self.onmessage = async (e: MessageEvent<{ id: number; text: string; lang: "hi" | "en" }>) => {
  const { id, text, lang } = e.data;
  try {
    const tts = await load(lang);
    const out = await tts(text);
    const audio = out.audio as Float32Array;
    postMessage({ type: "result", id, audio, rate: out.sampling_rate }, { transfer: [audio.buffer] });
  } catch (err) {
    cache.delete(lang);
    postMessage({ type: "error", id, error: err instanceof Error ? err.message : String(err) });
  }
};
