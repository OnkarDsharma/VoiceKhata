"use client";

import { useState } from "react";
import { roleLabel } from "@/components/Gate";
import { Badge, Card, Icon, toast } from "@/components/ui";
import { UpiQr } from "@/components/UpiQr";
import { inr, orderTotals, startOfDay } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { can, useCurrentUser, useStore } from "@/lib/store";
import { createWorkspace, joinCode, syncNow, useIntegrations } from "@/lib/sync";
import type { Role } from "@/lib/types";

export default function TeamPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const integ = useIntegrations();
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("salesman");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [now] = useState(Date.now);

  if (!can(me?.role, "team")) return <Card className="mt-4">{L("सिर्फ़ मालिक टीम बदल सकते हैं।", "Only the owner can manage the team.")}</Card>;

  const today = startOfDay(now);
  const add = () => {
    if (!name.trim() || !/^\d{4}$/.test(pin)) return;
    s.addUser(name.trim(), role, pin);
    toast(`✓ ${name} ${L("जुड़ गए", "added")} · PIN ${pin}`);
    setName(""); setPin("");
  };
  const enableCloud = async () => {
    setBusy(true);
    try {
      const w = await createWorkspace(s.distributor.name);
      s.setWorkspace(w);
      const r = await syncNow();
      toast(r.ok ? L(`क्लाउड चालू · ${r.pushed} रिकॉर्ड भेजे`, `Cloud on · ${r.pushed} records uploaded`) : `⚠ ${r.error}`, r.ok ? "ok" : "warn");
    } catch (e) { toast(`⚠ ${e instanceof Error ? e.message : e}`, "warn"); }
    setBusy(false);
  };
  const code = s.workspace ? joinCode(s.workspace) : "";

  return (
    <div className="space-y-4 pt-2 lg:max-w-4xl">
      <h1 className="text-2xl font-extrabold">{L("टीम", "Team")}</h1>

      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        {s.users.map((u) => {
          const mine = s.orders.filter((o) => o.createdBy === u.id && o.createdAt >= today);
          const del = s.orders.filter((o) => o.delivery?.userId === u.id && o.delivery.status === "delivered" && (o.delivery.at ?? 0) >= today).length;
          const visits = s.visits.filter((v) => v.userId === u.id && v.at >= today).length;
          return (
            <li key={u.id} className={`flex items-center gap-3 rounded-2xl border border-line bg-card p-3 ${u.active ? "" : "opacity-50"}`}>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-marigold-2 font-extrabold text-saffron">{u.name[0]}</span>
              <span className="min-w-0 flex-1">
                <b className="block">{u.name} {u.id === me?.id && <Badge>{L("आप", "you")}</Badge>}</b>
                <span className="text-xs text-ink-3">
                  {roleLabel(u.role, lang)} · {L("आज", "today")}:{" "}
                  {u.role === "delivery" ? `${del} ${L("डिलीवरी", "delivered")}` : `${mine.length} ${L("ऑर्डर", "orders")} ${inr(mine.reduce((a, o) => a + orderTotals(o).total, 0))} · ${visits} ${L("विज़िट", "visits")}`}
                </span>
              </span>
              {u.id !== me?.id && (
                <button onClick={() => s.updateUser(u.id, { active: !u.active })} className="text-xs font-semibold text-ink-3 underline">{u.active ? L("हटाएँ", "disable") : L("चालू", "enable")}</button>
              )}
            </li>
          );
        })}
      </ul>

      <Card>
        <p className="mb-2 font-bold">{L("नया सदस्य", "Add a team member")}</p>
        <div className="space-y-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={L("नाम", "Name")} className="w-full rounded-lg border border-line bg-paper px-3 py-2 outline-none focus:border-marigold" />
          <div className="flex gap-2">
            {(["salesman", "delivery", "owner"] as const).map((r) => (
              <button key={r} onClick={() => setRole(r)} className={`flex-1 rounded-full border py-1.5 text-sm font-semibold ${role === r ? "border-ink bg-ink text-white" : "border-line"}`}>{roleLabel(r, lang)}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="PIN (4)" className="w-28 rounded-lg border border-line bg-paper px-3 py-2 font-mono outline-none focus:border-marigold" />
            <button disabled={!name.trim() || pin.length !== 4} onClick={add} className="flex-1 rounded-lg bg-leaf font-bold text-white disabled:opacity-40">+ {L("जोड़िए", "Add")}</button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex items-center gap-2"><Icon name="cloud" className="h-5 w-5 text-indigo" /><p className="font-bold">{L("एक से ज़्यादा फ़ोन पर चलाइए", "Use on several phones")}</p></div>
        {!s.workspace ? (
          <>
            <p className="mt-1 text-sm text-ink-2">{L("क्लाउड चालू करने पर सेल्समैन और डिलीवरी वाले अपने फ़ोन पर जुड़ सकते हैं। ऑफ़लाइन लिए ऑर्डर नेट आते ही सिंक होंगे।", "Turn on cloud sync so salesmen and delivery staff can join from their own phones. Orders taken offline sync when the network returns.")}</p>
            <button disabled={!integ.sync || busy} onClick={enableCloud} className="mt-3 w-full rounded-xl bg-indigo py-2.5 font-bold text-white disabled:opacity-40">
              {busy ? "…" : integ.sync ? L("क्लाउड चालू करें", "Turn on cloud sync") : L("सर्वर पर Supabase सेट नहीं है", "Supabase isn't configured on the server")}
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-2">{L("टीम के फ़ोन पर: VoiceKhata खोलिए → ‘टीम में जुड़िए’ → यह कोड", "On a teammate's phone: open VoiceKhata → “Join my team” → this code")}</p>
            {showCode ? (
              <div className="mt-3 flex items-center gap-3">
                <UpiQr link={code} size={110} />
                <div className="min-w-0 flex-1">
                  <code className="block break-all rounded-lg bg-paper p-2 text-xs">{code}</code>
                  <button onClick={() => { navigator.clipboard?.writeText(code); toast(L("कॉपी हो गया", "Copied")); }} className="mt-1 text-sm font-semibold text-indigo">{L("कॉपी", "Copy")}</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setShowCode(true)} className="mt-2 text-sm font-semibold text-indigo">{L("जोड़ने का कोड दिखाइए", "Show join code")} 🔒</button>
            )}
            <p className="mt-2 text-xs text-ink-3">{L("कोड पासवर्ड जैसा है — सिर्फ़ अपनी टीम को दीजिए।", "The code works like a password — share it only with your team.")}</p>
          </>
        )}
      </Card>
    </div>
  );
}
