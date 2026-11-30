"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { LearnedAlias } from "@/lib/types";

const SEEN_KEY = "vk-learned-seen";

/** Words, units and expressions the team actually taught Khatu (built-in expressions have `at: 0`). */
export function taughtCount(learned: LearnedAlias[]) {
  return learned.filter((l) => (l.status ?? "approved") === "approved" && l.at > 0).length;
}

function readSeen(): number | null {
  try { const v = localStorage.getItem(SEEN_KEY); return v == null ? null : Number(v); } catch { return null; }
}
function writeSeen(n: number) {
  try { localStorage.setItem(SEEN_KEY, String(n)); } catch {}
}

/**
 * Big "Khatu has learned N words" counter. Counts up from the number the viewer last saw,
 * so teaching a word elsewhere and coming back shows it tick up with a "+1 new" badge.
 */
export function LearnedCounter({ learned, pending, lang, onNew }: {
  learned: LearnedAlias[]; pending: number; lang: "hi" | "en"; onNew?: () => void;
}) {
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const target = taughtCount(learned);
  const [shown, setShown] = useState(target);
  const [gain, setGain] = useState(0);
  // the run for the current target, so React's dev double-run replays it instead of skipping it
  const run = useRef<{ target: number; start: number } | null>(null);
  const onNewRef = useRef(onNew);
  useEffect(() => { onNewRef.current = onNew; }, [onNew]);

  useEffect(() => {
    if (run.current?.target !== target) run.current = { target, start: run.current?.target ?? readSeen() ?? 0 };
    const start = run.current.start;
    writeSeen(target);
    if (target <= start) { setShown(target); return; }

    setGain(target - start);
    onNewRef.current?.();
    const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setShown(target); return; }
    const dur = Math.min(1600, 500 + (target - start) * 120);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(start + (target - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    setShown(start);
    raf = requestAnimationFrame(tick);
    const hide = setTimeout(() => setGain(0), 6000);
    return () => { cancelAnimationFrame(raf); clearTimeout(hide); };
  }, [target]);

  return (
    <Link
      href="/memory"
      aria-label={L(`Khatu ने ${target} शब्द सीखे`, `Khatu has learned ${target} words`)}
      className={`relative mt-4 flex w-full max-w-xs items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-left ring-1 transition hover:bg-white/15 ${gain ? "learned-glow ring-marigold" : "ring-white/15"}`}
    >
      <span aria-hidden className="text-3xl">🧠</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/60">{L("Khatu ने सीखे", "Khatu has learned")}</span>
        <span className="flex items-baseline gap-1.5">
          <b key={shown} className="num text-[34px] font-extrabold leading-none tracking-tight text-marigold learned-tick">{shown}</b>
          <span className="text-sm font-semibold text-white/80">{L("शब्द", target === 1 ? "word" : "words")}</span>
        </span>
        {pending > 0 && <span className="mt-0.5 block text-[11px] text-white/60">{L(`${pending} मंज़ूरी के लिए`, `${pending} waiting for approval`)}</span>}
      </span>
      {gain > 0 && (
        <span className="pop absolute -right-2 -top-2 rounded-full bg-leaf px-2.5 py-1 text-xs font-extrabold text-white shadow">
          +{gain} {L("नया", "new")}
        </span>
      )}
    </Link>
  );
}
