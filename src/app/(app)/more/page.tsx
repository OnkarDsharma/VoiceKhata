"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { roleLabel } from "@/components/Gate";
import { Khatu } from "@/components/Khatu";
import { Card, Icon, toast } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { can, useCurrentUser, useStore } from "@/lib/store";
import { syncNow, useIntegrations, useOnline } from "@/lib/sync";

export default function MorePage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const user = useCurrentUser();
  const integ = useIntegrations();
  const online = useOnline();
  const role = user?.role;
  const [ago, setAgo] = useState("");
  useEffect(() => {
    const tick = () => setAgo(s.sync.lastPullAt ? `${Math.max(0, Math.round((Date.now() - s.sync.lastPullAt) / 60000))} min` : "—");
    tick();
    const iv = setInterval(tick, 30000);
    return () => clearInterval(iv);
  }, [s.sync.lastPullAt]);

  const items = [
    { href: "/stock", icon: "box", title: L("स्टॉक", "Stock"), sub: L("कम स्टॉक, गोदाम का माल", "Low stock, stock value"), show: true },
    { href: "/visits", icon: "map", title: L("बीट / विज़िट", "Beat & visits"), sub: L("आज किन दुकानों पर जाना है", "Today's shops and follow-ups"), show: role !== "delivery" },
    { href: "/deliveries", icon: "truck", title: L("डिलीवरी", "Deliveries"), sub: L("माल पहुँचाना, कैश, साइन", "Deliver, collect cash, signature"), show: role !== "salesman" },
    { href: "/import", icon: "upload", title: L("इम्पोर्ट", "Import"), sub: "Excel · CSV · Tally · " + L("फ़ोटो", "photo"), show: can(role, "import") },
    { href: "/team", icon: "users", title: L("टीम और सिंक", "Team & sync"), sub: L("सेल्समैन, डिलीवरी, क्लाउड", "Salesmen, delivery, cloud"), show: can(role, "team") },
    { href: "/metrics", icon: "chart", title: L("पायलट मीट्रिक्स", "Pilot metrics"), sub: L("आवाज़ से ऑर्डर %, बिल में समय", "Voice share, order→invoice time"), show: can(role, "metrics") },
    { href: "/memory", icon: "bulb", title: L("कारोबार की याद", "Business memory"), sub: L("सीखे शब्द, मंज़ूरी, दुकानों की आदतें", "Learned terms, approvals, shop habits"), show: true },
    { href: "/activity", icon: "book", title: L("गतिविधि का रिकॉर्ड", "Activity log"), sub: L("किसने क्या किया, कब", "Who did what, when"), show: can(role, "metrics") },
    { href: "/mascot", icon: "smile", title: "Khatu", sub: L("हमारा साथी", "Meet the mascot"), show: true },
  ].filter((i) => i.show);

  return (
    <div className="space-y-4 pt-2 lg:max-w-4xl">
      <Card className="flex items-center gap-3">
        <Khatu state="idle" size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-extrabold">{user?.name}</p>
          <p className="text-sm text-ink-3">{user && roleLabel(user.role, lang)} · {s.distributor.name}</p>
        </div>
        {s.mode !== "demo" && <button onClick={() => s.logout()} className="flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-sm font-semibold"><Icon name="lock" className="h-4 w-4" />{L("बदलें", "Switch")}</button>}
      </Card>

      {/* demo shop: switch person with one tap — no PIN */}
      {s.mode === "demo" && (
        <Card>
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-3">{L("डेमो में किसकी तरह देखें", "Try the demo as")}</p>
          <div className="grid grid-cols-3 gap-2">
            {s.users.filter((u) => u.active).map((u) => {
              const me = u.id === user?.id;
              return (
                <button key={u.id} disabled={me} onClick={() => { s.demoSwitch(u.id); toast(L(`अब ${u.name} (${roleLabel(u.role, lang)})`, `Now using as ${u.name} (${roleLabel(u.role, lang)})`)); }}
                  aria-pressed={me}
                  className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-center ring-1 transition ${me ? "bg-ink text-white ring-ink" : "bg-paper/60 ring-line hover:ring-marigold"}`}>
                  <span className={`grid h-9 w-9 place-items-center rounded-full font-extrabold ${me ? "bg-white/15 text-white" : "bg-marigold-2 text-saffron"}`}>{u.name[0]}</span>
                  <b className="text-sm leading-tight">{u.name}</b>
                  <span className={`text-[11px] ${me ? "text-white/70" : "text-ink-3"}`}>{roleLabel(u.role, lang)}</span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      <Card>
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 place-items-center rounded-full ${!online ? "bg-khata-2 text-khata" : s.workspace ? "bg-leaf-2 text-leaf" : "bg-paper text-ink-3"}`}><Icon name="cloud" /></span>
          <div className="flex-1 text-sm">
            <b className="block">{!online ? L("ऑफ़लाइन", "Offline") : s.workspace ? L("क्लाउड सिंक चालू", "Cloud sync on") : L("सिर्फ़ इस फ़ोन पर", "Saved on this phone only")}</b>
            <span className="text-ink-3">
              {!online ? L("ऑर्डर फ़ोन में सेव हो रहे हैं, नेट आते ही भेज देंगे", "Orders are saved here and will sync when you're back online")
                : s.workspace ? `${L("आखिरी सिंक", "Last sync")}: ${ago}${s.sync.lastError ? ` · ⚠ ${s.sync.lastError}` : ""}`
                  : integ.sync ? L("टीम में ‘क्लाउड चालू करें’ दबाइए", "Turn it on under Team") : L("सर्वर पर क्लाउड सेट नहीं है", "Cloud isn't configured on this server")}
            </span>
          </div>
          {s.workspace && <button disabled={s.sync.busy || !online} onClick={async () => { const r = await syncNow(); toast(r.ok ? `↑${r.pushed} ↓${r.pulled}` : `⚠ ${r.error}`, r.ok ? "ok" : "warn"); }} className="rounded-full bg-ink px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{s.sync.busy ? "…" : L("सिंक", "Sync")}</button>}
        </div>
      </Card>

      <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="flex items-center gap-3 px-4 py-3">
              <Icon name={i.icon} className="h-6 w-6 text-saffron" />
              <span className="flex-1"><b className="block">{i.title}</b><span className="text-xs text-ink-3">{i.sub}</span></span>
              <Icon name="arrow" className="h-4 w-4 text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>

      <Settings />
    </div>
  );
}

function Settings() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const user = useCurrentUser();
  const integ = useIntegrations();
  const stt = s.sttAuto && integ.stt ? "cloud" : s.sttEngine;
  const owner = can(user?.role, "settings");
  const router = useRouter();
  const field = (k: "name" | "owner" | "upi" | "address" | "city" | "pin", label: string) => (
    <label className="block text-sm">
      <span className="text-xs font-semibold text-ink-3">{label}</span>
      <input disabled={!owner} value={s.distributor[k]} onChange={(e) => s.updateDistributor({ [k]: e.target.value })} className="mt-0.5 w-full rounded-lg border border-line bg-paper px-2.5 py-2 outline-none focus:border-marigold disabled:opacity-60" />
    </label>
  );
  return (
    <details className="rounded-2xl border border-line bg-card p-4">
      <summary className="flex cursor-pointer items-center gap-2 font-bold"><Icon name="gear" className="h-5 w-5" />{L("सेटिंग्स", "Settings")}</summary>
      <div className="mt-3 space-y-2">
        {field("name", L("फ़र्म का नाम", "Business name"))}
        {field("owner", L("मालिक का नाम", "Owner name"))}
        {field("upi", "UPI ID")}
        {field("address", L("पता", "Address"))}
        <div className="grid grid-cols-2 gap-2">{field("city", L("शहर", "City"))}{field("pin", "PIN code")}</div>
        <p className="text-xs text-ink-3">GSTIN: <span className="font-mono">{s.distributor.gstin}</span> · {L("राज्य", "State")} {s.distributor.stateCode}</p>
        <div className="pt-1">
          <p className="text-xs font-semibold text-ink-3">{L("आवाज़ पहचान", "Speech recognition")}</p>
          <div className="mt-1 flex flex-wrap gap-2 text-sm font-semibold">
            <button onClick={() => s.chooseSttEngine("browser")} className={`rounded-full border px-3 py-1 ${stt === "browser" ? "border-ink bg-ink text-white" : "border-line"}`}>{L("ब्राउज़र (मुफ़्त)", "Browser (free)")}</button>
            <button onClick={() => s.chooseSttEngine("local")} className={`rounded-full border px-3 py-1 ${stt === "local" ? "border-ink bg-ink text-white" : "border-line"}`}>{L("डिवाइस पर (मुफ़्त)", "On-device (free)")}</button>
            <button disabled={!integ.stt} onClick={() => s.chooseSttEngine("cloud")} className={`rounded-full border px-3 py-1 disabled:opacity-40 ${stt === "cloud" ? "border-ink bg-ink text-white" : "border-line"}`}>{integ.sttProvider === "gemini" ? "Gemini AI" : "Cloud AI"} {integ.stt ? "" : "(off)"}</button>
          </div>
        </div>
        <div className="pt-1">
          <p className="text-xs font-semibold text-ink-3">{L("Khatu किस भाषा में बोले", "Khatu speaks in")}</p>
          <div className="mt-1 flex gap-2 text-sm font-semibold">
            {(["hi", "en"] as const).map((l) => (
              <button key={l} onClick={() => s.setReplyLang(l)} className={`rounded-full border px-3 py-1 ${s.replyLang === l ? "border-ink bg-ink text-white" : "border-line"}`}>{l === "hi" ? "हिंदी" : "English"}</button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 pt-1 text-sm">
          <input type="checkbox" checked={s.autoSpeak} onChange={(e) => s.setAutoSpeak(e.target.checked)} />
          {L("जवाब बोलकर सुनाएँ और “हाँ” सुनें", "Speak replies and listen for “haan”")}
        </label>
        <div className="grid grid-cols-2 gap-1 pt-2 text-xs text-ink-3">
          {(["sync", "stt", "whatsapp", "payments"] as const).map((k) => (
            <span key={k}>{integ[k] ? "🟢" : "⚪"} {{ sync: "Cloud sync", stt: integ.sttProvider === "gemini" ? "Gemini STT" : "Sarvam STT", whatsapp: "WhatsApp API", payments: "Razorpay" }[k]}</span>
          ))}
        </div>
        {owner && (
          <button
            onClick={() => { if (confirm(L("सारा डेटा इस फ़ोन से हटाकर फिर से शुरू करें?", "Erase all data on this phone and start over?"))) { s.reset(); router.replace("/welcome"); } }}
            className="mt-2 w-full rounded-lg border border-khata/30 py-2 font-semibold text-khata"
          >
            {s.mode === "demo" ? L("डेमो रीसेट / नया शुरू", "Reset demo / start over") : L("इस फ़ोन से सब हटाएँ", "Erase this phone")}
          </button>
        )}
      </div>
    </details>
  );
}
