"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { spellNumbers } from "./numwords";

/* Minimal typings for the Web Speech API (not in lib.dom for all TS versions) */
interface SRAlternative { transcript: string; confidence: number }
interface SRResult { isFinal: boolean; 0: SRAlternative; length: number }
interface SREvent { resultIndex: number; results: { length: number; [i: number]: SRResult } }
interface SRInstance {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type SRCtor = new () => SRInstance;

function getSR(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface SpeechOptions {
  lang: string;
  onFinal: (text: string) => void;
  /** stop automatically after this many ms without a final result */
  timeoutMs?: number;
}

export function useSpeechRecognition() {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SRInstance | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection must run on the client
    setSupported(!!getSR());
    return () => { recRef.current?.abort(); recRef.current = null; };
  }, []);

  const stop = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    recRef.current?.stop();
  }, []);

  const start = useCallback((opts: SpeechOptions) => {
    const SR = getSR();
    if (!SR) { setError("unsupported"); return; }
    recRef.current?.abort();
    window.speechSynthesis?.cancel();
    const rec = new SR();
    rec.lang = opts.lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalText = "";
    rec.onresult = (e) => {
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript + " ";
        else interimText += r[0].transcript;
      }
      setInterim((finalText + interimText).trim());
    };
    rec.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") setError(e.error); };
    rec.onend = () => {
      setListening(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      const t = finalText.trim();
      if (t) opts.onFinal(t);
      recRef.current = null;
    };
    recRef.current = rec;
    setError(null);
    setInterim("");
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
    if (opts.timeoutMs) timerRef.current = setTimeout(() => rec.stop(), opts.timeoutMs);
  }, []);

  return { supported, listening, interim, error, start, stop, setInterim };
}

// ---------------------------------------------------------------------------
// Text-to-speech with fallbacks:
//   1. the OS voice via speechSynthesis (Windows / macOS / Android / ChromeOS)
//   2. Sarvam AI cloud voice, if the server has a key
//   3. on-device MMS-TTS (free) — needed on Linux, where Chrome/Brave have no voices
// ---------------------------------------------------------------------------

export const useVoiceStatus = create<{ state: "idle" | "loading" | "speaking"; progress: number | null; engine: string | null }>(() => ({
  state: "idle", progress: null, engine: null,
}));
const setVoice = (p: Partial<ReturnType<typeof useVoiceStatus.getState>>) => useVoiceStatus.setState(p);

function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return resolve([]);
    const now = window.speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const done = () => resolve(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 900);
  });
}

async function osVoice(lang: "hi" | "en") {
  const vs = await waitForVoices();
  const want = lang === "hi" ? "hi-IN" : "en-IN";
  return vs.find((x) => x.lang === want && /google/i.test(x.name)) ?? vs.find((x) => x.lang.replace("_", "-") === want)
    ?? vs.find((x) => x.lang.toLowerCase().startsWith(lang)) ?? null;
}

const LOCAL_RATE = { hi: 1.15, en: 1.2 } as const;
let speakToken = 0;
let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;

function ctx() {
  audioCtx ??= new AudioContext();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

function playBuffer(buf: AudioBuffer, token: number, rate = 1) {
  return new Promise<void>((resolve) => {
    if (token !== speakToken) return resolve();
    const src = ctx().createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(ctx().destination);
    src.onended = () => { if (currentSource === src) currentSource = null; resolve(); };
    currentSource = src;
    src.start();
  });
}

// ---- on-device MMS worker ----
let ttsWorker: Worker | null = null;
let ttsSeq = 0;
const ttsPending = new Map<number, { resolve: (v: { audio: Float32Array; rate: number }) => void; reject: (e: Error) => void }>();
function getTtsWorker() {
  if (ttsWorker) return ttsWorker;
  ttsWorker = new Worker(new URL("./tts.worker.ts", import.meta.url), { type: "module" });
  const files = new Map<string, number>();
  ttsWorker.onmessage = (e: MessageEvent<{ type: string; id?: number; audio?: Float32Array; rate?: number; error?: string; file?: string; progress?: number }>) => {
    const m = e.data;
    if (m.type === "progress") {
      files.set(m.file ?? "", m.progress ?? 0);
      const avg = [...files.values()].reduce((a, b) => a + b, 0) / files.size;
      if (avg < 100) setVoice({ state: "loading", progress: avg });
      return;
    }
    const p = m.id != null ? ttsPending.get(m.id) : undefined;
    if (!p) return;
    ttsPending.delete(m.id!);
    if (m.type === "error") p.reject(new Error(m.error));
    else p.resolve({ audio: m.audio!, rate: m.rate! });
  };
  return ttsWorker;
}
function synthLocal(text: string, lang: "hi" | "en") {
  const id = ++ttsSeq;
  return new Promise<{ audio: Float32Array; rate: number }>((resolve, reject) => {
    ttsPending.set(id, { resolve, reject });
    getTtsWorker().postMessage({ id, text, lang });
  });
}

/** First sentence alone (fast start), then the rest grouped so there are fewer joins. */
function chunks(text: string) {
  const sentences = text.split(/(?<=[।.!?])\s+/).map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const sen of sentences) {
    const last = out[out.length - 1];
    if (out.length > 1 && last && last.length + sen.length < 160) out[out.length - 1] = `${last} ${sen}`;
    else out.push(sen);
  }
  return out;
}

// Synthesised clips are cached, so replaying (or a pre-warmed briefing) is instant.
const clipCache = new Map<string, Promise<{ audio: Float32Array; rate: number }>>();
function clip(text: string, lang: "hi" | "en") {
  const key = `${lang}|${text}`;
  let p = clipCache.get(key);
  if (!p) {
    p = synthLocal(text, lang);
    p.catch(() => clipCache.delete(key));
    clipCache.set(key, p);
    if (clipCache.size > 60) clipCache.delete(clipCache.keys().next().value!);
  }
  return p;
}
const localParts = (text: string, lang: "hi" | "en") => chunks(spellNumbers(text, lang)).map((x) => (lang === "en" ? x.toLowerCase() : x));

/** Drop the ~0.3 s of silence MMS adds at each end, keeping a short natural pause. */
function trimSilence(a: Float32Array, rate: number) {
  const th = 0.012, keep = Math.round(rate * 0.06);
  let i = 0; while (i < a.length && Math.abs(a[i]) < th) i++;
  let j = a.length - 1; while (j > i && Math.abs(a[j]) < th) j--;
  return a.subarray(Math.max(0, i - keep), Math.min(a.length, j + keep * 2));
}

const scheduled = new Set<AudioBufferSourceNode>();

async function speakLocal(text: string, lang: "hi" | "en", token: number) {
  const parts = localParts(text, lang);
  if (!parts.length) return;
  setVoice({ state: "loading", engine: "on-device" });
  const jobs = parts.map((p) => clip(p, lang)); // queue everything now: the worker never idles
  const ac = ctx();
  const rate = LOCAL_RATE[lang];
  const totalChars = parts.reduce((n, p) => n + p.length, 0);
  const t0 = performance.now();
  const ready: AudioBuffer[] = [];
  let started = false, at = 0, charsDone = 0, bufferedSecs = 0;

  const schedule = (buf: AudioBuffer) => {
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(ac.destination);
    at = Math.max(at, ac.currentTime + 0.03); // back-to-back on the audio clock, no JS gap
    src.start(at);
    scheduled.add(src);
    src.onended = () => scheduled.delete(src);
    at += buf.duration / rate + 0.12; // short breath between sentences
  };

  for (let i = 0; i < jobs.length; i++) {
    const { audio, rate: sr } = await jobs[i];
    if (token !== speakToken) return;
    const pcm = trimSilence(audio, sr);
    const buf = ac.createBuffer(1, pcm.length, sr);
    buf.copyToChannel(new Float32Array(pcm), 0);
    charsDone += parts[i].length;
    if (started) { schedule(buf); continue; }
    ready.push(buf);
    bufferedSecs += buf.duration / rate;
    // Start once the buffered speech outlasts the time needed to synthesise the rest
    // (measured on this device), so playback never stalls between sentences.
    const secsPerChar = (performance.now() - t0) / 1000 / charsDone;
    const remainingSynth = secsPerChar * (totalChars - charsDone);
    if (i === jobs.length - 1 || bufferedSecs >= remainingSynth * 1.15) {
      started = true;
      setVoice({ state: "speaking", progress: null });
      ready.forEach(schedule);
      ready.length = 0;
    }
  }
  const remaining = at - ac.currentTime;
  if (remaining > 0) await new Promise((r) => setTimeout(r, remaining * 1000));
}

/**
 * Pre-synthesise text in the background (e.g. the morning briefing) so tapping
 * play is instant. Only when the on-device voice is what would be used.
 */
export async function prepareSpeech(text: string, lang: "hi" | "en") {
  if (typeof window === "undefined" || !text) return;
  if (await osVoice(lang)) return;
  if (await hasCloudVoice()) return;
  localParts(text, lang).forEach((p) => clip(p, lang).catch(() => {}));
}

async function speakCloud(text: string, lang: "hi" | "en", token: number) {
  setVoice({ state: "loading", engine: "sarvam", progress: null });
  const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }) });
  if (!res.ok) throw new Error(`tts ${res.status}`);
  const buf = await ctx().decodeAudioData(await res.arrayBuffer());
  if (token !== speakToken) return;
  setVoice({ state: "speaking" });
  await playBuffer(buf, token);
}

function speakOs(text: string, lang: "hi" | "en", voice: SpeechSynthesisVoice) {
  return new Promise<void>((resolve) => {
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice.lang;
    u.voice = voice;
    u.rate = lang === "hi" ? 1.0 : 1.02;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    setTimeout(finish, Math.min(30000, 1500 + text.length * 90)); // some browsers never fire onend
    setVoice({ state: "speaking", engine: "os" });
    synth.speak(u);
  });
}

let cloudVoice: Promise<boolean> | null = null;
const hasCloudVoice = () => (cloudVoice ??= fetch("/api/status").then((r) => r.json()).then((j) => !!j.tts).catch(() => false));

/** Speak text; resolves when done (never throws). */
export async function speak(text: string, lang: "hi" | "en"): Promise<void> {
  if (typeof window === "undefined" || !text) return;
  stopSpeaking();
  const token = ++speakToken;
  ctx(); // unlock audio inside the user's tap
  try {
    const voice = await osVoice(lang);
    if (token !== speakToken) return;
    if (voice) await speakOs(text, lang, voice);
    else if (await hasCloudVoice()) {
      try { await speakCloud(text, lang, token); } catch { await speakLocal(text, lang, token); }
    } else await speakLocal(text, lang, token);
  } catch (e) {
    console.warn("speak failed", e);
  } finally {
    if (token === speakToken) setVoice({ state: "idle", progress: null });
  }
}

export const stopSpeaking = () => {
  if (typeof window === "undefined") return;
  speakToken++;
  window.speechSynthesis?.cancel();
  try { currentSource?.stop(); } catch {}
  currentSource = null;
  scheduled.forEach((src) => { try { src.stop(); } catch {} });
  scheduled.clear();
  setVoice({ state: "idle", progress: null });
};

// ---------------------------------------------------------------------------
// Clip-based recognition: record a short clip, then transcribe it either on
// the server (Gemini or Sarvam AI, needs a key) or on the device (Whisper, free).
// ---------------------------------------------------------------------------

export type ClipEngine = "cloud" | "local";

/** 16 kHz mono 16-bit WAV: every cloud speech service accepts it, unlike webm/opus. */
async function toWav(blob: Blob) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const pcm = (await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) view.setUint8(o + i, t.charCodeAt(i)); };
    str(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE");
    str(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    str(36, "data"); view.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return new Blob([view], { type: "audio/wav" });
  } finally { ctx.close().catch(() => {}); }
}

async function transcribeCloud(blob: Blob, lang: string, hints?: string[]) {
  const fd = new FormData();
  const wav = await toWav(blob).catch(() => null);
  if (wav) fd.append("file", wav, "speech.wav");
  else fd.append("file", blob, "speech.webm");
  fd.append("language", lang);
  if (hints?.length) fd.append("hints", hints.join("\n"));
  const res = await fetch("/api/stt", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? res.status);
  return (json.transcript as string) ?? "";
}

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(p: number) => void>();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  const files = new Map<string, number>();
  worker.onmessage = (e: MessageEvent<{ type: string; id?: number; text?: string; error?: string; file?: string; progress?: number }>) => {
    const m = e.data;
    if (m.type === "progress") {
      files.set(m.file ?? "", m.progress ?? 0);
      const avg = [...files.values()].reduce((a, b) => a + b, 0) / files.size;
      progressListeners.forEach((fn) => fn(avg));
      return;
    }
    const p = m.id != null ? pending.get(m.id) : undefined;
    if (!p) return;
    pending.delete(m.id!);
    if (m.type === "error") p.reject(new Error(m.error));
    else p.resolve(m.text ?? "");
  };
  return worker;
}

function ask(msg: { audio?: Float32Array; language?: string; warm?: boolean; model?: string }) {
  const id = ++seq;
  return new Promise<string>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, ...msg }, msg.audio ? [msg.audio.buffer] : []);
  });
}

/** Start downloading the on-device model in the background. */
export const warmLocalSpeech = () => ask({ warm: true }).catch(() => {});

async function transcribeLocal(blob: Blob, lang: string, model?: string) {
  // Whisper wants 16 kHz mono PCM
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const audio = new Float32Array(decoded.getChannelData(0));
    return await ask({ audio, language: lang, model });
  } finally { ctx.close().catch(() => {}); }
}

/** Does this browser's Web Speech API actually work? Brave ships the API but blocks Google's servers. */
export async function browserSpeechBlocked() {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { brave?: { isBrave?: () => Promise<boolean> } };
  if (nav.brave?.isBrave) { try { return await nav.brave.isBrave(); } catch { return true; } }
  return !getSR();
}

/**
 * Records with MediaRecorder; stops on tap, ~1.2 s of trailing silence, or
 * after 12 s; then transcribes with the chosen engine.
 */
export function useClipRecorder(opts?: { onError?: (engine: ClipEngine, message: string) => void }) {
  const onErrorRef = useRef(opts?.onError);
  useEffect(() => { onErrorRef.current = opts?.onError; });
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => {
    const fn = (p: number) => setProgress(p >= 100 ? null : p);
    progressListeners.add(fn);
    return () => { progressListeners.delete(fn); if (recRef.current?.state === "recording") recRef.current.stop(); cleanupRef.current(); };
  }, []);

  const stop = useCallback(() => { if (recRef.current?.state === "recording") recRef.current.stop(); }, []);

  /** `hints`: shop / product names that help the cloud engine spell them right. */
  const start = useCallback(async (engine: ClipEngine, lang: string, onText: (t: string) => void, hints?: string[]) => {
    setError(null);
    if (engine === "local") warmLocalSpeech(); // download the model while the user speaks
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { setError("mic-denied"); return; }
    window.speechSynthesis?.cancel();
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    const analyser = ac.createAnalyser();
    ac.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    let heard = false, quietSince = performance.now(), raf = 0;
    const loop = () => {
      analyser.getByteTimeDomainData(buf);
      let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const now = performance.now();
      if (peak > 18) { heard = true; quietSince = now; }
      if (heard && now - quietSince > 1200) { stop(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const hardStop = setTimeout(stop, 12_000);
    cleanupRef.current = () => { cancelAnimationFrame(raf); clearTimeout(hardStop); ac.close().catch(() => {}); stream.getTracks().forEach((t) => t.stop()); };

    rec.onstop = async () => {
      cleanupRef.current();
      setRecording(false);
      if (!chunks.length) return;
      setBusy(true);
      try {
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        const text = engine === "cloud" ? await transcribeCloud(blob, lang, hints) : await transcribeLocal(blob, lang);
        if (text) onText(text); else setError("no-speech");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        onErrorRef.current?.(engine, msg);
      }
      finally { setBusy(false); setProgress(null); }
    };
    recRef.current = rec;
    rec.start();
    setRecording(true);
  }, [stop]);

  return { recording, busy, progress, error, start, stop };
}
