"use client";

import Link from "next/link";
import { Card, Icon } from "@/components/ui";
import { UpiQr } from "@/components/UpiQr";
import { hsnSummary, inr, lineTotals, orderTotals, retailerLedger } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { eInvoiceJson, isInterState, STATES } from "@/lib/gst";
import { upiLink, whatsappText, waLink } from "@/lib/share";
import { useIntegrations } from "@/lib/sync";
import { useRef, useState } from "react";
import { canSharePdf, downloadFile, invoicePdf } from "@/lib/invoicePdf";
import { toast } from "@/components/ui";
import { can, useCurrentUser, useMaps, useStore } from "@/lib/store";
import { useHash } from "@/lib/useHash";

const words = (n: number) => {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]} ${a[x % 10]}`.trim());
  const three = (x: number) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred ${two(x % 100)}`.trim() : two(x));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const cr = Math.floor(n / 1e7), lk = Math.floor((n % 1e7) / 1e5), th = Math.floor((n % 1e5) / 1000), rest = n % 1000;
  if (cr) parts.push(`${two(cr)} Crore`);
  if (lk) parts.push(`${two(lk)} Lakh`);
  if (th) parts.push(`${two(th)} Thousand`);
  if (rest) parts.push(three(rest));
  return parts.join(" ");
};

export default function InvoicePage() {
  const id = useHash();
  const { t } = useT();
  const s = useStore();
  const { productById, retailerById } = useMaps();
  const integ = useIntegrations();
  const me = useCurrentUser();
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const [shareable] = useState(canSharePdf);
  const order = s.orders.find((o) => o.id === id) ?? (id ? undefined : [...s.orders].sort((a, b) => b.createdAt - a.createdAt)[0]);

  if (!order) return <Card className="mt-4 text-center">Invoice not found. <Link href="/orders" className="font-semibold text-saffron">All bills →</Link></Card>;
  const r = retailerById[order.retailerId];
  const d = s.distributor;
  const inter = isInterState(d, r);
  const tot = orderTotals(order, inter);
  const bal = retailerLedger(r.id, s.orders, s.payments, s.openings).balance;
  const upi = upiLink(d, tot.total, order.invoiceNo);
  const date = new Date(order.createdAt);
  const L = (hi: string, en: string) => (s.lang === "hi" ? hi : en);
  const pos = r.stateCode ?? d.stateCode;
  const wa = whatsappText(order, r, d, productById, bal, window.location.origin) + (payUrl ? `\n\nPay online: ${payUrl}` : "");

  const downloadEinvoice = () => {
    const blob = new Blob([JSON.stringify([eInvoiceJson(order, r, d, productById)], null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `${order.invoiceNo.replace(/\//g, "-")}-einvoice.json`; a.click();
  };
  const makeLink = async () => {
    if (!s.workspace) { toast(L("पहले टीम → क्लाउड चालू करें", "Turn on cloud sync under Team first"), "warn"); return; }
    setBusy("link");
    const res = await fetch("/api/payments/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: tot.total, invoiceNo: order.invoiceNo, retailerId: r.id, retailerName: r.name, phone: r.phone, workspaceId: s.workspace.id, secret: s.workspace.secret }) });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (res.ok && json.url) { setPayUrl(json.url); toast(L("पेमेंट लिंक बन गया", "Payment link created")); } else toast(`⚠ ${json.error ?? res.status}`, "warn");
  };
  const makePdf = async (mode: "download" | "share") => {
    if (!sheetRef.current) return;
    setBusy(mode);
    try {
      const file = await invoicePdf(sheetRef.current, `${order.invoiceNo.replace(/\//g, "-")}-${r.name.replace(/[^\w]+/g, "-")}.pdf`);
      if (mode === "share") {
        try {
          await navigator.share({ files: [file], title: `${d.name} · ${order.invoiceNo}`, text: L(`${r.name} का बिल — ${inr(tot.total)}`, `Bill for ${r.name} — ${inr(tot.total)}`) });
          s.markShared(order.id);
        } catch (e) {
          if ((e as Error).name !== "AbortError") downloadFile(file);
        }
      } else {
        downloadFile(file);
        toast(L("PDF डाउनलोड हो गया", "PDF downloaded"));
      }
    } catch {
      toast(L("PDF नहीं बन पाया — प्रिंट → PDF के रूप में सेव करें", "Couldn't make the PDF — use Print → Save as PDF"), "warn");
    } finally {
      setBusy(null);
    }
  };
  const sendBusiness = async () => {
    if (!s.workspace || !r.phone) return;
    setBusy("wa");
    const res = await fetch("/api/whatsapp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: r.phone, text: wa, workspaceId: s.workspace.id, secret: s.workspace.secret }) });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    toast(res.ok ? L("WhatsApp पर भेज दिया", "Sent on WhatsApp") : `⚠ ${json.error ?? res.status}`, res.ok ? "ok" : "warn");
  };

  return (
    <div className="space-y-3 pt-2 lg:mx-auto lg:max-w-3xl">
      <div className="no-print grid grid-cols-2 gap-2">
        <a href={waLink(wa)} onClick={() => s.markShared(order.id)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1fa855] py-3 font-bold text-white">
          <Icon name="whatsapp" className="h-5 w-5" />{t("sendWhatsApp")}
        </a>
        <button onClick={() => window.print()} className="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-card py-3 font-bold">
          <Icon name="print" className="h-5 w-5" />{t("print")}
        </button>
        <button disabled={busy === "download"} onClick={() => makePdf("download")} className={`${shareable ? "" : "col-span-2 "}flex items-center justify-center gap-1.5 rounded-xl border border-line bg-card py-2.5 text-sm font-bold`}>
          <Icon name="download" className="h-4 w-4" />{busy === "download" ? L("बन रहा है…", "Making PDF…") : L("PDF डाउनलोड", "Download PDF")}
        </button>
        {shareable && (
          <button disabled={busy === "share"} onClick={() => makePdf("share")} className="flex items-center justify-center gap-1.5 rounded-xl border border-[#1fa855]/40 bg-card py-2.5 text-sm font-bold text-[#167a3e]">
            <Icon name="send" className="h-4 w-4" />{busy === "share" ? L("बन रहा है…", "Making PDF…") : L("PDF भेजें", "Share PDF")}
          </button>
        )}
        {integ.payments && (
          payUrl
            ? <a href={payUrl} target="_blank" rel="noreferrer" className="col-span-2 truncate rounded-xl border border-indigo/30 bg-indigo/5 px-3 py-2.5 text-center text-sm font-semibold text-indigo">{payUrl}</a>
            : <button disabled={busy === "link"} onClick={makeLink} className="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-card py-2.5 text-sm font-bold"><Icon name="link" className="h-4 w-4" />{busy === "link" ? "…" : L("पेमेंट लिंक", "Payment link")}</button>
        )}
        {integ.whatsapp && r.phone && s.workspace && (
          <button disabled={busy === "wa"} onClick={sendBusiness} className="flex items-center justify-center gap-1.5 rounded-xl border border-[#1fa855]/40 bg-card py-2.5 text-sm font-bold text-[#167a3e]"><Icon name="send" className="h-4 w-4" />{busy === "wa" ? "…" : `WhatsApp API → ${r.phone.slice(-4)}`}</button>
        )}
        {!order.voidedAt && order.delivery?.status !== "delivered" && can(me?.role, "void") && (
          <button onClick={() => { const why = prompt(L("रद्द करने का कारण?", "Reason for cancelling?"), L("गलत ऑर्डर", "Wrong order")); if (why && s.voidOrder(order.id, why)) toast(L("बिल रद्द — रिकॉर्ड में रहेगा", "Bill cancelled — kept in the log"), "warn"); }} className="col-span-2 rounded-xl border border-khata/30 py-2.5 text-sm font-bold text-khata">
            {L("बिल रद्द करें", "Cancel bill")}
          </button>
        )}
        {r.gstin && (
          <button onClick={downloadEinvoice} className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-line bg-card py-2.5 text-sm font-bold"><Icon name="download" className="h-4 w-4" />{L("e-Invoice JSON तैयार करें (IRP पर अपलोड के लिए — IRN अभी नहीं)", "Prepare e-invoice JSON (for IRP upload — not yet registered, no IRN)")}</button>
        )}
      </div>

      {order.voidedAt && (
        <div className="rounded-2xl border border-khata/30 bg-khata-2 px-4 py-3 text-sm text-khata">
          <b>{L("यह बिल रद्द है", "This bill is cancelled")}</b> · {new Date(order.voidedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {order.voidReason}
          <span className="block text-xs">{L("रिकॉर्ड के लिए रखा गया है; उधार और स्टॉक में नहीं गिना जाता।", "Kept for the record; not counted in dues or stock.")}</span>
        </div>
      )}
      <article ref={sheetRef} className="print-sheet rounded-2xl border border-line bg-white p-4 text-sm leading-snug shadow-sm sm:text-[13px]">
        <header className="flex items-start justify-between gap-3 border-b-2 border-ink pb-3">
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold leading-tight">{d.name}</h1>
            <p className="text-ink-2">{d.address}</p>
            <p className="text-ink-2">{d.city} {d.pin}</p>
            <p className="text-ink-2">GSTIN: <span className="font-mono">{d.gstin}</span>{s.mode === "demo" && <span className="text-[10px] text-ink-3"> (demo)</span>}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs font-bold uppercase tracking-wider text-saffron">Tax Invoice</p>
            <p className="whitespace-nowrap font-mono text-xs font-bold">{order.invoiceNo}</p>
            <p className="mt-0.5 whitespace-nowrap text-ink-2">{date.toLocaleDateString("en-IN")}</p>
            <p className="whitespace-nowrap text-xs text-ink-3">{date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        </header>

        <section className="grid grid-cols-[1fr_auto] gap-4 border-b border-line py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase text-ink-3">Bill to</p>
            <p className="font-bold">{r.name}</p>
            <p className="text-ink-2">{r.owner}, {r.area}, {d.city}</p>
            {r.gstin ? <p className="text-ink-2">GSTIN: <span className="font-mono">{r.gstin}</span></p> : <p className="text-[11px] text-ink-3">{L("अपंजीकृत (B2C)", "Unregistered (B2C)")}</p>}
          </div>
          <div className="text-right">
            <p className="text-[11px] font-bold uppercase text-ink-3">Place of supply</p>
            <p>{STATES[pos] ?? pos} ({pos})</p>
            {inter && <p className="text-[11px] font-semibold text-indigo">Inter-state · IGST</p>}
            {order.source === "voice" && <p className="mt-1 inline-block rounded-full bg-marigold-2 px-2 text-[11px] font-semibold text-saffron">🎤 voice order</p>}
          </div>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase text-ink-3">
              <th className="py-2 pr-2 font-bold">Item</th>
              <th className="hidden px-2 font-bold sm:table-cell">HSN</th>
              <th className="px-2 text-right font-bold">Qty</th>
              <th className="px-2 text-right font-bold">Rate</th>
              <th className="pl-2 text-right font-bold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((it, idx) => {
              const p = productById[it.productId];
              const l = lineTotals(it);
              return (
                <tr key={idx} className="border-b border-line/70 align-top">
                  <td className="py-2.5 pr-2"><span className="font-semibold">{p?.name}</span><span className="mt-0.5 block text-xs text-ink-3">{p?.pack} · GST {it.gst}%<span className="sm:hidden"> · HSN <span className="font-mono">{p?.hsn}</span></span></span></td>
                  <td className="hidden px-2 py-2.5 font-mono text-[12px] sm:table-cell">{p?.hsn}</td>
                  <td className="px-2 py-2.5 text-right num"><span className="whitespace-nowrap">{it.qty}</span><span className="block text-xs text-ink-3">{p?.unit}</span></td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right num">{inr(it.price, 2)}</td>
                  <td className="whitespace-nowrap py-2.5 pl-2 text-right font-semibold num">{inr(l.taxable, 2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <section className="mt-3 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <table className="self-start text-xs">
            <thead><tr className="text-left text-ink-3"><th className="pr-2">HSN</th><th className="pr-2">Taxable</th>{inter ? <th>IGST</th> : <><th className="pr-2">CGST</th><th>SGST</th></>}</tr></thead>
            <tbody>
              {hsnSummary(order, productById).map((h) => (
                <tr key={`${h.hsn}-${h.gst}`} className="num"><td className="pr-2 font-mono">{h.hsn}</td><td className="pr-2">{inr(h.taxable, 2)}</td>{inter ? <td>{h.gst}% {inr(h.tax, 2)}</td> : <><td className="pr-2">{h.gst / 2}% {inr(h.tax / 2, 2)}</td><td>{h.gst / 2}% {inr(h.tax / 2, 2)}</td></>}</tr>
              ))}
            </tbody>
          </table>
          <dl className="w-full space-y-1 text-right num sm:ml-auto sm:max-w-60">
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Taxable</dt><dd>{inr(tot.taxable, 2)}</dd></div>
            {inter ? (
              <div className="flex justify-between gap-4"><dt className="text-ink-2">IGST</dt><dd>{inr(tot.igst, 2)}</dd></div>
            ) : (
              <>
                <div className="flex justify-between gap-4"><dt className="text-ink-2">CGST</dt><dd>{inr(tot.cgst, 2)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-ink-2">SGST</dt><dd>{inr(tot.sgst, 2)}</dd></div>
              </>
            )}
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Round off</dt><dd>{tot.roundOff.toFixed(2)}</dd></div>
            <div className="mt-1 flex justify-between gap-4 border-t-2 border-ink pt-1 text-base font-extrabold"><dt>Total</dt><dd>{inr(tot.total)}</dd></div>
          </dl>
        </section>
        <p className="mt-3 text-xs text-ink-2">Rupees {words(tot.total)} only</p>

        <footer className="mt-4 flex items-center gap-4 border-t border-line pt-3">
          <div className="shrink-0"><UpiQr link={upi} size={96} /></div>
          <div className="min-w-0 text-[13px]">
            <p className="font-bold">Scan to pay by UPI</p>
            <p className="break-all font-mono text-ink-2">{d.upi}</p>
            <p className="mt-1 text-ink-2">Total due incl. this bill: <b className="num">{inr(bal)}</b></p>
            <a href={upi} className="no-print mt-1 inline-block font-semibold text-indigo">Open UPI app →</a>
          </div>
        </footer>
      </article>
    </div>
  );
}
