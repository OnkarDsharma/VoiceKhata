"use client";

import { useEffect, useState, type ReactNode } from "react";
import { create } from "zustand";
import { useStore } from "@/lib/store";

/* ---------- hydration: localStorage only exists on the client ---------- */
let hydration: Promise<void> | null = null;
export function hydrateStore() {
  hydration ??= Promise.resolve(useStore.persist.rehydrate()).then(() => undefined);
  return hydration;
}

export function useHydrated() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    hydrateStore().then(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, []);
  return ready;
}

export function Skeleton() {
  return (
    <div className="mx-auto max-w-md space-y-3 p-4" aria-busy>
      {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-line/60" />)}
    </div>
  );
}

/* ---------- toasts ---------- */
interface ToastItem { id: number; text: ReactNode; tone: "ok" | "learn" | "warn" }
const useToasts = create<{ items: ToastItem[]; push(t: Omit<ToastItem, "id">): void; drop(id: number): void }>((set, get) => ({
  items: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set({ items: [...get().items, { ...t, id }] });
    setTimeout(() => get().drop(id), 3200);
  },
  drop: (id) => set({ items: get().items.filter((x) => x.id !== id) }),
}));
export const toast = (text: ReactNode, tone: ToastItem["tone"] = "ok") => useToasts.getState().push({ text, tone });

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={`pop pointer-events-auto max-w-sm rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-lg ${
            t.tone === "learn" ? "bg-indigo text-white" : t.tone === "warn" ? "bg-khata text-white" : "bg-ink text-white"
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------- bottom sheet ---------- */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center" onClick={onClose} role="dialog" aria-modal aria-label={title}>
      <div className="rise max-h-[80vh] w-full max-w-md overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-2 text-ink-3 hover:bg-paper" aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="max-h-[calc(80vh-56px)] overflow-y-auto p-3">{children}</div>
      </div>
    </div>
  );
}

/* ---------- small pieces ---------- */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-card p-4 shadow-[0_1px_0_rgba(29,36,56,0.04)] ${className}`}>{children}</div>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "bad" | "learn" }) {
  const cls = {
    neutral: "bg-paper text-ink-2 border-line",
    ok: "bg-leaf-2 text-leaf border-leaf/20",
    warn: "bg-marigold-2 text-saffron border-marigold/30",
    bad: "bg-khata-2 text-khata border-khata/20",
    learn: "bg-indigo/10 text-indigo border-indigo/20",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-4 ${cls}`}>{children}</span>;
}

const PATHS: Record<string, ReactNode> = {
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  book: <><path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z" /><path d="M4 17a3 3 0 0 1 3-3h11" /></>,
  box: <><path d="M3 7l9-4 9 4-9 4z" /><path d="M3 7v10l9 4 9-4V7M12 11v10" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  play: <path d="M7 4l13 8-13 8z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  check: <path d="M4 12l5 5L20 6" />,
  send: <path d="M4 12l16-8-6 16-3-7z" />,
  whatsapp: <path d="M4 20l1.3-4A8 8 0 1 1 8 18.7zM9 9c0 3 3 6 6 6l1.2-1.4-2-1-1 1c-1-.4-2.4-1.8-2.8-2.8l1-1-1-2z" />,
  print: <><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>,
  speaker: <><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  bulb: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" /></>,
  rupee: <path d="M7 4h10M7 8h10M7 4c6 0 6 8 0 8l7 8" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  qr: <><rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" /><rect x="4" y="14" width="6" height="6" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2" /></>,
  map: <><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></>,
  truck: <><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 4 6" /></>,
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" />,
  cloud: <path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19.5 10 4 4 0 0 1 18 18z" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  download: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>,
};

export function Icon({ name, className = "h-5 w-5" }: { name: keyof typeof PATHS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
