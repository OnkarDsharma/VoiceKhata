"use client";

import Link from "next/link";
import { Card, Icon } from "@/components/ui";
import { UpiQr } from "@/components/UpiQr";
import { hsnSummary, inr, lineTotals, orderTotals, retailerLedger } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { upiLink, whatsappText, waLink } from "@/lib/share";
import { useMaps, useStore } from "@/lib/store";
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
  const order = s.orders.find((o) => o.id === id) ?? (id ? undefined : [...s.orders].sort((a, b) => b.createdAt - a.createdAt)[0]);

  if (!order) return <Card className="mt-4 text-center">Invoice not found. <Link href="/orders" className="font-semibold text-saffron">All bills →</Link></Card>;
  const r = retailerById[order.retailerId];
  const d = s.distributor;
  const tot = orderTotals(order);
  const bal = retailerLedger(r.id, s.orders, s.payments, s.openings).balance;
  const upi = upiLink(d, tot.total, order.invoiceNo);
  const date = new Date(order.createdAt);

  return (
    <div className="space-y-3 pt-2">
      <div className="no-print grid grid-cols-2 gap-2">
        <a href={waLink(whatsappText(order, r, d, productById, bal, window.location.origin))} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1fa855] py-3 font-bold text-white">
          <Icon name="whatsapp" className="h-5 w-5" />{t("sendWhatsApp")}
        </a>
        <button onClick={() => window.print()} className="flex items-center justify-center gap-1.5 rounded-xl border border-line bg-card py-3 font-bold">
          <Icon name="print" className="h-5 w-5" />{t("print")}
        </button>
      </div>

      <article className="print-sheet rounded-2xl border border-line bg-white p-4 text-[13px] shadow-sm">
        <header className="flex items-start justify-between gap-3 border-b-2 border-ink pb-3">
          <div>
            <h1 className="text-xl font-extrabold">{d.name}</h1>
            <p className="text-ink-2">{d.address}</p>
            <p className="text-ink-2">GSTIN: <span className="font-mono">{d.gstin}</span> <span className="text-[10px] text-ink-3">(demo)</span></p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold uppercase tracking-wider text-saffron">Tax Invoice</p>
            <p className="whitespace-nowrap font-mono text-xs font-bold">{order.invoiceNo}</p>
            <p className="text-ink-2">{date.toLocaleDateString("en-IN")} {date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-3 border-b border-line py-3">
          <div>
            <p className="text-[11px] font-bold uppercase text-ink-3">Bill to</p>
            <p className="font-bold">{r.name}</p>
            <p className="text-ink-2">{r.owner}, {r.area}, Indore</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-bold uppercase text-ink-3">Place of supply</p>
            <p>Madhya Pradesh (23)</p>
            {order.source === "voice" && <p className="mt-1 inline-block rounded-full bg-marigold-2 px-2 text-[11px] font-semibold text-saffron">🎤 voice order</p>}
          </div>
        </section>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase text-ink-3">
              <th className="py-2 pr-1 font-bold">Item</th>
              <th className="px-1 font-bold">HSN</th>
              <th className="px-1 text-right font-bold">Qty</th>
              <th className="px-1 text-right font-bold">Rate</th>
              <th className="pl-1 text-right font-bold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((it, idx) => {
              const p = productById[it.productId];
              const l = lineTotals(it);
              return (
                <tr key={idx} className="border-b border-line/70 align-top">
                  <td className="py-2 pr-1"><span className="font-semibold">{p?.name}</span><span className="block text-[11px] text-ink-3">{p?.pack} · GST {it.gst}%</span></td>
                  <td className="px-1 font-mono text-[12px]">{p?.hsn}</td>
                  <td className="px-1 text-right num">{it.qty} <span className="text-ink-3">{p?.unit}</span></td>
                  <td className="px-1 text-right num">{inr(it.price, 2)}</td>
                  <td className="pl-1 text-right font-semibold num">{inr(l.taxable, 2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <section className="mt-3 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <table className="self-start text-[11px]">
            <thead><tr className="text-left text-ink-3"><th className="pr-2">HSN</th><th className="pr-2">Taxable</th><th className="pr-2">CGST</th><th>SGST</th></tr></thead>
            <tbody>
              {hsnSummary(order, productById).map((h) => (
                <tr key={`${h.hsn}-${h.gst}`} className="num"><td className="pr-2 font-mono">{h.hsn}</td><td className="pr-2">{inr(h.taxable, 2)}</td><td className="pr-2">{h.gst / 2}% {inr(h.tax / 2, 2)}</td><td>{h.gst / 2}% {inr(h.tax / 2, 2)}</td></tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto w-full max-w-60 space-y-0.5 text-right num">
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Taxable</dt><dd>{inr(tot.taxable, 2)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-2">CGST</dt><dd>{inr(tot.cgst, 2)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-2">SGST</dt><dd>{inr(tot.sgst, 2)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-2">Round off</dt><dd>{tot.roundOff.toFixed(2)}</dd></div>
            <div className="mt-1 flex justify-between gap-4 border-t-2 border-ink pt-1 text-base font-extrabold"><dt>Total</dt><dd>{inr(tot.total)}</dd></div>
          </dl>
        </section>
        <p className="mt-2 text-[11px] text-ink-2">Rupees {words(tot.total)} only</p>

        <footer className="mt-4 flex items-center gap-4 border-t border-line pt-3">
          <UpiQr link={upi} size={96} />
          <div className="text-[12px]">
            <p className="font-bold">Scan to pay by UPI</p>
            <p className="font-mono text-ink-2">{d.upi}</p>
            <p className="mt-1 text-ink-2">Total due incl. this bill: <b className="num">{inr(bal)}</b></p>
            <a href={upi} className="no-print mt-1 inline-block font-semibold text-indigo">Open UPI app →</a>
          </div>
        </footer>
      </article>
    </div>
  );
}
