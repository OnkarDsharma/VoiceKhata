"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { useSyncDaemon } from "@/lib/sync";
import type { User } from "@/lib/types";
import { Khatu } from "./Khatu";
import { Icon, Skeleton, useHydrated } from "./ui";

const ROLE_LABEL = { owner: { hi: "मालिक", en: "Owner" }, salesman: { hi: "सेल्समैन", en: "Salesman" }, delivery: { hi: "डिलीवरी", en: "Delivery" } } as const;
export const roleLabel = (r: User["role"], lang: "hi" | "en") => ROLE_LABEL[r][lang];

/** Waits for local data, opens the demo shop on a first visit, and locks the app behind a PIN. */
export function Gate({ children }: { children: ReactNode }) {
  const ready = useHydrated();
  const onboarded = useStore((s) => s.onboarded);
  const currentUserId = useStore((s) => s.currentUserId);
  useSyncDaemon();
  useLiveTabs();

  useEffect(() => {
    if (!ready) return;
    // everything is the demo for now: a first visit opens the demo shop straight on Home
    if (!useStore.getState().onboarded) useStore.getState().startDemo();
    else useStore.getState().ensureSeeded();
  }, [ready]);

  if (!ready || !onboarded) return <Skeleton />;
  if (!currentUserId) return <PinLock />;
  return <>{children}</>;
}

/**
 * Live across tabs/windows on this device: when any open VoiceKhata tab records
 * something (an order, a delivery, a payment), every other tab reloads the books
 * at once — the owner's dashboard updates while the salesman speaks.
 * (Across phones, the same happens through cloud sync.)
 */
function useLiveTabs() {
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "voicekhata-v1" && e.newValue) useStore.persist.rehydrate();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
}

export function PinLock() {
  const { lang } = useT();
  const allUsers = useStore((s) => s.users);
  const users = allUsers.filter((u) => u.active);
  const login = useStore((s) => s.login);
  const mode = useStore((s) => s.mode);
  const demoSwitch = useStore((s) => s.demoSwitch);
  // demo shop: tapping a person opens the app straight away — no PIN
  const pick = (u: User) => (mode === "demo" ? demoSwitch(u.id) : setWho(u));
  const [who, setWho] = useState<User | null>(mode !== "demo" && users.length === 1 ? users[0] : null);
  const [pin, setPin] = useState("");
  const [bad, setBad] = useState(false);

  const press = (d: string) => {
    if (!who) return;
    const next = (pin + d).slice(0, 4);
    setPin(next);
    setBad(false);
    if (next.length === 4) {
      if (!login(who.id, next)) { setBad(true); setTimeout(() => setPin(""), 350); }
    }
  };

  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 py-6">
      <Khatu state={bad ? "confused" : who ? "listening" : "idle"} size={110} />
      {!who ? (
        <>
          <h1 className="text-xl font-extrabold">{lang === "hi" ? "कौन चला रहा है?" : "Who's using VoiceKhata?"}</h1>
          <ul className="w-full max-w-xs space-y-2">
            {users.map((u) => (
              <li key={u.id}>
                <button onClick={() => pick(u)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-card p-3 text-left">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-marigold-2 font-extrabold text-saffron">{u.name[0]}</span>
                  <span className="flex-1"><b className="block">{u.name}</b><span className="text-xs text-ink-3">{roleLabel(u.role, lang)}</span></span>
                  <Icon name="arrow" className="h-4 w-4 text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
          {mode === "demo" && <p className="max-w-xs text-center text-xs text-ink-3">{lang === "hi" ? "डेमो: किसी पर भी दबाइए, PIN नहीं चाहिए" : "Demo: tap anyone to switch — no PIN needed"}</p>}
        </>
      ) : (
        <>
          <button onClick={() => { setWho(null); setPin(""); }} className="text-sm font-semibold text-ink-3">← {who.name} · {roleLabel(who.role, lang)}</button>
          <h1 className="text-xl font-extrabold">{lang === "hi" ? "PIN डालिए" : "Enter PIN"}</h1>
          <div className={`flex gap-3 ${bad ? "animate-[k-tilt_0.3s_2]" : ""}`} aria-live="polite">
            {[0, 1, 2, 3].map((i) => <span key={i} className={`h-4 w-4 rounded-full border-2 ${pin.length > i ? (bad ? "border-khata bg-khata" : "border-ink bg-ink") : "border-line"}`} />)}
          </div>
          {bad && <p className="text-sm font-semibold text-khata">{lang === "hi" ? "गलत PIN" : "Wrong PIN"}</p>}
          <div className="grid grid-cols-3 gap-3">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((d, i) =>
              d === "" ? <span key={i} /> : (
                <button key={i} onClick={() => (d === "⌫" ? setPin(pin.slice(0, -1)) : press(d))} className="h-16 w-16 rounded-full border border-line bg-card text-2xl font-bold active:bg-paper" aria-label={d === "⌫" ? "Delete" : d}>
                  {d}
                </button>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
