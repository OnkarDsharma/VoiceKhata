import { daysSince, inr, lowStock, orderTotals, retailerLedger, type StockLevel } from "./domain";
import type { Opening, Order, OrderItem, Payment, Product, Retailer } from "./types";

const n = (x: number) => Math.round(x).toLocaleString("en-IN");
const q = (x: number) => String(x);

const UNIT_HI: Record<string, string> = { carton: "कार्टन", box: "डिब्बा", bag: "बैग", peti: "पेटी", crate: "क्रेट", pcs: "पीस" };

export function orderReadback(r: Retailer | undefined, items: (OrderItem & { p?: Product })[], lang: "hi" | "en") {
  const total = orderTotals({ items }).total;
  if (lang === "hi") {
    const list = items.map((i) => `${q(i.qty)} ${UNIT_HI[i.p?.unit ?? ""] ?? i.p?.unit ?? ""} ${i.p?.nameHi ?? ""}`).join(", ");
    return `${r ? r.nameHi + " के लिए" : ""} ${list}. कुल ${n(total)} रुपये, GST सहित।`;
  }
  const list = items.map((i) => `${q(i.qty)} ${i.p?.unit ?? ""} ${i.p?.name ?? ""}`).join(", ");
  return `${r ? "For " + r.name + ": " : ""}${list}. Total ${inr(total)} including GST.`;
}

interface Ctx { orders: Order[]; payments: Payment[]; openings: Opening[]; retailers: Retailer[]; products: Product[] }

export function duesReply(r: Retailer | null, ctx: Ctx, lang: "hi" | "en") {
  if (r) {
    const l = retailerLedger(r.id, ctx.orders, ctx.payments, ctx.openings);
    const d = daysSince(l.oldestUnpaidAt);
    const lp = daysSince(l.lastPaymentAt);
    if (l.balance <= 0) return lang === "hi" ? `${r.nameHi} का कुछ बाकी नहीं है। हिसाब साफ़ है।` : `${r.name} has nothing pending. All clear.`;
    return lang === "hi"
      ? `${r.nameHi} का ${n(l.balance)} रुपये बाकी है${d ? `, ${d} दिन से` : ""}।${lp != null ? ` आखिरी पेमेंट ${lp === 0 ? "आज" : lp + " दिन पहले"} आया था।` : ""}`
      : `${r.name} owes ${inr(l.balance)}${d ? `, pending ${d} days` : ""}.${lp != null ? ` Last payment ${lp === 0 ? "today" : lp + " days ago"}.` : ""}`;
  }
  const ls = ctx.retailers.map((x) => ({ x, l: retailerLedger(x.id, ctx.orders, ctx.payments, ctx.openings) })).filter((a) => a.l.balance > 0).sort((a, b) => b.l.balance - a.l.balance);
  const total = ls.reduce((s, a) => s + a.l.balance, 0);
  const top = ls.slice(0, 3);
  return lang === "hi"
    ? `कुल उधार ${n(total)} रुपये है, ${ls.length} दुकानों पर। सबसे ज़्यादा: ${top.map((a) => `${a.x.nameHi} ${n(a.l.balance)}`).join(", ")}।`
    : `Total dues ${inr(total)} across ${ls.length} shops. Highest: ${top.map((a) => `${a.x.name} ${inr(a.l.balance)}`).join(", ")}.`;
}

export function stockReply(p: Product | null, products: Product[], lang: "hi" | "en", levels?: Record<string, StockLevel>) {
  if (p) {
    const lv = levels?.[p.id];
    const avail = lv?.available ?? p.stock;
    const low = avail <= p.reorder;
    const extra = lv && lv.reserved ? (lang === "hi" ? ` (${q(lv.onHand)} गोदाम में, ${q(lv.reserved)} बिलों में बुक)` : ` (${q(lv.onHand)} in godown, ${q(lv.reserved)} booked on bills)`) : "";
    return lang === "hi"
      ? `${p.nameHi} के ${q(avail)} ${UNIT_HI[p.unit] ?? p.unit} बिक्री के लिए उपलब्ध हैं${extra}।${low ? " स्टॉक कम है, मंगवा लीजिए।" : ""}`
      : `${p.name}: ${q(avail)} ${p.unit} available${extra}.${low ? " Running low — reorder soon." : ""}`;
  }
  const low = lowStock(products, levels);
  if (!low.length) return lang === "hi" ? "सब सामान का स्टॉक ठीक है।" : "All stock levels are fine.";
  return lang === "hi"
    ? `${low.length} आइटम का स्टॉक कम है: ${low.slice(0, 4).map((x) => x.nameHi).join(", ")}।`
    : `${low.length} items are low: ${low.slice(0, 4).map((x) => x.name).join(", ")}.`;
}

export function paymentReadback(r: Retailer | undefined, amount: number, mode: string, lang: "hi" | "en", balanceAfter?: number) {
  const m = mode === "upi" ? "UPI" : mode === "cheque" ? (lang === "hi" ? "चेक" : "cheque") : lang === "hi" ? "नकद" : "cash";
  const after = balanceAfter == null ? "" : lang === "hi"
    ? (balanceAfter > 0 ? ` फिर ${n(Math.round(balanceAfter))} रुपये बाकी रहेंगे।` : " पूरा हिसाब साफ़ हो जाएगा।")
    : (balanceAfter > 0 ? ` Balance will be ${inr(balanceAfter)}.` : " That clears the account.");
  return lang === "hi" ? `${r?.nameHi ?? ""} से ${n(amount)} रुपये ${m} में जमा करूँ?${after}` : `Record ${inr(amount)} ${m} from ${r?.name ?? ""}?${after}`;
}
