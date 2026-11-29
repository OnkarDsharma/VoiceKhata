"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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

let voicesCache: SpeechSynthesisVoice[] = [];
function voices() {
  if (typeof window === "undefined" || !window.speechSynthesis) return [];
  if (!voicesCache.length) voicesCache = window.speechSynthesis.getVoices();
  return voicesCache;
}
if (typeof window !== "undefined" && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => { voicesCache = window.speechSynthesis.getVoices(); };
}

/** Speak text; resolves when done (or immediately if TTS is unavailable). */
export function speak(text: string, lang: "hi" | "en"): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis || !text) return resolve();
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const want = lang === "hi" ? "hi-IN" : "en-IN";
    u.lang = want;
    const vs = voices();
    const v = vs.find((x) => x.lang === want && /google/i.test(x.name)) ?? vs.find((x) => x.lang === want) ?? vs.find((x) => x.lang.startsWith(lang));
    if (v) u.voice = v;
    u.rate = lang === "hi" ? 1.0 : 1.02;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    // safety net: some browsers never fire onend
    setTimeout(finish, Math.min(30000, 1500 + text.length * 90));
    synth.speak(u);
  });
}

export const stopSpeaking = () => { if (typeof window !== "undefined") window.speechSynthesis?.cancel(); };

/**
 * Cloud speech (Sarvam AI via /api/stt): records with MediaRecorder, stops on
 * tap, ~1.2 s of silence, or after 12 s, then uploads the clip for transcription.
 */
export function useCloudRecorder() {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => () => { if (recRef.current?.state === "recording") recRef.current.stop(); cleanupRef.current(); }, []);

  const stop = useCallback(() => { if (recRef.current?.state === "recording") recRef.current.stop(); }, []);

  const start = useCallback(async (lang: string, onText: (t: string) => void) => {
    setError(null);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { setError("mic-denied"); return; }
    window.speechSynthesis?.cancel();
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    // simple voice-activity detection to auto-stop after trailing silence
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
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", new Blob(chunks, { type: rec.mimeType || "audio/webm" }), "speech.webm");
        fd.append("language", lang);
        const res = await fetch("/api/stt", { method: "POST", body: fd });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? res.status);
        if (json.transcript) onText(json.transcript);
      } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
      finally { setUploading(false); }
    };
    recRef.current = rec;
    rec.start();
    setRecording(true);
  }, [stop]);

  return { recording, uploading, error, start, stop };
}
