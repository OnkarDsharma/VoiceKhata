import { inr, lineTotals, orderTotals } from "./domain";
import type { Distributor, Order, Product, Retailer } from "./types";

export function upiLink(d: Distributor, amount: number, note: string) {
  const p = new URLSearchParams({ pa: d.upi, pn: d.name, am: amount.toFixed(2), cu: "INR", tn: note });
  return `upi://pay?${p.toString()}`;
}

/** Compact payload for the retailer's view of a bill (lives in the URL hash, so no server is needed). */
export interface RetailerPayload {
  d: string; // distributor name
  u: string; // upi id
  n: string; // invoice number
  t: number; // timestamp
  r: string; // retailer name
  rh: string; // retailer hindi name
  i: [string, number, string, number][]; // name, qty, unit, line total
  x: number; // tax
  g: number; // grand total
  b: number; // balance after this bill
}

const toB64 = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64 = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

export function encodePayload(p: RetailerPayload) { return toB64(JSON.stringify(p)); }
export function decodePayload(s: string): RetailerPayload | null {
  try { return JSON.parse(fromB64(s)); } catch { return null; }
}

export function buildPayload(o: Order, r: Retailer, d: Distributor, products: Record<string, Product>, balance: number): RetailerPayload {
  const tot = orderTotals(o);
  return {
    d: d.name, u: d.upi, n: o.invoiceNo, t: o.createdAt, r: r.name, rh: r.nameHi,
    i: o.items.map((it) => [products[it.productId]?.name ?? it.productId, it.qty, products[it.productId]?.unit ?? "", lineTotals(it).total]),
    x: tot.tax, g: tot.total, b: balance,
  };
}

export function whatsappText(o: Order, r: Retailer, d: Distributor, products: Record<string, Product>, balance: number, origin: string) {
  const tot = orderTotals(o);
  const link = `${origin}/r#${encodePayload(buildPayload(o, r, d, products, balance))}`;
  const lines = [
    `🧾 *${d.name}* — Bill ${o.invoiceNo}`,
    `${r.name}, ${r.area}`,
    "",
    ...o.items.map((it) => `• ${products[it.productId]?.name} × ${it.qty} ${products[it.productId]?.unit} — ${inr(lineTotals(it).total, 2)}`),
    "",
    `GST: ${inr(tot.tax, 2)}`,
    `*Bill total: ${inr(tot.total)}*`,
    `Kul baaki (total due): *${inr(balance)}*`,
    "",
    `Bill dekhein aur UPI se pay karein 👇`,
    link,
    `UPI ID: ${d.upi}`,
    "",
    `— VoiceKhata se bheja gaya`,
  ];
  return lines.join("\n");
}

export function reminderText(r: Retailer, d: Distributor, balance: number, days: number | null) {
  return [
    `Namaste ${r.owner.split(" ")[0]} ji 🙏`,
    `${d.name} ki taraf se yaad dilana tha — aapka *${inr(balance)}* baaki hai${days ? ` (${days} din se)` : ""}.`,
    `UPI ID: ${d.upi}`,
    `Dhanyavaad!`,
  ].join("\n");
}

export const waLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
