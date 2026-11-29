"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, Icon, Sheet, toast } from "@/components/ui";
import { daysSince, inr, orderTotals, retailerLedger, riskLevel } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { duesReply } from "@/lib/replies";
import { reminderText, waLink } from "@/lib/share";
import { validateGstin } from "@/lib/gst";
import { can, useCurrentUser, useStore } from "@/lib/store";
import type { Payment } from "@/lib/types";
import { speak } from "@/lib/voice";

export default function DuesPage() {
  const { t, lang } = useT();
  const s = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(
    () => s.retailers.map((r) => ({ r, l: retailerLedger(r.id, s.orders, s.payments, s.openings) })).sort((a, b) => b.l.balance - a.l.balance),
    [s.retailers, s.orders, s.payments, s.openings],
  );
  const total = rows.reduce((a, x) => a + Math.max(0, x.l.balance), 0);
  const ctx = { orders: s.orders, payments: s.payments, openings: s.openings, retailers: s.retailers, products: s.products };

  return (
    <div className="space-y-3 pt-2">
      <Card className="ruled">
        <p className="text-sm font-semibold text-ink-3">{t("totalDues")}</p>
        <p className="text-4xl font-extrabold text-khata num">{inr(total)}</p>
        <div className="mt-3 flex gap-2">
          <button onClick={() => speak(duesReply(null, ctx, s.replyLang), s.replyLang)} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-semibold text-white">
            <Icon name="speaker" className="h-4 w-4" />{t("readAloud")}
          </button>
          <Link href="/order" className="min-h-10 inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold">
            <Icon name="mic" className="h-4 w-4" />“Sharma ka kitna baaki?”
          </Link>
        </div>
      </Card>

      <ul className="grid overflow-hidden rounded-2xl bg-card ring-1 ring-line lg:grid-cols-2 [&>li]:border-b [&>li]:border-line lg:[&>li:nth-child(odd)]:border-r">
        {rows.map(({ r, l }) => {
          const risk = riskLevel(l);
          const d = daysSince(l.oldestUnpaidAt);
          return (
            <li key={r.id}>
              <button onClick={() => setOpen(r.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper/60">
                <span className={`h-10 w-1.5 shrink-0 rounded-full ${risk === "high" ? "bg-khata" : risk === "watch" ? "bg-marigold" : "bg-leaf"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{lang === "hi" ? r.nameHi : r.name}</span>
                  <span className="block text-xs text-ink-3">{r.area}{l.balance > 0 && d != null ? ` · ${d} ${t("daysPending")}` : ""}</span>
                </span>
                <span className="text-right">
                  <span className={`block font-extrabold num ${l.balance > 0 ? "text-ink" : "text-leaf"}`}>{inr(l.balance)}</span>
                  {risk === "high" && <Badge tone="bad">{lang === "hi" ? "जोखिम" : "risk"}</Badge>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <LedgerSheet rid={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function LedgerSheet({ rid, onClose }: { rid: string | null; onClose: () => void }) {
  const { t, lang } = useT();
  const s = useStore();
  const me = useCurrentUser();
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<Payment["mode"]>("cash");
  const r = s.retailers.find((x) => x.id === rid);
  if (!r) return null;
  const l = retailerLedger(r.id, s.orders, s.payments, s.openings);
  const entries = [
    ...s.openings.filter((o) => o.retailerId === r.id).map((o) => ({ at: o.date, label: lang === "hi" ? "पिछला बाकी" : "Opening balance", debit: o.amount, credit: 0, href: undefined as string | undefined, pay: undefined as Payment | undefined, voided: false })),
    ...s.orders.filter((o) => o.retailerId === r.id).map((o) => ({ at: o.createdAt, label: `${o.source === "voice" ? "🎤 " : ""}${o.invoiceNo}`, debit: orderTotals(o).total, credit: 0, href: `/invoice#${o.id}`, pay: undefined, voided: !!o.voidedAt })),
    ...s.payments.filter((p) => p.retailerId === r.id).map((p) => ({ at: p.createdAt, label: `${p.source === "voice" ? "🎤 " : ""}${p.mode.toUpperCase()}${p.ref ? ` · ${p.ref}` : ""}`, debit: 0, credit: p.amount, href: undefined, pay: p, voided: !!p.voidedAt })),
  ].sort((a, b) => b.at - a.at);

  const save = () => {
    const amt = Number(amount);
    if (!amt) return;
    s.addPayment(r.id, amt, mode, "manual");
    setAmount("");
    toast(`✓ ${t("paymentSaved")}: ${inr(amt)}`);
  };

  return (
    <Sheet open={!!rid} onClose={onClose} title={`${t("ledger")} · ${lang === "hi" ? r.nameHi : r.name}`}>
      <div className="space-y-3 px-1">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs text-ink-3">{t("balance")}</p>
            <p className="text-3xl font-extrabold num">{inr(l.balance)}</p>
          </div>
          <a href={waLink(reminderText(r, s.distributor, l.balance, daysSince(l.oldestUnpaidAt)))} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-[#1fa855] px-3 py-2 text-sm font-semibold text-white">
            <Icon name="whatsapp" className="h-4 w-4" />{t("remind")}
          </a>
        </div>
        <div className="rounded-2xl bg-paper p-3">
          <p className="mb-2 text-sm font-bold">{t("recordPayment")}</p>
          <div className="flex gap-2">
            <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="₹" className="w-28 rounded-lg border border-line bg-card px-2 py-2 font-bold num outline-none" aria-label={t("amount")} />
            <select value={mode} onChange={(e) => setMode(e.target.value as Payment["mode"])} className="rounded-lg border border-line bg-card px-2" aria-label="Mode">
              <option value="cash">Cash</option><option value="upi">UPI</option><option value="cheque">Cheque</option>
            </select>
            <button onClick={save} className="flex-1 rounded-lg bg-leaf font-bold text-white">{t("save")}</button>
          </div>
        </div>
        <RetailerDetails key={r.id} rid={r.id} />
        <ul className="divide-y divide-line text-sm">
          {entries.map((e, i) => (
            <li key={i} className={`flex items-center justify-between gap-2 py-2 ${e.voided ? "opacity-50 line-through" : ""}`}>
              <span>
                {e.href ? <Link href={e.href} className="font-semibold text-indigo">{e.label}</Link> : <span className="font-semibold">{e.label}</span>}
                <span className="block text-xs text-ink-3">{new Date(e.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                {e.pay && !e.voided && !e.pay.verified && (
                  <span className="mt-0.5 flex items-center gap-2 no-underline">
                    <Badge tone="warn">{lang === "hi" ? "अपुष्ट" : "unverified"}</Badge>
                    {can(me?.role, "approve") && <>
                      <button onClick={() => { s.verifyPayment(e.pay!.id); toast(lang === "hi" ? "बैंक में मिला ✓" : "Verified ✓"); }} className="text-xs font-semibold text-leaf underline">{lang === "hi" ? "बैंक में मिला" : "Verify"}</button>
                      <button onClick={() => { if (confirm(lang === "hi" ? "यह पेमेंट वापस लें? रिकॉर्ड में रहेगा।" : "Reverse this payment? It stays in the log.")) s.voidPayment(e.pay!.id); }} className="text-xs font-semibold text-khata underline">{lang === "hi" ? "नहीं मिला" : "Not received"}</button>
                    </>}
                  </span>
                )}
              </span>
              <span className={`font-bold num ${e.credit ? "text-leaf" : ""}`}>{e.credit ? `− ${inr(e.credit)}` : `+ ${inr(e.debit)}`}</span>
            </li>
          ))}
        </ul>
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
    <details className="rounded-2xl border border-line p-3 text-sm">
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
