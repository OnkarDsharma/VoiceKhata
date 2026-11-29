// On-device speech recognition (Whisper via transformers.js, WebAssembly).
// Free and keyless; works in browsers where the Web Speech API doesn't
// (Brave, Firefox, Safari). The model (~80 MB) downloads once, then is cached.

import { pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

let MODEL = "onnx-community/whisper-base";
let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function load(model?: string) {
  if (model && model !== MODEL) { MODEL = model; asr = null; }
  asr ??= pipeline("automatic-speech-recognition", MODEL, {
    device: "wasm",
    dtype: "q8",
    progress_callback: (p: { status: string; progress?: number; file?: string }) => {
      if (p.status === "progress" && typeof p.progress === "number") postMessage({ type: "progress", file: p.file, progress: p.progress });
    },
  }) as Promise<AutomaticSpeechRecognitionPipeline>;
  return asr;
}

self.onmessage = async (e: MessageEvent<{ id: number; audio?: Float32Array; language?: string; warm?: boolean; model?: string }>) => {
  const { id, audio, language, warm, model } = e.data;
  try {
    const run = await load(model);
    if (warm || !audio) { postMessage({ type: "ready", id }); return; }
    const out = await run(audio, { language: language === "en-IN" ? "english" : "hindi", task: "transcribe", chunk_length_s: 30 });
    const text = (Array.isArray(out) ? out[0]?.text : out.text) ?? "";
    postMessage({ type: "result", id, text: text.trim() });
  } catch (err) {
    asr = null;
    postMessage({ type: "error", id, error: err instanceof Error ? err.message : String(err) });
  }
};
