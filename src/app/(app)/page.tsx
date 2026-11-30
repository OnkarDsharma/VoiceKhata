"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Khatu } from "@/components/Khatu";
import { LearnedCounter } from "@/components/LearnedCounter";
import { Icon, toast } from "@/components/ui";
import { briefing, DAY, daysSince, inr, live, lowStock, orderTotals, retailerLedger, startOfDay, stockLevels } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { radar, type Exception } from "@/lib/radar";
import { can, useCurrentUser, useMaps, useStore } from "@/lib/store";
import { useOnline } from "@/lib/sync";
import { prepareSpeech, speak, stopSpeaking, useVoiceStatus } from "@/lib/voice";

const short = (n: number) => (n >= 1e5 ? `₹${(n / 1e5).toFixed(2)}L` : n >= 1e3 ? `₹${(n / 1e3).toFixed(1)}k` : inr(n));

export default function Dashboard() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const online = useOnline();
  const { retailerById } = useMaps();
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (!celebrate) return;
    const id = setTimeout(() => setCelebrate(false), 2500);
    return () => clearTimeout(id);
  }, [celebrate]);
  const [now, setNow] = useState(Date.now);
  // keep "today", ages and the radar current while the dashboard stays open
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const voice = useVoiceStatus();

  const d = useMemo(() => {
    const today = startOfDay(now);
    const elapsed = now - today;
    const orders = live(s.orders);
    const todays = orders.filter((o) => o.createdAt >= today);
    const sales = todays.reduce((a, o) => a + orderTotals(o).total, 0);
    const ySameTime = orders.filter((o) => o.createdAt >= today - DAY && o.createdAt < today - DAY + elapsed).reduce((a, o) => a + orderTotals(o).total, 0);
    const delivered = todays.filter((o) => o.delivery?.status === "delivered").length;
    const ledgers = s.retailers.map((r) => ({ r, l: retailerLedger(r.id, s.orders, s.payments, s.openings) }));
    const dues = ledgers.reduce((a, x) => a + Math.max(0, x.l.balance), 0);
    const overdue = ledgers.filter((x) => (daysSince(x.l.oldestUnpaidAt, now) ?? 0) > 30).reduce((a, x) => a + Math.max(0, x.l.balance), 0);
    const levels = stockLevels(s.products, s.orders, s.stockMoves);
    const low = lowStock(s.products, levels);
    const days = Array.from({ length: 7 }, (_, i) => {
      const start = today - (6 - i) * DAY;
      const list = orders.filter((o) => o.createdAt >= start && o.createdAt < start + DAY);
      return { start, total: list.reduce((a, o) => a + orderTotals(o).total, 0), n: list.length };
    });
    const week = days.reduce((a, x) => a + x.total, 0);
    const alerts = radar({ ...s, now });
    const activity = [
      ...s.orders.map((o) => ({ at: o.createdAt, kind: "bill" as const, o })),
      ...s.payments.map((p) => ({ at: p.createdAt, kind: "pay" as const, p })),
    ].sort((a, b) => b.at - a.at).slice(0, 7);
    return { sales, ySameTime, count: todays.length, delivered, dues, overdue, low, days, week, max: Math.max(1, ...days.map((x) => x.total)), alerts, activity };
  }, [s, now]);

  const brief = useMemo(() => {
    const b = briefing({ ...s, now });
    const top = d.alerts.slice(0, 3);
    const extra = top.length
      ? { hi: ` आज ${top.length} बातें ध्यान देने वाली हैं: ${top.map((a) => a.title.hi).join(", ")}।`, en: ` ${top.length} thing${top.length > 1 ? "s" : ""} need your attention today: ${top.map((a) => a.title.en.toLowerCase()).join(", ")}.` }
      : { hi: " आज कोई गड़बड़ी नहीं मिली।", en: " Nothing needs your attention today." };
    return { hi: b.hi + extra.hi, en: b.en + extra.en };
  }, [s, now, d.alerts]);

  // Pre-warm the briefing audio once the voice has been used before (model cached)
  const briefText = brief[s.replyLang];
  useEffect(() => {
    let ok = false;
    try { ok = localStorage.getItem("vk-voice-ready") === "1"; } catch {}
    if (!ok) return;
    const id = setTimeout(() => prepareSpeech(briefText, s.replyLang), 1500);
    return () => clearTimeout(id);
  }, [briefText, s.replyLang]);

  const play = async () => {
    if (playing) { stopSpeaking(); setPlaying(false); return; }
    setShown(true); setPlaying(true);
    await speak(briefText, s.replyLang);
    try { localStorage.setItem("vk-voice-ready", "1"); } catch {}
    setPlaying(false);
  };

  const hour = new Date(now).getHours();
  const greet = lang === "hi" ? "नमस्ते" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const dateStr = new Date(now).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long" });
  const delta = d.ySameTime ? Math.round(((d.sales - d.ySameTime) / d.ySameTime) * 100) : null;
  const pendingMemory = s.learned.filter((l) => l.status === "pending").length;
  const memoryCount = s.learned.filter((l) => (l.status ?? "approved") === "approved").length;

  const [allAlerts, setAllAlerts] = useState(false);
  const n = d.alerts.length;
  const mood = playing ? (voice.state === "loading" ? "thinking" : "speaking") : celebrate ? "happy" : n ? "idle" : "happy";
  const headline = n
    ? L(`आज ${n} ${n === 1 ? "बात" : "बातें"} देखनी हैं`, `${n} thing${n === 1 ? "" : "s"} need you today`)
    : L("सब ठीक है!", "All clear today!");
  const status = !online ? { t: L("ऑफ़लाइन", "Offline"), c: "bg-khata" } : s.workspace ? { t: L("सिंक", "Synced"), c: "bg-leaf" } : { t: L("इस डिवाइस पर", "On this device"), c: "bg-ink-3" };
  const alerts = allAlerts ? d.alerts : d.alerts.slice(0, 3);

  return (
    <div className="space-y-5 pt-1 lg:max-w-6xl">
      {/* ---------- greeting ---------- */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-ink-3">{dateStr}</p>
          <h1 className="truncate text-[22px] font-bold leading-tight">{greet}, {s.distributor.owner}{lang === "hi" ? " जी" : ""}</h1>
        </div>
        <span title={status.t} aria-label={status.t} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-card p-2 text-[11px] font-semibold text-ink-3 ring-1 ring-line sm:px-2.5 sm:py-1">
          <span className={`h-2 w-2 rounded-full ${status.c}`} /><span className="hidden sm:inline">{status.t}</span>
        </span>
      </header>

      {/* ---------- Khatu hero ---------- */}
      <section className="relative overflow-hidden rounded-[28px] bg-ink px-5 pb-5 pt-6 text-white shadow-sm">
        <div aria-hidden className="pointer-events-none absolute -top-16 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-marigold/25 blur-3xl" />
        <div className="relative flex flex-col items-center text-center">
          <div className="rise relative max-w-[18rem] rounded-2xl bg-card px-4 py-2.5 text-ink shadow-sm">
            {playing && shown
              ? <p className="max-h-24 overflow-y-auto text-left text-[13px] leading-snug text-ink-2">{brief[lang]}</p>
              : <p className="text-[15px] font-bold leading-snug">{headline}</p>}
            <span aria-hidden className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-card" />
          </div>
          <button onClick={play} aria-label={L("आज का हिसाब सुनिए", "Hear today's briefing")} className="mt-2 rounded-full transition active:scale-95">
            <Khatu state={mood} size={176} />
          </button>
          <button onClick={play} className={`mt-1 flex min-h-12 w-full max-w-xs items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold shadow-sm transition active:scale-[0.98] ${playing ? "bg-white text-ink" : "bg-marigold text-white"}`}>
            <Icon name={playing ? "stop" : "speaker"} className="h-5 w-5" />
            {playing
              ? (voice.state === "loading" ? L(`तैयार हो रहा है${voice.progress != null && voice.progress < 99 ? ` ${Math.round(voice.progress)}%` : "…"}`, `Preparing${voice.progress != null && voice.progress < 99 ? ` ${Math.round(voice.progress)}%` : "…"}`) : L("रोकें", "Stop"))
              : L("आज का हिसाब सुनिए", "Hear today's briefing")}
          </button>
          <LearnedCounter learned={s.learned} pending={pendingMemory} lang={lang} onNew={() => setCelebrate(true)} />
        </div>
      </section>

      {/* ---------- KPI tiles ---------- */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi href="/orders" icon="rupee" label={L("आज की बिक्री", "Sales today")} value={inr(d.sales)}
          badge={delta == null ? undefined : { t: `${delta >= 0 ? "↑" : "↓"} ${Math.abs(delta)}%`, tone: delta >= 0 ? "good" : "bad" }} />
        <Kpi href="/deliveries" icon="truck" label={L("आज के ऑर्डर", "Orders today")} value={String(d.count)}
          badge={d.count ? { t: L(`${d.count - d.delivered} बाकी`, `${d.count - d.delivered} pending`), tone: d.count - d.delivered ? "warn" : "good" } : undefined} />
        <Kpi href="/dues" icon="book" label={L("कुल उधार", "Dues")} value={short(d.dues)}
          badge={d.overdue ? { t: L(`${short(d.overdue)} पुराना`, `${short(d.overdue)} late`), tone: "bad" } : undefined} />
        <Kpi href="/stock" icon="box" label={L("कम स्टॉक", "Low stock")} value={`${d.low.length}`}
          badge={d.low.length ? { t: L("मंगवाएँ", "Reorder"), tone: "warn" } : { t: L("ठीक", "OK"), tone: "good" }} />
      </section>

      {/* ---------- sales chart ---------- */}
      <section className="rounded-2xl bg-card p-4 ring-1 ring-line">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-bold">{L("7 दिन", "7 days")}</h2>
          <b className="num text-[15px]">{inr(d.week)}</b>
        </div>
        <div className="mt-3 flex h-28 items-end gap-2 sm:gap-4">
          {d.days.map((x, i) => (
            <div key={x.start} className="group flex flex-1 flex-col items-center gap-1.5" title={`${inr(x.total)} · ${x.n} ${L("बिल", "bills")}`}>
              <div className={`w-full max-w-14 rounded-md transition group-hover:opacity-80 ${i === 6 ? "bg-marigold" : "bg-ink/80"}`} style={{ height: `${Math.max(4, (x.total / d.max) * 88)}px` }} />
              <span className={`text-[11px] ${i === 6 ? "font-bold text-ink" : "text-ink-3"}`}>{i === 6 ? L("आज", "Today") : new Date(x.start).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "narrow" })}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- attention + activity ---------- */}
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        {n > 0 && (
          <section>
            <h2 className="mb-2 flex items-center gap-2 text-[15px] font-bold">
              {L("ध्यान दें", "Needs attention")}
              <span className="rounded-full bg-khata-2 px-2 py-0.5 text-xs font-bold text-khata">{n}</span>
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-line">
              {alerts.map((a) => <Alert key={a.id} a={a} canAct={can(me?.role, "approve")} />)}
            </ul>
            {n > 3 && (
              <button onClick={() => setAllAlerts((v) => !v)} className="mt-2 text-sm font-semibold text-saffron">
                {allAlerts ? L("कम दिखाएँ", "Show less") : L(`${n - 3} और`, `${n - 3} more`)}
              </button>
            )}
          </section>
        )}

        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-[15px] font-bold">{L("हाल में", "Recent")}</h2>
            <Link href="/activity" className="text-sm font-semibold text-saffron">{L("सब", "All")} →</Link>
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-line">
            {d.activity.slice(0, 4).map((x) => {
              if (x.kind === "bill") {
                const o = x.o; const r = retailerById[o.retailerId];
                const dot = o.voidedAt ? "bg-khata" : o.delivery?.status === "delivered" ? "bg-leaf" : "bg-marigold";
                return (
                  <li key={o.id}>
                    <Link href={`/invoice#${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper/60">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
                      <span className={`min-w-0 flex-1 truncate text-[15px] font-semibold ${o.voidedAt ? "line-through opacity-60" : ""}`}>{lang === "hi" ? r?.nameHi : r?.name}{o.source === "voice" && " 🎤"}</span>
                      <b className="shrink-0 num">{inr(orderTotals(o).total)}</b>
                    </Link>
                  </li>
                );
              }
              const p = x.p; const r = retailerById[p.retailerId];
              return (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${p.voidedAt ? "bg-khata" : "bg-leaf"}`} />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{lang === "hi" ? r?.nameHi : r?.name}</span>
                  <b className={`shrink-0 num ${p.voidedAt ? "text-khata line-through" : "text-leaf"}`}>+ {inr(p.amount)}</b>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* ---------- business memory ---------- */}
      <Link href="/memory" className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3 ring-1 ring-line hover:ring-indigo/30">
        <span className="text-xl">🧠</span>
        <b className="min-w-0 flex-1 truncate text-[15px]">{L("Khatu की याद", "Khatu's memory")}{memoryCount ? <span className="font-normal text-ink-3"> · {memoryCount}</span> : null}</b>
        {pendingMemory > 0 && <span className="rounded-full bg-marigold-2 px-2 py-0.5 text-xs font-bold text-saffron">{pendingMemory}</span>}
        <Icon name="arrow" className="h-5 w-5 text-ink-3" />
      </Link>
    </div>
  );
}

const TONE = { good: "bg-leaf-2 text-leaf", warn: "bg-marigold-2 text-saffron", bad: "bg-khata-2 text-khata" } as const;

function Kpi({ label, value, href, icon, badge }: { label: string; value: string; href: string; icon: string; badge?: { t: string; tone: keyof typeof TONE } }) {
  return (
    <Link href={href} className="flex flex-col gap-2 rounded-2xl bg-card p-4 ring-1 ring-line hover:ring-ink/20">
      <span className="flex items-center justify-between gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper text-ink-2"><Icon name={icon} className="h-4 w-4" /></span>
        {badge && <span className={`truncate rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[badge.tone]}`}>{badge.t}</span>}
      </span>
      <span className="block text-[24px] font-bold leading-none tracking-tight num">{value}</span>
      <span className="block text-xs font-medium text-ink-3">{label}</span>
    </Link>
  );
}

function Alert({ a, canAct }: { a: Exception; canAct: boolean }) {
  const { lang } = useT();
  const s = useStore();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const act = a.action;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${a.severity === "high" ? "bg-khata-2 text-khata" : "bg-marigold-2 text-saffron"}`}><Icon name={a.icon} className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug" title={a.detail[lang]}>{a.title[lang]}</span>
        <span className="mt-2 flex flex-wrap gap-2">
          {canAct && act?.kind === "verify" && (
            <button onClick={() => { s.verifyPayment(act.paymentId); toast(L("बैंक में मिला ✓", "Verified ✓")); }} className="min-h-9 rounded-lg bg-leaf px-3 text-sm font-semibold text-white">{L("बैंक में मिला", "Verified in bank")}</button>
          )}
          {canAct && act?.kind === "void" && (
            <button onClick={() => { if (s.voidOrder(act.orderId, "Duplicate bill")) toast(L("दोहरा बिल रद्द — रिकॉर्ड में रहेगा", "Duplicate cancelled — kept in the log"), "warn"); }} className="min-h-9 rounded-lg bg-khata px-3 text-sm font-semibold text-white">{L("दोहरा बिल रद्द करें", "Cancel duplicate")}</button>
          )}
          <Link href={a.href} className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold text-ink-2 ring-1 ring-line">{L("देखें", "Review")}</Link>
        </span>
      </span>
    </li>
  );
}
