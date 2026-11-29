// Khatu's Exception Radar: continuously cross-checks orders, deliveries,
// payments and stock, and surfaces only what needs a human decision.

import { DAY, daysSince, inr, live, openBills, orderTotals, retailerLedger, startOfDay, stockLevels } from "./domain";
import type { LearnedAlias, Opening, Order, Payment, Product, Retailer, ShopRate, StockMove, User } from "./types";

export interface Exception {
  id: string;
  severity: "high" | "medium";
  icon: string;
  title: { hi: string; en: string };
  detail: { hi: string; en: string };
  href: string;
  action?: { kind: "verify"; paymentId: string } | { kind: "void"; orderId: string };
}

interface RadarInput {
  products: Product[]; retailers: Retailer[]; orders: Order[]; payments: Payment[]; openings: Opening[];
  stockMoves: StockMove[]; users: User[]; learned?: LearnedAlias[]; rates?: ShopRate[]; now?: number;
}

export function radar(s: RadarInput): Exception[] {
  const now = s.now ?? Date.now();
  const today = startOfDay(now);
  const rn = (id: string) => s.retailers.find((r) => r.id === id);
  const un = (id?: string) => s.users.find((u) => u.id === id)?.name ?? "—";
  const out: Exception[] = [];
  const orders = live(s.orders);

  // 1. Money someone said they received, not yet proven
  for (const p of live(s.payments).filter((x) => x.verified === false)) {
    const r = rn(p.retailerId);
    out.push({
      id: `unverified-${p.id}`, severity: "high", icon: "rupee", href: "/dues",
      title: { hi: "पेमेंट की पुष्टि बाकी", en: "Payment not verified" },
      detail: { hi: `${inr(p.amount)} ${p.mode.toUpperCase()} · ${r?.nameHi} · ${un(p.createdBy)} ने बोलकर दर्ज किया — बैंक में जाँचें`, en: `${inr(p.amount)} ${p.mode.toUpperCase()} · ${r?.name} · recorded by ${un(p.createdBy)} — check your bank` },
      action: { kind: "verify", paymentId: p.id },
    });
  }

  // 2. The same bill booked twice within 30 minutes
  const key = (o: Order) => `${o.retailerId}|${o.items.map((i) => `${i.productId}:${i.qty}`).sort().join(",")}`;
  const recent = orders.filter((o) => o.createdAt >= now - 2 * DAY).sort((a, b) => a.createdAt - b.createdAt);
  const seen = new Map<string, Order>();
  for (const o of recent) {
    const k = key(o);
    const first = seen.get(k);
    if (first && o.createdAt - first.createdAt < 30 * 60_000) {
      out.push({
        id: `dup-${o.id}`, severity: "high", icon: "print", href: `/invoice#${o.id}`,
        title: { hi: "एक ही बिल दो बार?", en: "Possible duplicate bill" },
        detail: { hi: `${rn(o.retailerId)?.nameHi}: ${first.invoiceNo} और ${o.invoiceNo} — ${Math.round((o.createdAt - first.createdAt) / 60000)} मिनट के अंदर, एक जैसा सामान`, en: `${rn(o.retailerId)?.name}: ${first.invoiceNo} and ${o.invoiceNo} — same items, ${Math.round((o.createdAt - first.createdAt) / 60000)} min apart` },
        action: { kind: "void", orderId: o.id },
      });
    } else seen.set(k, o);
  }

  // 3. Booked beyond what's in the godown
  const levels = stockLevels(s.products, s.orders, s.stockMoves);
  const over = s.products.filter((p) => levels[p.id]?.available < 0);
  if (over.length) out.push({
    id: "oversold", severity: "high", icon: "box", href: "/stock",
    title: { hi: "स्टॉक से ज़्यादा बुक", en: "Booked more than in stock" },
    detail: { hi: over.map((p) => `${p.nameHi} (${levels[p.id].available})`).join(", "), en: over.map((p) => `${p.name} (${levels[p.id].available})`).join(", ") },
  });

  // 4. Physical count disagreed with the books
  for (const m of s.stockMoves.filter((x) => x.reason === "count" && x.at >= now - 7 * DAY && Math.abs(x.delta) >= 5)) {
    const p = s.products.find((x) => x.id === m.productId);
    out.push({
      id: `count-${m.id}`, severity: "medium", icon: "box", href: "/stock",
      title: { hi: "गिनती में फ़र्क", en: "Stock count mismatch" },
      detail: { hi: `${p?.nameHi}: गिनती किताब से ${Math.abs(m.delta)} ${p?.unit} ${m.delta < 0 ? "कम" : "ज़्यादा"} — ${un(m.by)}, ${new Date(m.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`, en: `${p?.name}: physical count ${Math.abs(m.delta)} ${p?.unit} ${m.delta < 0 ? "lower" : "higher"} than the books — ${un(m.by)}, ${new Date(m.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` },
    });
  }

  // 5. Bills confirmed > 24 h ago, still not delivered
  const late = orders.filter((o) => o.delivery?.status !== "delivered" && now - o.createdAt > DAY);
  if (late.length) {
    const oldest = late.sort((a, b) => a.createdAt - b.createdAt)[0];
    out.push({
      id: "late-delivery", severity: "medium", icon: "truck", href: "/deliveries",
      title: { hi: "डिलीवरी बाकी", en: "Deliveries overdue" },
      detail: { hi: `${late.length} बिल 24 घंटे से ज़्यादा पुराने — सबसे पुराना ${rn(oldest.retailerId)?.nameHi} (${oldest.invoiceNo})`, en: `${late.length} bill${late.length > 1 ? "s" : ""} confirmed over 24 h ago — oldest ${rn(oldest.retailerId)?.name} (${oldest.invoiceNo})` },
    });
  }

  // 6. Delivered without proof (recorded in the app, last 3 days)
  const noProof = orders.filter((o) => o.delivery?.status === "delivered" && o.source !== "seed" && (o.delivery.at ?? 0) >= now - 3 * DAY && !o.delivery.signature && o.updatedAt && o.updatedAt >= (o.delivery.at ?? 0));
  if (noProof.length) out.push({
    id: "no-proof", severity: "medium", icon: "check", href: "/deliveries",
    title: { hi: "डिलीवरी का सबूत नहीं", en: "Delivered without proof" },
    detail: { hi: `${noProof.length} डिलीवरी बिना दुकानदार के साइन के`, en: `${noProof.length} deliver${noProof.length > 1 ? "ies" : "y"} with no retailer signature` },
  });

  // 7. Unusually large order today for that shop
  for (const o of orders.filter((x) => x.createdAt >= today)) {
    const past = orders.filter((x) => x.retailerId === o.retailerId && x.id !== o.id && x.createdAt < o.createdAt).map((x) => orderTotals(x).total).sort((a, b) => a - b);
    if (past.length < 3) continue;
    const median = past[Math.floor(past.length / 2)];
    const t = orderTotals(o).total;
    if (t > median * 3) out.push({
      id: `big-${o.id}`, severity: "medium", icon: "chart", href: `/invoice#${o.id}`,
      title: { hi: "असामान्य रूप से बड़ा ऑर्डर", en: "Unusually large order" },
      detail: { hi: `${rn(o.retailerId)?.nameHi}: ${inr(t)} — आम बिल ${inr(median)} का ${Math.round(t / median)} गुना`, en: `${rn(o.retailerId)?.name}: ${inr(t)} — ${Math.round(t / median)}× their usual ${inr(median)}` },
    });
  }

  // 8. Dues stuck over 30 days
  const stuck = s.retailers.map((r) => ({ r, l: retailerLedger(r.id, s.orders, s.payments, s.openings) }))
    .filter((x) => x.l.balance > 0 && (daysSince(x.l.oldestUnpaidAt, now) ?? 0) > 30)
    .sort((a, b) => b.l.balance - a.l.balance);
  if (stuck.length) out.push({
    id: "overdue", severity: "medium", icon: "book", href: "/dues",
    title: { hi: "30 दिन से ज़्यादा पुराना उधार", en: "Dues older than 30 days" },
    detail: { hi: `${stuck.length} दुकानें · ${stuck.slice(0, 2).map((x) => `${x.r.nameHi} ${inr(x.l.balance)}`).join(", ")}`, en: `${stuck.length} shop${stuck.length > 1 ? "s" : ""} · ${stuck.slice(0, 2).map((x) => `${x.r.name} ${inr(x.l.balance)}`).join(", ")}` },
  });

  // 9. Urgent bills still sitting in the godown
  const urgent = orders.filter((o) => o.urgent && ["pending", "failed", undefined].includes(o.delivery?.status) && now - o.createdAt > 4 * 3_600_000);
  if (urgent.length) out.push({
    id: "urgent", severity: "high", icon: "truck", href: "/deliveries",
    title: { hi: "जल्दी वाला ऑर्डर अटका", en: "Urgent order not dispatched" },
    detail: { hi: urgent.map((o) => `${rn(o.retailerId)?.nameHi} (${o.invoiceNo}, ${Math.round((now - o.createdAt) / 3_600_000)} घंटे)`).join(", "), en: urgent.map((o) => `${rn(o.retailerId)?.name} (${o.invoiceNo}, ${Math.round((now - o.createdAt) / 3_600_000)} h)`).join(", ") },
  });

  // 10. Bills made by voice but never sent to the retailer
  const unsent = orders.filter((o) => o.source === "voice" && !o.sharedAt && now - o.createdAt > 2 * 3_600_000 && now - o.createdAt < 3 * DAY);
  if (unsent.length) out.push({
    id: "unsent", severity: "medium", icon: "whatsapp", href: `/invoice#${unsent[0].id}`,
    title: { hi: "बिल दुकानदार को नहीं भेजा", en: "Bill not sent to the retailer" },
    detail: { hi: `${unsent.length} बिल WhatsApp पर नहीं गए — ${unsent.slice(0, 2).map((o) => `${rn(o.retailerId)?.nameHi} (${o.invoiceNo})`).join(", ")}`, en: `${unsent.length} bill${unsent.length > 1 ? "s" : ""} never shared — ${unsent.slice(0, 2).map((o) => `${rn(o.retailerId)?.name} (${o.invoiceNo})`).join(", ")}` },
  });

  // 11. Money received that isn't linked to any bill (more paid than billed)
  for (const r of s.retailers) {
    const { advance } = openBills(r.id, s.orders, s.payments, s.openings);
    if (advance > 0) out.push({
      id: `advance-${r.id}`, severity: "medium", icon: "rupee", href: "/dues",
      title: { hi: "पेमेंट किसी बिल से नहीं जुड़ा", en: "Payment not linked to any bill" },
      detail: { hi: `${r.nameHi}: ${inr(advance)} एडवांस — अगले बिल में लगाएँ या लौटाएँ`, en: `${r.name}: ${inr(advance)} received beyond all bills — keep as advance or refund` },
    });
  }

  // 12. Things Khatu learned from the team that need the owner's OK
  const pendingTerms = (s.learned ?? []).filter((l) => l.status === "pending").length;
  const pendingRates = (s.rates ?? []).filter((x) => x.status === "pending").length;
  if (pendingTerms + pendingRates) out.push({
    id: "memory-review", severity: "medium", icon: "bulb", href: "/memory",
    title: { hi: "Khatu की सीख — मंज़ूरी बाकी", en: "New things to approve" },
    detail: { hi: `${pendingTerms ? `${pendingTerms} नए शब्द` : ""}${pendingTerms && pendingRates ? " · " : ""}${pendingRates ? `${pendingRates} दुकान रेट` : ""} टीम ने सिखाए`, en: `${pendingTerms ? `${pendingTerms} new term${pendingTerms > 1 ? "s" : ""}` : ""}${pendingTerms && pendingRates ? " · " : ""}${pendingRates ? `${pendingRates} shop rate${pendingRates > 1 ? "s" : ""}` : ""} proposed by the team` },
  });

  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1));
}
