"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Icon, Sheet, toast } from "@/components/ui";
import { daysSince, inr, orderTotals, retailerLedger } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { duesReply } from "@/lib/replies";
import { reminderText, waLink } from "@/lib/share";
import { validateGstin } from "@/lib/gst";
import { can, useCurrentUser, useStore } from "@/lib/store";
import type { Payment } from "@/lib/types";
import { speak } from "@/lib/voice";

type Filter = "owing" | "late" | "settled";

const AGE = [
  { max: 15, bar: "bg-leaf", text: "text-leaf" },
  { max: 30, bar: "bg-marigold", text: "text-saffron" },
  { max: Infinity, bar: "bg-khata", text: "text-khata" },
] as const;
const ageBand = (d: number | null) => AGE.findIndex((a) => (d ?? 0) <= a.max);

export default function DuesPage() {
  const { t, lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("owing");
  const [q, setQ] = useState("");
  const rows = useMemo(
    () => s.retailers
      .map((r) => { const l = retailerLedger(r.id, s.orders, s.payments, s.openings); return { r, l, d: l.balance > 0 ? daysSince(l.oldestUnpaidAt) : null }; })
      .sort((a, b) => b.l.balance - a.l.balance),
    [s.retailers, s.orders, s.payments, s.openings],
  );
  const owing = rows.filter((x) => x.l.balance > 0);
  const total = owing.reduce((a, x) => a + x.l.balance, 0);
  const bands = AGE.map((_, i) => owing.filter((x) => ageBand(x.d) === i).reduce((a, x) => a + x.l.balance, 0));
  const bandLabel = [L("15 दिन तक", "Under 15 days"), L("15–30 दिन", "15–30 days"), L("30+ दिन", "30+ days")];
  const counts: Record<Filter, number> = { owing: owing.length, late: owing.filter((x) => (x.d ?? 0) > 30).length, settled: rows.length - owing.length };
  const needle = q.trim().toLowerCase();
  const list = rows
    .filter((x) => (filter === "owing" ? x.l.balance > 0 : filter === "late" ? x.l.balance > 0 && (x.d ?? 0) > 30 : x.l.balance <= 0))
    .filter((x) => !needle || [x.r.name, x.r.nameHi, x.r.area].some((v) => v?.toLowerCase().includes(needle)));
  const ctx = { orders: s.orders, payments: s.payments, openings: s.openings, retailers: s.retailers, products: s.products };
  const fLabel = { owing: L("बाकी", "Owing"), late: L("30+ दिन", "Overdue"), settled: L("चुकता", "Settled") };
  const since = (ts: number | null) => (ts == null ? "—" : new Date(ts).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short" }));

  return (
    <div className="pt-2 lg:max-w-5xl">
      {/* ---------- heading ---------- */}
      <header className="flex items-end justify-between gap-4 border-b-2 border-ink pb-3">
        <h1 className="font-display text-[34px] leading-none">{L("उधार खाता", "Dues")}</h1>
        <button onClick={() => speak(duesReply(null, ctx, s.replyLang), s.replyLang)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-card px-4 text-sm font-bold ring-1 ring-line hover:ring-ink/30">
          <Icon name="speaker" className="h-4 w-4" />{t("readAloud")}
        </button>
      </header>

      {/* ---------- total + aging ---------- */}
      <section className="mt-4 rounded-xl bg-card p-4 ring-1 ring-line sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-[38px] font-bold leading-none tracking-tight text-khata num">{inr(total)}</p>
          <p className="text-sm text-ink-3">{L(`${owing.length} दुकानों पर बाकी`, `owed by ${owing.length} shops`)}</p>
        </div>
        {total > 0 && <>
          <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-paper" aria-hidden>
            {bands.map((v, i) => v > 0 && <span key={i} className={AGE[i].bar} style={{ width: `${(v / total) * 100}%` }} />)}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
            {bands.map((v, i) => (
              <div key={i}>
                <dt className="flex items-center gap-1.5 text-ink-3"><span className={`h-2 w-2 rounded-full ${AGE[i].bar}`} />{bandLabel[i]}</dt>
                <dd className={`mt-0.5 text-[15px] font-bold num ${i === 2 && v ? "text-khata" : ""}`}>{inr(v)}</dd>
              </div>
            ))}
          </dl>
        </>}
      </section>

      {/* ---------- tools ---------- */}
      <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center">
        <label className="flex min-h-11 flex-1 items-center gap-2 rounded-xl bg-card px-3 ring-1 ring-line focus-within:ring-ink/40">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-ink-3" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("दुकान या इलाका", "Shop or area")} className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3" />
          {q && <button onClick={() => setQ("")} aria-label={L("साफ़ करें", "Clear")} className="text-ink-3"><Icon name="x" className="h-4 w-4" /></button>}
        </label>
        <div className="flex gap-1 rounded-xl bg-card p-1 ring-1 ring-line" role="tablist">
          {(Object.keys(fLabel) as Filter[]).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={`min-h-9 flex-1 rounded-lg px-3 text-[13px] font-semibold transition sm:flex-none ${filter === f ? "bg-ink text-white" : "text-ink-2 hover:bg-paper"}`}>
              {fLabel[f]} <span className={`num ${filter === f ? "text-white/60" : "text-ink-3"}`}>{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ---------- shops ---------- */}
      {list.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-display text-2xl text-ink-2">{filter === "late" ? L("कोई पुराना उधार नहीं", "Nothing overdue") : L("कुछ नहीं मिला", "Nothing here")}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-line">
          <div className="hidden grid-cols-[1fr_8rem_7rem_8rem_2.75rem] gap-4 border-b border-line bg-paper/60 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3 md:grid">
            <span>{L("दुकान", "Shop")}</span><span>{L("सबसे पुराना बिल", "Oldest unpaid")}</span><span>{L("आखिरी पेमेंट", "Last paid")}</span><span className="text-right">{L("बाकी", "Balance")}</span><span />
          </div>
          <ul className="divide-y divide-line">
            {list.map(({ r, l, d }) => {
              const band = l.balance > 0 ? AGE[ageBand(d)] : null;
              const name = lang === "hi" ? r.nameHi : r.name;
              const age = d != null ? L(`${d} दिन`, `${d} days`) : "—";
              const remind = l.balance > 0 ? waLink(reminderText(r, s.distributor, l.balance, d)) : null;
              return (
                <li key={r.id} className="flex items-center hover:bg-paper/60">
                  <button onClick={() => setOpen(r.id)} className="min-w-0 flex-1 px-4 py-3 text-left">
                    {/* mobile */}
                    <span className="flex items-center gap-3 md:hidden">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{name}</span>
                        <span className="mt-0.5 block truncate text-xs text-ink-3">{r.area}{band && <> · <span className={`font-semibold ${band.text}`}>{age}</span></>}</span>
                      </span>
                      <span className={`shrink-0 text-[15px] font-bold num ${l.balance > 0 ? "" : "text-leaf"}`}>{inr(l.balance)}</span>
                    </span>
                    {/* desktop */}
                    <span className="hidden grid-cols-[1fr_8rem_7rem_8rem] items-center gap-4 text-sm md:grid">
                      <span className="min-w-0"><span className="block truncate font-semibold">{name}</span><span className="block truncate text-xs text-ink-3">{r.area}</span></span>
                      <span className={`font-semibold num ${band?.text ?? "text-ink-3"}`}>{band ? age : "—"}</span>
                      <span className="text-ink-3 num">{since(l.lastPaymentAt)}</span>
                      <span className={`text-right text-[15px] font-bold num ${l.balance > 0 ? "" : "text-leaf"}`}>{inr(l.balance)}</span>
                    </span>
                  </button>
                  <span className="w-11 shrink-0 pr-2 md:w-[2.75rem]">
                    {remind && (
                      <a href={remind} target="_blank" rel="noreferrer" title={t("remind")} aria-label={`${t("remind")} · ${name}`}
                        className="grid h-9 w-9 place-items-center rounded-lg text-[#1a8f49] hover:bg-leaf-2">
                        <Icon name="whatsapp" className="h-[18px] w-[18px]" />
                      </a>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <LedgerSheet rid={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function LedgerSheet({ rid, onClose }: { rid: string | null; onClose: () => void }) {
  const { t, lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<Payment["mode"]>("cash");
  const r = s.retailers.find((x) => x.id === rid);
  if (!r) return null;
  const l = retailerLedger(r.id, s.orders, s.payments, s.openings);
  const entries = [
    ...s.openings.filter((o) => o.retailerId === r.id).map((o) => ({ at: o.date, label: L("पिछला बाकी", "Opening balance"), voice: false, debit: o.amount, credit: 0, href: undefined as string | undefined, pay: undefined as Payment | undefined, voided: false })),
    ...s.orders.filter((o) => o.retailerId === r.id).map((o) => ({ at: o.createdAt, label: o.invoiceNo, voice: o.source === "voice", debit: orderTotals(o).total, credit: 0, href: `/invoice#${o.id}`, pay: undefined, voided: !!o.voidedAt })),
    ...s.payments.filter((p) => p.retailerId === r.id).map((p) => ({ at: p.createdAt, label: `${p.mode.toUpperCase()}${p.ref ? ` · ${p.ref}` : ""}`, voice: p.source === "voice", debit: 0, credit: p.amount, href: undefined, pay: p, voided: !!p.voidedAt })),
  ].sort((a, b) => b.at - a.at);

  const save = () => {
    const amt = Number(amount);
    if (!amt) return;
    s.addPayment(r.id, amt, mode, "manual");
    setAmount("");
    toast(`✓ ${t("paymentSaved")}: ${inr(amt)}`);
  };
  const modes: [Payment["mode"], string][] = [["cash", L("नकद", "Cash")], ["upi", "UPI"], ["cheque", L("चेक", "Cheque")]];

  return (
    <Sheet open={!!rid} onClose={onClose} title={lang === "hi" ? r.nameHi : r.name}>
      <div className="space-y-4 px-1">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-ink-3">{t("balance")}</p>
            <p className={`text-[32px] font-bold leading-tight num ${l.balance > 0 ? "text-khata" : "text-leaf"}`}>{inr(l.balance)}</p>
            <p className="text-xs text-ink-3 num">{L("बिल", "Billed")} {inr(l.billed)} · {L("जमा", "Paid")} {inr(l.paid)}</p>
          </div>
          {l.balance > 0 && (
            <a href={waLink(reminderText(r, s.distributor, l.balance, daysSince(l.oldestUnpaidAt)))} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1a8f49] px-3 text-sm font-semibold text-white">
              <Icon name="whatsapp" className="h-4 w-4" />{t("remind")}
            </a>
          )}
        </div>

        <div className="rounded-xl bg-paper p-3">
          <p className="mb-2 text-[13px] font-semibold text-ink-2">{t("recordPayment")}</p>
          <div className="flex gap-2">
            <label className="flex min-h-11 flex-1 items-center rounded-lg bg-card px-3 ring-1 ring-line focus-within:ring-ink/40">
              <span className="text-ink-3">₹</span>
              <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => e.key === "Enter" && save()} inputMode="numeric" placeholder="0" className="w-full min-w-0 bg-transparent pl-1 text-[17px] font-bold num outline-none" aria-label={t("amount")} />
            </label>
            <button onClick={save} disabled={!Number(amount)} className="min-h-11 rounded-lg bg-leaf px-5 font-bold text-white disabled:opacity-40">{t("save")}</button>
          </div>
          <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Mode">
            {modes.map(([m, txt]) => (
              <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                className={`min-h-8 flex-1 rounded-md text-[13px] font-semibold ${mode === m ? "bg-ink text-white" : "bg-card text-ink-2 ring-1 ring-line"}`}>{txt}</button>
            ))}
          </div>
        </div>

        <RetailerDetails key={r.id} rid={r.id} />

        <div>
          <div className="grid grid-cols-[1fr_auto] border-b border-ink/70 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
            <span>{t("ledger")}</span><span>{L("नाम / जमा", "Debit / Credit")}</span>
          </div>
          <ul className="divide-y divide-line text-sm">
            {entries.map((e, i) => (
              <li key={i} className={`flex items-start justify-between gap-3 py-2.5 ${e.voided ? "opacity-50" : ""}`}>
                <span className="min-w-0">
                  <span className={`flex items-center gap-1.5 ${e.voided ? "line-through" : ""}`}>
                    {e.href ? <Link href={e.href} className="font-mono text-[13px] font-semibold text-indigo hover:underline">{e.label}</Link> : <span className="font-semibold">{e.label}</span>}
                    {e.voice && <Icon name="mic" className="h-3 w-3 text-saffron" />}
                  </span>
                  <span className="block text-xs text-ink-3">{new Date(e.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                  {e.pay && !e.voided && !e.pay.verified && (
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge tone="warn">{L("अपुष्ट", "unverified")}</Badge>
                      {can(me?.role, "approve") && <>
                        <button onClick={() => { s.verifyPayment(e.pay!.id); toast(L("बैंक में मिला ✓", "Verified ✓")); }} className="text-xs font-semibold text-leaf underline">{L("बैंक में मिला", "Verify")}</button>
                        <button onClick={() => { if (confirm(L("यह पेमेंट वापस लें? रिकॉर्ड में रहेगा।", "Reverse this payment? It stays in the log."))) s.voidPayment(e.pay!.id); }} className="text-xs font-semibold text-khata underline">{L("नहीं मिला", "Not received")}</button>
                      </>}
                    </span>
                  )}
                </span>
                <span className={`shrink-0 font-bold num ${e.credit ? "text-leaf" : ""} ${e.voided ? "line-through" : ""}`}>{e.credit ? `− ${inr(e.credit)}` : inr(e.debit)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Sheet>
  );
}

function RetailerDetails({ rid }: { rid: string }) {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const r = s.retailers.find((x) => x.id === rid)!;
  const [phone, setPhone] = useState(r.phone ?? "");
  const [gstin, setGstin] = useState(r.gstin ?? "");
  if (!can(me?.role, "settings")) return null;
  const g = gstin ? validateGstin(gstin) : null;
  const save = () => {
    if (g && !g.ok) { toast(L("GSTIN सही नहीं है", "GSTIN looks wrong"), "warn"); return; }
    s.updateRetailer(r.id, { phone: phone.replace(/\D/g, "").slice(-10) || undefined, gstin: gstin || undefined, stateCode: g?.stateCode ?? r.stateCode ?? s.distributor.stateCode });
    toast("✓");
  };
  return (
    <details className="rounded-xl p-3 text-sm ring-1 ring-line">
      <summary className="cursor-pointer font-semibold">{L("दुकान की जानकारी", "Shop details")} {r.gstin ? "· B2B" : ""}</summary>
      <div className="mt-2 grid gap-2">
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" placeholder={L("मोबाइल (WhatsApp)", "Mobile (WhatsApp)")} className="rounded-lg border border-line bg-paper px-2.5 py-2 outline-none" />
        <input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/\s/g, ""))} maxLength={15} placeholder="GSTIN" className={`rounded-lg border bg-paper px-2.5 py-2 font-mono outline-none ${g && !g.ok ? "border-khata" : "border-line"}`} />
        {g?.ok && g.stateCode !== s.distributor.stateCode && <p className="text-xs text-indigo">{L("दूसरा राज्य — बिल पर IGST लगेगा", "Other state — bills will carry IGST")}</p>}
        <button onClick={save} className="rounded-lg bg-ink py-2 font-semibold text-white">{L("सेव", "Save")}</button>
      </div>
    </details>
  );
}
