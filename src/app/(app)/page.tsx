"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, Icon, toast } from "@/components/ui";
import { briefing, DAY, daySales, daysSince, inr, lowStock, orderTotals, retailerLedger, riskLevel, startOfDay } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useMaps, useStore } from "@/lib/store";
import { speak, stopSpeaking } from "@/lib/voice";

export default function Dashboard() {
  const { t, lang } = useT();
  const s = useStore();
  const { productById, retailerById } = useMaps();
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(false);
  const [now] = useState(Date.now);

  const data = useMemo(() => {
    const today = startOfDay(now);
    const days = Array.from({ length: 7 }, (_, i) => { const d = today - (6 - i) * DAY; return { d, ...daySales(s.orders, d) }; });
    const ledgers = s.retailers.map((r) => ({ r, l: retailerLedger(r.id, s.orders, s.payments, s.openings) }));
    return {
      today: daySales(s.orders, today),
      days,
      max: Math.max(1, ...days.map((x) => x.total)),
      dues: ledgers.reduce((a, x) => a + Math.max(0, x.l.balance), 0),
      topDues: ledgers.filter((x) => x.l.balance > 0).sort((a, b) => b.l.balance - a.l.balance).slice(0, 4),
      low: lowStock(s.products),
      recent: [...s.orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
      brief: briefing({ ...s, now }),
    };
  }, [s, now]);

  const play = async () => {
    if (playing) { stopSpeaking(); setPlaying(false); return; }
    setShown(true); setPlaying(true);
    await speak(lang === "hi" ? data.brief.hi : data.brief.en, lang);
    setPlaying(false);
  };
  const hour = new Date(now).getHours();
  const greet = lang === "hi" ? (hour < 12 ? "सुप्रभात" : hour < 17 ? "नमस्ते" : "शुभ संध्या") : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-4 pt-2">
      {/* ---------- morning briefing: the opener ---------- */}
      <button onClick={play} className="relative w-full overflow-hidden rounded-3xl bg-ink p-5 text-left text-white shadow-xl">
        <span className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full bg-marigold/25" />
        <span className="pointer-events-none absolute -bottom-10 right-10 h-24 w-24 rounded-full bg-marigold/15" />
        <span className="relative block text-sm opacity-70">{greet}, {s.distributor.owner} {lang === "hi" ? "जी" : ""}</span>
        <span className="relative mt-1 flex items-center gap-3">
          <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full bg-marigold ${playing ? "animate-pulse" : ""}`}>
            <Icon name={playing ? "stop" : "play"} className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-xl font-extrabold leading-tight">{t("briefing")}</span>
            <span className="block text-sm opacity-70">{t("briefingSub")}</span>
          </span>
        </span>
        {shown && <span className="rise relative mt-3 block text-[15px] leading-relaxed opacity-90">{lang === "hi" ? data.brief.hi : data.brief.en}</span>}
      </button>

      {/* ---------- stats ---------- */}
      <div className="grid grid-cols-2 gap-3">
        <Stat label={t("todayOrders")} value={String(data.today.count)} href="/orders" />
        <Stat label={t("todaySales")} value={inr(data.today.total)} href="/orders" />
        <Stat label={t("totalDues")} value={inr(data.dues)} tone="bad" href="/dues" />
        <Stat label={t("lowStock")} value={String(data.low.length)} tone={data.low.length ? "warn" : undefined} href="/stock" />
      </div>

      {/* ---------- 7-day sales ---------- */}
      <Card>
        <p className="mb-3 text-sm font-bold">{t("last7")}</p>
        <div className="flex h-28 items-end gap-2">
          {data.days.map((d, i) => (
            <div key={d.d} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] font-semibold text-ink-3 num">{d.total ? `${Math.round(d.total / 1000)}k` : ""}</span>
              <div className={`w-full rounded-t-md ${i === 6 ? "bg-marigold" : "bg-ink/80"}`} style={{ height: `${Math.max(4, (d.total / data.max) * 80)}px` }} title={inr(d.total)} />
              <span className="text-[10px] text-ink-3">{new Date(d.d).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "narrow" })}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* ---------- teach-once memory ---------- */}
      <Card className="border-indigo/20 bg-indigo/[0.03]">
        <div className="flex items-center justify-between">
          <p className="font-bold">🧠 {t("learnedWords")}</p>
          <span className="text-2xl font-extrabold text-indigo num">{s.learned.length}</span>
        </div>
        <p className="text-sm text-ink-2">{t("learnedHint")}</p>
        {s.learned.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {s.learned.slice(0, 5).map((l) => (
              <li key={l.kind + l.phrase} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">“{l.phrase}” → <b>{l.kind === "product" ? productById[l.targetId]?.name : retailerById[l.targetId]?.name}</b></span>
                <button onClick={() => s.forget(l.kind, l.phrase)} className="shrink-0 text-xs text-ink-3 underline">{lang === "hi" ? "भूलो" : "forget"}</button>
              </li>
            ))}
          </ul>
        ) : (
          <Link href="/order" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-indigo">{lang === "hi" ? "बोलकर देखिए: “Gupta ko 2 box laal wala sabun”" : "Try: “Gupta ko 2 box laal wala sabun”"} <Icon name="arrow" className="h-4 w-4" /></Link>
        )}
      </Card>

      {/* ---------- top dues ---------- */}
      <Card>
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-bold">{t("topDues")}</p><Link href="/dues" className="text-xs font-semibold text-saffron">{t("all")} →</Link></div>
        <ul className="divide-y divide-line">
          {data.topDues.map(({ r, l }) => (
            <li key={r.id} className="flex items-center justify-between py-2">
              <span><span className="font-semibold">{lang === "hi" ? r.nameHi : r.name}</span><span className="block text-xs text-ink-3">{daysSince(l.oldestUnpaidAt)} {t("daysPending")}</span></span>
              <span className="flex items-center gap-2">{riskLevel(l) === "high" && <Badge tone="bad">!</Badge>}<b className="num">{inr(l.balance)}</b></span>
            </li>
          ))}
        </ul>
      </Card>

      {/* ---------- low stock ---------- */}
      {data.low.length > 0 && (
        <Card>
          <div className="mb-2 flex items-center justify-between"><p className="text-sm font-bold">{t("lowStock")}</p><Link href="/stock" className="text-xs font-semibold text-saffron">{t("all")} →</Link></div>
          <div className="flex flex-wrap gap-2">
            {data.low.map((p) => <Badge key={p.id} tone="bad">{lang === "hi" ? p.nameHi : p.name} · {p.stock}</Badge>)}
          </div>
        </Card>
      )}

      {/* ---------- recent orders ---------- */}
      <Card>
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-bold">{t("recentOrders")}</p><Link href="/orders" className="text-xs font-semibold text-saffron">{t("all")} →</Link></div>
        <ul className="divide-y divide-line">
          {data.recent.map((o) => (
            <li key={o.id}>
              <Link href={`/invoice#${o.id}`} className="flex items-center justify-between py-2">
                <span className="min-w-0"><span className="block truncate font-semibold">{lang === "hi" ? retailerById[o.retailerId]?.nameHi : retailerById[o.retailerId]?.name}</span><span className="text-xs text-ink-3">{o.invoiceNo} · {new Date(o.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span></span>
                <span className="flex items-center gap-2">{o.source === "voice" && <span title="voice">🎤</span>}<b className="num">{inr(orderTotals(o).total)}</b></span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Settings />
    </div>
  );
}

function Stat({ label, value, tone, href }: { label: string; value: string; tone?: "bad" | "warn"; href: string }) {
  return (
    <Link href={href} className="rounded-2xl border border-line bg-card p-3.5">
      <span className="block text-xs font-semibold text-ink-3">{label}</span>
      <span className={`block text-2xl font-extrabold num ${tone === "bad" ? "text-khata" : tone === "warn" ? "text-saffron" : ""}`}>{value}</span>
    </Link>
  );
}

function Settings() {
  const { t, lang } = useT();
  const s = useStore();
  const field = (k: "name" | "owner" | "upi" | "gstin", label: string) => (
    <label className="block text-sm">
      <span className="text-xs font-semibold text-ink-3">{label}</span>
      <input value={s.distributor[k]} onChange={(e) => s.updateDistributor({ [k]: e.target.value })} className="mt-0.5 w-full rounded-lg border border-line bg-paper px-2.5 py-2 outline-none focus:border-marigold" />
    </label>
  );
  return (
    <details className="rounded-2xl border border-line bg-card p-4">
      <summary className="flex cursor-pointer items-center gap-2 font-bold"><Icon name="gear" className="h-5 w-5" />{t("settings")}</summary>
      <div className="mt-3 space-y-2">
        {field("name", lang === "hi" ? "फ़र्म का नाम" : "Business name")}
        {field("owner", lang === "hi" ? "मालिक का नाम" : "Owner name")}
        {field("upi", "UPI ID")}
        {field("gstin", "GSTIN")}
        <label className="flex items-center gap-2 pt-1 text-sm">
          <input type="checkbox" checked={s.autoSpeak} onChange={(e) => s.setAutoSpeak(e.target.checked)} />
          {lang === "hi" ? "जवाब बोलकर सुनाएँ और “हाँ” सुनें" : "Speak replies and listen for “haan”"}
        </label>
        <button
          onClick={() => { if (confirm(lang === "hi" ? "सारा डेमो डेटा रीसेट करें?" : "Reset all demo data?")) { s.reset(); toast("✓ Reset"); } }}
          className="mt-2 w-full rounded-lg border border-khata/30 py-2 font-semibold text-khata"
        >
          {t("resetDemo")}
        </button>
      </div>
    </details>
  );
}
