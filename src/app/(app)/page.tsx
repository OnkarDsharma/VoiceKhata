"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Khatu } from "@/components/Khatu";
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

  return (
    <div className="space-y-6 pt-2 lg:max-w-6xl">
      {/* ---------- header ---------- */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">{s.distributor.name} · {dateStr}</p>
          <h1 className="mt-1 text-[26px] font-bold leading-tight">{greet}, {s.distributor.owner} {lang === "hi" ? "जी" : ""}</h1>
          <p className="text-sm text-ink-2">{L("आज का व्यापार कैसा चल रहा है?", "Here's how business is going today.")}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${!online ? "bg-khata-2 text-khata" : s.workspace ? "bg-leaf-2 text-leaf" : "bg-card text-ink-3 ring-1 ring-line"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${!online ? "bg-khata" : s.workspace ? "bg-leaf" : "bg-ink-3"}`} />
            {!online ? L("ऑफ़लाइन", "Offline") : s.workspace ? L("सिंक", "Synced") : L("इस डिवाइस पर", "On this device")}
          </span>
          <button onClick={play} className="min-h-10 flex items-center gap-2 rounded-full bg-ink py-1 pl-1 pr-4 text-sm font-semibold text-white shadow-sm" aria-label={L("आज का हिसाब सुनिए", "Hear today's briefing")}>
            <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-card"><Khatu state={playing ? (voice.state === "loading" ? "thinking" : "speaking") : "idle"} size={40} /></span>
            {playing
              ? (voice.state === "loading" ? L(`तैयार हो रहा है${voice.progress != null && voice.progress < 99 ? ` ${Math.round(voice.progress)}%` : "…"}`, `Preparing${voice.progress != null && voice.progress < 99 ? ` ${Math.round(voice.progress)}%` : "…"}`) : L("रोकें", "Stop"))
              : L("आज का हिसाब सुनिए", "Hear today's briefing")}
            <Icon name={playing ? "stop" : "play"} className="h-4 w-4" />
          </button>
        </div>
      </header>
      {shown && <p className="rise rounded-2xl bg-card px-5 py-4 text-[15px] leading-relaxed text-ink-2 ring-1 ring-line">{brief[lang]}</p>}

      {/* ---------- KPI strip ---------- */}
      <section className="grid grid-cols-2 overflow-hidden rounded-2xl bg-card ring-1 ring-line lg:grid-cols-4">
        <Kpi href="/orders" label={L("आज की बिक्री", "Today's sales")} value={inr(d.sales)}
          sub={delta == null ? L("कल इस समय तक कुछ नहीं", "Nothing by this time yesterday") : <span className={delta >= 0 ? "text-leaf" : "text-khata"}>{delta >= 0 ? "↑" : "↓"} {Math.abs(delta)}% {L("कल इसी समय से", "vs this time yesterday")}</span>} />
        <Kpi href="/deliveries" label={L("आज के ऑर्डर", "Today's orders")} value={String(d.count)} sub={L(`${d.delivered} डिलीवर · ${d.count - d.delivered} बाकी`, `${d.delivered} delivered · ${d.count - d.delivered} pending`)} />
        <Kpi href="/dues" label={L("कुल उधार", "Total dues")} value={short(d.dues)} sub={d.overdue ? <span className="text-khata">{short(d.overdue)} {L("30+ दिन पुराना", "overdue 30+ days")}</span> : L("कोई पुराना नहीं", "Nothing overdue")} />
        <Kpi href="/stock" label={L("कम स्टॉक", "Low stock")} value={`${d.low.length}`} sub={d.low.length ? L("मंगवाना है", "Needs replenishment") : L("सब ठीक", "All good")} tone={d.low.length ? "warn" : undefined} />
      </section>

      {/* ---------- sales chart ---------- */}
      <section className="rounded-2xl bg-card p-5 ring-1 ring-line">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[17px] font-bold">{L("बिक्री", "Sales performance")}</h2>
          <span className="text-sm text-ink-3">{L("पिछले 7 दिन", "Last 7 days")} · <b className="text-ink num">{inr(d.week)}</b></span>
        </div>
        <div className="mt-4 flex h-40 items-end gap-2 sm:gap-4">
          {d.days.map((x, i) => (
            <div key={x.start} className="group flex flex-1 flex-col items-center gap-1.5" title={`${inr(x.total)} · ${x.n} ${L("बिल", "bills")}`}>
              <span className={`text-[11px] font-semibold num ${i === 6 ? "text-saffron" : "text-ink-3"}`}>{x.total ? short(x.total) : ""}</span>
              <div className={`w-full max-w-14 rounded-md transition group-hover:opacity-80 ${i === 6 ? "bg-marigold" : "bg-ink/85"}`} style={{ height: `${Math.max(4, (x.total / d.max) * 112)}px` }} />
              <span className={`text-xs ${i === 6 ? "font-bold text-ink" : "text-ink-3"}`}>{i === 6 ? L("आज", "Today") : new Date(x.start).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "short" })}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- attention + activity ---------- */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[17px] font-bold">{L("आज ध्यान देना है", "Needs your attention")}</h2>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${d.alerts.length ? "bg-khata-2 text-khata" : "bg-leaf-2 text-leaf"}`}>{d.alerts.length} {L("बातें", d.alerts.length === 1 ? "alert" : "alerts")}</span>
          </div>
          {d.alerts.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-line">
              {d.alerts.map((a) => <Alert key={a.id} a={a} canAct={can(me?.role, "approve")} />)}
            </ul>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl bg-card p-5 ring-1 ring-line">
              <Khatu state="happy" size={56} />
              <p className="text-sm text-ink-2">{L("Khatu ने सब जाँचा — कोई गड़बड़ी नहीं।", "Khatu checked everything — nothing needs you right now.")}</p>
            </div>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[17px] font-bold">{L("हाल की गतिविधि", "Recent activity")}</h2>
            <Link href="/activity" className="text-sm font-semibold text-saffron">{L("सब देखें", "View all")} →</Link>
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-line">
            {d.activity.map((x) => {
              if (x.kind === "bill") {
                const o = x.o; const r = retailerById[o.retailerId];
                const st = o.voidedAt ? { t: L("रद्द", "Cancelled"), c: "text-khata" } : o.delivery?.status === "delivered" ? { t: L("डिलीवर", "Delivered"), c: "text-leaf" } : { t: L("डिलीवरी बाकी", "Pending delivery"), c: "text-saffron" };
                return (
                  <li key={o.id}>
                    <Link href={`/invoice#${o.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper/60">
                      <span className="min-w-0">
                        <span className={`block truncate text-[15px] font-semibold ${o.voidedAt ? "line-through opacity-60" : ""}`}>{lang === "hi" ? r?.nameHi : r?.name}</span>
                        <span className="block text-xs text-ink-3">{o.invoiceNo} · <span className={st.c}>{st.t}</span>{o.source === "voice" && " · 🎤"}</span>
                      </span>
                      <b className="shrink-0 num">{inr(orderTotals(o).total)}</b>
                    </Link>
                  </li>
                );
              }
              const p = x.p; const r = retailerById[p.retailerId];
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{lang === "hi" ? r?.nameHi : r?.name}</span>
                    <span className="block text-xs text-ink-3">{L("पेमेंट", "Payment")} · {p.mode.toUpperCase()} · {p.voidedAt ? <span className="text-khata">{L("वापस", "Reversed")}</span> : p.verified ? <span className="text-leaf">{L("पक्का", "Verified")}</span> : <span className="text-saffron">{L("अपुष्ट", "Unverified")}</span>}</span>
                  </span>
                  <b className="shrink-0 text-leaf num">+ {inr(p.amount)}</b>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* ---------- business memory ---------- */}
      <Link href="/memory" className="flex items-center gap-4 rounded-2xl bg-card p-4 ring-1 ring-line hover:ring-indigo/30">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo/10 text-xl">🧠</span>
        <span className="min-w-0 flex-1">
          <b className="block">{L("Khatu की याद", "Khatu's business memory")}</b>
          <span className="block text-sm text-ink-2">
            {memoryCount ? L(`${memoryCount} शब्द याद · हर सुधार पूरी टीम के काम आता है`, `${memoryCount} terms known · every correction helps the whole team`) : L("गलत सुना? एक बार सुधारिए — Khatu हमेशा याद रखेगा", "Misheard? Correct it once — Khatu remembers for good")}
            {pendingMemory > 0 && <span className="text-saffron"> · {pendingMemory} {L("मंज़ूरी बाकी", "awaiting approval")}</span>}
          </span>
        </span>
        <Icon name="arrow" className="h-5 w-5 text-ink-3" />
      </Link>
    </div>
  );
}

function Kpi({ label, value, sub, href, tone }: { label: string; value: string; sub: React.ReactNode; href: string; tone?: "warn" }) {
  return (
    <Link href={href} className="border-line p-4 hover:bg-paper/50 [&:nth-child(odd)]:border-r lg:border-r lg:last:border-r-0 [&:nth-child(-n+2)]:border-b lg:[&:nth-child(-n+2)]:border-b-0">
      <span className="block text-[13px] font-semibold text-ink-3">{label}</span>
      <span className={`mt-1 block text-[28px] font-bold leading-none tracking-tight num ${tone === "warn" ? "text-saffron" : ""}`}>{value}</span>
      <span className="mt-1.5 block text-xs text-ink-3">{sub}</span>
    </Link>
  );
}

function Alert({ a, canAct }: { a: Exception; canAct: boolean }) {
  const { lang } = useT();
  const s = useStore();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const act = a.action;
  return (
    <li className="flex items-start gap-3 px-4 py-3.5">
      <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${a.severity === "high" ? "bg-khata-2 text-khata" : "bg-marigold-2 text-saffron"}`}><Icon name={a.icon} className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{a.title[lang]}</span>
        <span className="block text-[13px] leading-snug text-ink-2">{a.detail[lang]}</span>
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
