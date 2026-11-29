import type { Distributor, Opening, Order, OrderItem, Payment, Product, Retailer, StockMove } from "./types";

export const DAY = 86_400_000;
export const r2 = (n: number) => Math.round(n * 100) / 100;

export function lineTotals(i: OrderItem) {
  const taxable = r2(i.qty * i.price);
  const tax = r2((taxable * i.gst) / 100);
  return { taxable, tax, total: r2(taxable + tax) };
}

/** Totals for an order. Inter-state supplies carry IGST instead of CGST + SGST. */
export function orderTotals(o: Pick<Order, "items">, interState = false) {
  let taxable = 0, tax = 0;
  for (const i of o.items) { const l = lineTotals(i); taxable += l.taxable; tax += l.tax; }
  taxable = r2(taxable); tax = r2(tax);
  const exact = r2(taxable + tax);
  const total = Math.round(exact);
  return {
    taxable, tax, total, roundOff: r2(total - exact), interState,
    cgst: interState ? 0 : r2(tax / 2), sgst: interState ? 0 : r2(tax / 2), igst: interState ? tax : 0,
  };
}

/** HSN-wise tax summary for the invoice footer */
export function hsnSummary(o: Order, products: Record<string, Product>) {
  const map = new Map<string, { hsn: string; gst: number; taxable: number; tax: number }>();
  for (const i of o.items) {
    const hsn = products[i.productId]?.hsn ?? "-";
    const key = `${hsn}-${i.gst}`;
    const l = lineTotals(i);
    const row = map.get(key) ?? { hsn, gst: i.gst, taxable: 0, tax: 0 };
    row.taxable = r2(row.taxable + l.taxable); row.tax = r2(row.tax + l.tax);
    map.set(key, row);
  }
  return [...map.values()];
}

export function fiscalYear(ts: number) {
  const d = new Date(ts);
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${String(y).slice(2)}-${String(y + 1).slice(2)}`;
}
export const invoiceNo = (ts: number, seq: number) => `VK/${fiscalYear(ts)}/${String(seq).padStart(4, "0")}`;

export interface Ledger {
  balance: number;
  billed: number;
  paid: number;
  lastPaymentAt: number | null;
  /** date of the oldest bill not yet covered by payments (FIFO) */
  oldestUnpaidAt: number | null;
}

export const live = <T extends { voidedAt?: number }>(xs: T[]) => xs.filter((x) => !x.voidedAt);

/**
 * Settle a shop's bills: payments linked to a specific bill go there first;
 * everything else clears the oldest bills (FIFO). Returns each bill's remaining due.
 */
export function openBills(rid: string, orders: Order[], payments: Payment[], openings: Opening[]) {
  const bills = [
    ...openings.filter((o) => o.retailerId === rid).map((o, i) => ({ id: `opening-${i}`, label: "Opening balance", at: o.date, amt: o.amount, due: o.amount })),
    ...live(orders).filter((o) => o.retailerId === rid).map((o) => {
      const amt = orderTotals(o).total;
      return { id: o.id, label: o.invoiceNo, at: o.createdAt, amt, due: amt };
    }),
  ].sort((a, b) => a.at - b.at);
  let pool = 0;
  for (const p of live(payments).filter((x) => x.retailerId === rid)) {
    const b = p.billId ? bills.find((x) => x.id === p.billId) : undefined;
    if (!b) { pool += p.amount; continue; }
    const take = Math.min(p.amount, b.due);
    b.due = r2(b.due - take);
    pool += p.amount - take;
  }
  for (const b of bills) {
    if (pool <= 0) break;
    const take = Math.min(pool, b.due);
    b.due = r2(b.due - take);
    pool = r2(pool - take);
  }
  return { bills, advance: r2(pool) };
}

export function retailerLedger(rid: string, orders: Order[], payments: Payment[], openings: Opening[]): Ledger {
  const { bills } = openBills(rid, orders, payments, openings);
  const pays = live(payments).filter((p) => p.retailerId === rid);
  const billed = bills.reduce((s, b) => s + b.amt, 0);
  const paid = pays.reduce((s, p) => s + p.amount, 0);
  const oldestUnpaidAt = bills.find((b) => b.due > 0.009)?.at ?? null;
  const lastPaymentAt = pays.length ? Math.max(...pays.map((p) => p.createdAt)) : null;
  return { balance: r2(billed - paid), billed: r2(billed), paid: r2(paid), lastPaymentAt, oldestUnpaidAt };
}

export const daysSince = (ts: number | null, now = Date.now()) => (ts == null ? null : Math.floor((now - ts) / DAY));

export function riskLevel(l: Ledger, now = Date.now()): "ok" | "watch" | "high" {
  const d = daysSince(l.oldestUnpaidAt, now) ?? 0;
  if (l.balance <= 0) return "ok";
  if (d > 30 || l.balance > 25000) return "high";
  if (d > 15 || l.balance > 10000) return "watch";
  return "ok";
}

export const inr = (n: number, decimals = 0) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const startOfDay = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function daySales(orders: Order[], dayStart: number) {
  const list = live(orders).filter((o) => o.createdAt >= dayStart && o.createdAt < dayStart + DAY);
  return { count: list.length, total: list.reduce((s, o) => s + orderTotals(o).total, 0) };
}

export interface StockLevel { onHand: number; reserved: number; available: number }

/**
 * Stock is derived, never overwritten: on-hand = opening + append-only moves
 * (dispatch/delivery out, failed-delivery returns, counts); reserved = confirmed
 * bills still in the godown (not yet dispatched).
 * So a confirmed order can't deduct stock twice, and offline phones can't clobber it.
 */
export function stockLevels(products: Product[], orders: Order[], moves: StockMove[] = []): Record<string, StockLevel> {
  const out: Record<string, StockLevel> = {};
  for (const p of products) out[p.id] = { onHand: p.stock, reserved: 0, available: p.stock };
  for (const m of moves) if (out[m.productId]) out[m.productId].onHand += m.delta;
  for (const o of live(orders)) {
    // dispatched or delivered bills have already left via a stock move; don't count them twice
    if (o.source === "seed" || o.delivery?.status === "delivered" || o.delivery?.status === "out") continue;
    for (const it of o.items) if (out[it.productId]) out[it.productId].reserved += it.qty;
  }
  for (const k in out) {
    const l = out[k];
    l.onHand = r2(l.onHand); l.reserved = r2(l.reserved); l.available = r2(l.onHand - l.reserved);
  }
  return out;
}

export const lowStock = (products: Product[], levels?: Record<string, StockLevel>) => {
  const av = (p: Product) => levels?.[p.id]?.available ?? p.stock;
  return products.filter((p) => av(p) <= p.reorder).sort((a, b) => av(a) / a.reorder - av(b) / b.reorder);
};

/** Where a new payment would go: the chosen bill first (if any), then oldest-first. */
export function allocatePayment(rid: string, amount: number, orders: Order[], payments: Payment[], openings: Opening[], billId?: string) {
  const open = openBills(rid, orders, payments, openings).bills.filter((b) => b.due > 0.009);
  const ordered = billId ? [...open.filter((b) => b.id === billId), ...open.filter((b) => b.id !== billId)] : open;
  let left = amount;
  const settles: { id: string; label: string; at: number; amount: number; full: boolean }[] = [];
  for (const b of ordered) {
    if (left <= 0) break;
    const take = Math.min(left, b.due);
    settles.push({ id: b.id, label: b.label, at: b.at, amount: r2(take), full: take >= b.due });
    left = r2(left - take);
  }
  return { settles, advance: left > 0 ? left : 0, open };
}

interface BriefingInput {
  distributor: Distributor;
  products: Product[];
  retailers: Retailer[];
  orders: Order[];
  payments: Payment[];
  openings: Opening[];
  stockMoves?: StockMove[];
  now?: number;
}

/** The 20-second morning briefing, in Hindi (Devanagari, for TTS) and English. */
export function briefing(s: BriefingInput) {
  const now = s.now ?? Date.now();
  const today = startOfDay(now);
  const y = daySales(s.orders, today - DAY);
  const t = daySales(s.orders, today);
  const ledgers = s.retailers.map((r) => ({ r, l: retailerLedger(r.id, s.orders, s.payments, s.openings) }));
  const totalDues = ledgers.reduce((a, x) => a + Math.max(0, x.l.balance), 0);
  const worst = ledgers.filter((x) => x.l.balance > 0).sort((a, b) => (daysSince(b.l.oldestUnpaidAt, now) ?? 0) - (daysSince(a.l.oldestUnpaidAt, now) ?? 0) || b.l.balance - a.l.balance)[0];
  const low = lowStock(s.products, stockLevels(s.products, s.orders, s.stockMoves)).slice(0, 2);
  const n = (x: number) => Math.round(x).toLocaleString("en-IN");
  const owner = s.distributor.owner;

  const hi: string[] = [`नमस्ते ${owner} जी।`];
  const hour = new Date(now).getHours();
  const en: string[] = [`${hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"} ${owner}.`];
  hi.push(`कल ${y.count} ऑर्डर आए, ${n(y.total)} रुपये की बिक्री हुई।`);
  en.push(`Yesterday: ${y.count} orders, ₹${n(y.total)} in sales.`);
  if (t.count) { hi.push(`आज अभी तक ${t.count} ऑर्डर, ${n(t.total)} रुपये।`); en.push(`Today so far: ${t.count} orders, ₹${n(t.total)}.`); }
  hi.push(`बाज़ार में कुल उधार ${n(totalDues)} रुपये है।`);
  en.push(`Total outstanding in the market: ₹${n(totalDues)}.`);
  if (worst) {
    const d = daysSince(worst.l.oldestUnpaidAt, now) ?? 0;
    hi.push(`${worst.r.nameHi} का ${n(worst.l.balance)} रुपये, ${d} दिन से बाकी है — आज फ़ोन कर लीजिए।`);
    en.push(`${worst.r.name} owes ₹${n(worst.l.balance)}, pending ${d} days — worth a call today.`);
  }
  if (low.length) {
    hi.push(`${low.map((p) => p.nameHi).join(" और ")} का स्टॉक कम है, ऑर्डर कर दीजिए।`);
    en.push(`Low stock: ${low.map((p) => p.name).join(" and ")}. Time to reorder.`);
  }
  return { hi: hi.join(" "), en: en.join(" "), stats: { yesterday: y, today: t, totalDues, worst, low } };
}
