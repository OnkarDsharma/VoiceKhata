// Transaction Intelligence: turns parsed commands into a reviewable plan that
// explains *why* each match was made, converts units using the catalogue, uses
// each shop's buying history, asks instead of guessing, and validates the whole
// transaction (stock, credit, duplicates, payment allocation) before anything
// is written. Pure functions — no UI, no storage — so it is testable.

import { allocatePayment, daysSince, inr, live, orderTotals, retailerLedger, stockLevels } from "../domain";
import type { LearnedAlias, Opening, Order, Payment, Product, Retailer, ShopRate, StockMove, User } from "../types";
import type { MatchResult } from "./match";
import type { Command, ParsedItem } from "./parse";

export type L10n = { hi: string; en: string };
export type Tone = "ok" | "warn" | "bad" | "info";
export interface Reason { tone: Tone; text: L10n }

export interface ItemPlan {
  phrase: string;
  productId: string | null;
  qty: number;
  source: "learned" | "fuzzy" | "none" | "manual" | "history" | "repeat";
  confidence: number;
  alternatives: string[];
  /** When Khatu isn't sure it asks: the user taps (or says) one of these */
  ask?: string[];
  /** negotiated shop price, when one is approved */
  price?: number;
  reasons: Reason[];
}

export interface Ctx {
  products: Product[];
  retailers: Retailer[];
  orders: Order[];
  payments: Payment[];
  openings: Opening[];
  stockMoves: StockMove[];
  learned: LearnedAlias[];
  users: User[];
  /** approved shop rates */
  rates?: ShopRate[];
  /** learned unit words in force for this user */
  units?: { key: string; productId: string; value: number }[];
  now?: number;
}

const PIECE_UNITS = new Set(["packet", "packets", "pkt", "pack", "piece", "pieces", "pcs", "nag", "unit", "units"]);
const CASE_UNITS = new Set(["carton", "cartons", "cartoon", "karton", "peti", "petti", "box", "boxes", "baksa", "dabba", "dibba", "dibbe", "dabbe", "case", "cases", "crate", "crates", "bag", "bags", "bori", "bora", "katta"]);
const packCount = (p: Product) => Number(p.pack.match(/^(\d+)\s*[×x]/i)?.[1] ?? 0);
const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** How often a shop has bought each product (from live bills). */
function history(rid: string | null, orders: Order[]) {
  const counts = new Map<string, number>();
  const bills = live(orders).filter((o) => o.retailerId === rid);
  for (const o of bills) for (const it of o.items) counts.set(it.productId, (counts.get(it.productId) ?? 0) + 1);
  return { counts, bills: bills.length };
}

export function planItems(items: ParsedItem[], rid: string | null, ctx: Ctx, userId: string | null): ItemPlan[] {
  const pm = Object.fromEntries(ctx.products.map((p) => [p.id, p]));
  const r = ctx.retailers.find((x) => x.id === rid);
  const hist = history(rid, ctx.orders);
  const userName = (id?: string) => ctx.users.find((u) => u.id === id)?.name ?? "team";

  return items.map((i): ItemPlan => {
    const reasons: Reason[] = [];
    let productId = i.productId;
    let source: ItemPlan["source"] = i.match.source;
    let ask: string[] | undefined;
    const alts = i.match.alternatives;
    const altConf = i.match.altConfidence ?? [];

    if (i.match.source === "learned") {
      const mem = ctx.learned.find((l) => l.kind === "product" && l.targetId === productId && i.phrase && l.status !== "revoked" && i.phrase.replace(/\s+/g, " ").includes(l.phrase.split(" ")[0]));
      reasons.push(mem?.status === "pending" && mem.by === userId
        ? { tone: "info", text: { hi: `आपका सिखाया शब्द “${i.phrase}” (मालिक की मंज़ूरी बाकी)`, en: `Your taught term “${i.phrase}” (awaiting owner approval)` } }
        : { tone: "ok", text: { hi: `सीखा हुआ शब्द “${i.phrase}”${mem ? ` — ${userName(mem.reviewedBy ?? mem.by)} ने ${fmtDate(mem.reviewedAt ?? mem.at)} को मंज़ूर किया` : ""}`, en: `Learned term “${i.phrase}”${mem ? ` — approved by ${userName(mem.reviewedBy ?? mem.by)} on ${fmtDate(mem.reviewedAt ?? mem.at)}` : ""}` } });
    } else if (productId) {
      // Close call between candidates? Let this shop's history decide, otherwise ask.
      const close = alts.filter((a, k) => (altConf[k] ?? 0) >= i.match.confidence - 0.1);
      if (close.length) {
        const cands = [productId, ...close];
        const ranked = cands.map((id) => ({ id, n: hist.counts.get(id) ?? 0 })).sort((a, b) => b.n - a.n);
        // history may break a tie between *good* matches (e.g. two Parle-G sizes), never rescue a weak one
        if (i.match.confidence >= 0.7 && ranked[0].n > 0 && ranked[0].n > (ranked[1]?.n ?? 0)) {
          productId = ranked[0].id;
          source = "history";
          reasons.push({ tone: "ok", text: {
            hi: `${r?.nameHi ?? "यह दुकान"} आमतौर पर ${pm[productId]?.nameHi} लेते हैं (${ranked[0].n}/${hist.bills} बिल)`,
            en: `${r?.name ?? "This shop"} usually takes ${pm[productId]?.name} (${ranked[0].n} of ${hist.bills} bills)`,
          } });
        } else {
          ask = [...new Set([...cands, ...alts])].slice(0, 4);
          productId = null;
          reasons.push({ tone: "warn", text: { hi: `“${i.phrase}” कई सामान से मिलता है — कौनसा?`, en: `“${i.phrase}” matches more than one product — which one?` } });
        }
      } else {
        reasons.push(i.match.confidence >= 0.7
          ? { tone: "ok", text: { hi: `नाम से मिला (${Math.round(i.match.confidence * 100)}%)`, en: `Name match (${Math.round(i.match.confidence * 100)}%)` } }
          : { tone: "warn", text: { hi: `पक्का नहीं (${Math.round(i.match.confidence * 100)}%) — जाँच लीजिए`, en: `Not sure (${Math.round(i.match.confidence * 100)}%) — please check` } });
      }
    } else {
      ask = alts.slice(0, 3);
      reasons.push({ tone: "bad", text: { hi: `“${i.phrase}” कैटलॉग में नहीं मिला`, en: `“${i.phrase}” isn't in your catalogue` } });
    }

    // Units: convert spoken packets (or a learned local unit) into the catalogue's selling unit
    let qty = i.qty;
    const p = productId ? pm[productId] : undefined;
    const local = p && i.unitWord ? ctx.units?.find((u) => u.key === i.unitWord && (u.productId === "*" || u.productId === p.id)) : undefined;
    const perPiece = p ? PIECE_UNITS.has(p.unit) : false;
    if (p && i.unitWord && local) {
      const n = packCount(p);
      const packets = i.qty * local.value;
      const converted = n > 1 && !perPiece ? Math.round((packets / n) * 100) / 100 : packets;
      reasons.push({ tone: Number.isInteger(converted * 2) ? "ok" : "warn", text: {
        hi: `सीखी हुई इकाई: 1 ${i.unitWord} = ${local.value} पैकेट → ${i.qty} ${i.unitWord} = ${converted} ${p.unit}`,
        en: `Learned unit: 1 ${i.unitWord} = ${local.value} packets → ${i.qty} ${i.unitWord} = ${converted} ${p.unit}`,
      } });
      qty = converted;
    } else if (p && i.unitWord) {
      const n = packCount(p);
      if (perPiece && CASE_UNITS.has(i.unitWord) && n > 1) {
        // catalogue sells per piece: "10 peti" means 10 whole cases
        const converted = Math.round(i.qty * n * 100) / 100;
        reasons.push({ tone: "ok", text: {
          hi: `${i.qty} ${i.unitWord} = ${converted} ${p.unit} (कैटलॉग: ${p.pack})`,
          en: `${i.qty} ${i.unitWord} = ${converted} ${p.unit} (catalogue: ${p.pack})`,
        } });
        qty = converted;
      } else if (perPiece) {
        // already in pieces
      } else if (PIECE_UNITS.has(i.unitWord) && n > 1) {
        const converted = Math.round((i.qty / n) * 100) / 100;
        reasons.push({ tone: Number.isInteger(converted * 2) ? "ok" : "warn", text: {
          hi: `${i.qty} ${i.unitWord} = ${converted} ${p.unit} (कैटलॉग: ${p.pack})${Number.isInteger(converted * 2) ? "" : " — पूरा कार्टन नहीं"}`,
          en: `${i.qty} ${i.unitWord} = ${converted} ${p.unit} (catalogue: ${p.pack})${Number.isInteger(converted * 2) ? "" : " — not a whole case"}`,
        } });
        qty = converted;
      } else if (CASE_UNITS.has(i.unitWord) && i.unitWord !== p.unit) {
        reasons.push({ tone: "info", text: { hi: `${i.unitWord} = ${p.unit} (${p.pack})`, en: `${i.unitWord} = ${p.unit} (${p.pack})` } });
      }
    }
    if (i.qtyGuessed && productId) reasons.push({ tone: "warn", text: { hi: "मात्रा नहीं सुनी — 1 मानी", en: "No quantity heard — assumed 1" } });
    const rate = p && rid ? ctx.rates?.find((x) => x.retailerId === rid && x.productId === p.id && x.status === "approved") : undefined;
    if (rate && p) reasons.push({ tone: "ok", text: {
      hi: `${r?.nameHi} का तय रेट ₹${rate.price} (कैटलॉग ₹${p.price}) — ${userName(rate.reviewedBy ?? rate.by)} ने ${fmtDate(rate.reviewedAt ?? rate.at)} को मंज़ूर किया`,
      en: `${r?.name}'s agreed rate ₹${rate.price} (catalogue ₹${p.price}) — approved by ${userName(rate.reviewedBy ?? rate.by)} on ${fmtDate(rate.reviewedAt ?? rate.at)}`,
    } });

    return { phrase: i.phrase, productId, qty, source, confidence: i.match.confidence, alternatives: alts, ask, price: rate?.price, reasons };
  });
}

/** A shop name that only weakly matches: ask instead of guessing. */
export function planRetailer(match: MatchResult, phrase: string): { retailerId: string | null; ask?: string[] } {
  if (!phrase || match.source === "learned" || !match.id) return { retailerId: match.id, ask: !match.id && match.alternatives.length ? match.alternatives.slice(0, 4) : undefined };
  const close = match.alternatives.filter((a, k) => (match.altConfidence?.[k] ?? 0) >= match.confidence - 0.08);
  if (match.confidence < 0.7 || close.length) return { retailerId: null, ask: [match.id, ...close, ...match.alternatives].filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 4) };
  return { retailerId: match.id };
}

/** Explain business expressions used ("khata mein daal do"). */
export function termReasons(c: { terms?: string; urgent?: boolean; phrasesUsed?: { phrase: string; meaning: string }[] }): Reason[] {
  const out: Reason[] = [];
  const said = (m: string) => {
    const ps = (c.phrasesUsed ?? []).filter((p) => p.meaning === m).map((p) => p.phrase);
    return ps.length ? ` (“${ps.join("”, “")}”)` : "";
  };
  if (c.terms === "credit") out.push({ tone: "info", text: { hi: `उधार पर — खाते में चढ़ेगा${said("credit")}`, en: `On credit — goes to the shop's khata${said("credit")}` } });
  if (c.terms === "cash") out.push({ tone: "ok", text: { hi: `नकद सौदा — बिल की रकम अभी जमा होगी${said("cash")}`, en: `Cash sale — the bill amount is recorded as paid now${said("cash")}` } });
  if (c.terms === "upi") out.push({ tone: "warn", text: { hi: `UPI से भुगतान — बैंक में जाँचने तक अपुष्ट${said("upi")}`, en: `Paid by UPI — unverified until checked in the bank${said("upi")}` } });
  if (c.urgent) out.push({ tone: "warn", text: { hi: `जल्दी डिलीवरी${said("urgent")}`, en: `Urgent delivery${said("urgent")}` } });
  return out;
}

/** Repeat a shop's last bill ("pichhli baar wala maal"). */
export function repeatItems(rid: string | null, ctx: Ctx): { items: ItemPlan[]; from?: Order } {
  const last = live(ctx.orders).filter((o) => o.retailerId === rid).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!last) return { items: [] };
  const d = daysSince(last.createdAt, ctx.now) ?? 0;
  return {
    from: last,
    items: last.items.map((it) => ({
      phrase: "", productId: it.productId, qty: it.qty, source: "repeat", confidence: 1, alternatives: [],
      reasons: [{ tone: "ok", text: { hi: `पिछला बिल ${last.invoiceNo} (${d === 0 ? "आज" : `${d} दिन पहले`}) दोहराया`, en: `Repeated from ${last.invoiceNo} (${d === 0 ? "today" : `${d} days ago`})` } }],
    })),
  };
}

/** Whole-order checks run before anything is committed. */
export function validateOrder(rid: string | null, items: { productId: string | null; qty: number }[], ctx: Ctx): Reason[] {
  const out: Reason[] = [];
  const pm = Object.fromEntries(ctx.products.map((p) => [p.id, p]));
  const lines = items.filter((i) => i.productId).map((i) => ({ productId: i.productId!, qty: i.qty, price: pm[i.productId!]?.price ?? 0, gst: pm[i.productId!]?.gst ?? 0 }));
  const unresolved = items.filter((i) => !i.productId).length;
  out.push(unresolved
    ? { tone: "bad", text: { hi: `${unresolved} सामान चुनना बाकी`, en: `${unresolved} item${unresolved > 1 ? "s" : ""} need your choice` } }
    : { tone: "ok", text: { hi: "सारे सामान कैटलॉग से मिले", en: "All products matched to your catalogue" } });

  const levels = stockLevels(ctx.products, ctx.orders, ctx.stockMoves);
  const short = lines.filter((l) => (levels[l.productId]?.available ?? Infinity) < l.qty);
  out.push(short.length
    ? { tone: "warn", text: { hi: `स्टॉक कम: ${short.map((l) => `${pm[l.productId].nameHi} (${Math.max(0, levels[l.productId].available)} उपलब्ध)`).join(", ")}`, en: `Short on stock: ${short.map((l) => `${pm[l.productId].name} (${Math.max(0, levels[l.productId].available)} available)`).join(", ")}` } }
    : lines.length ? { tone: "ok", text: { hi: "स्टॉक उपलब्ध है", en: "Stock available" } } : { tone: "info", text: { hi: "कोई सामान नहीं", en: "No items yet" } });

  if (!rid || !lines.length) return out;
  const total = orderTotals({ items: lines }).total;
  const l = retailerLedger(rid, ctx.orders, ctx.payments, ctx.openings);
  const age = daysSince(l.oldestUnpaidAt, ctx.now) ?? 0;
  if (l.balance > 0 && (age > 30 || l.balance + total > 50000)) {
    out.push({ tone: "warn", text: { hi: `उधार पहले से ${inr(l.balance)} (${age} दिन से) — इस बिल के बाद ${inr(l.balance + total)}`, en: `Already owes ${inr(l.balance)} (${age} days) — ${inr(l.balance + total)} after this bill` } });
  } else {
    out.push({ tone: "ok", text: { hi: `इस बिल के बाद कुल बाकी ${inr(l.balance + total)}`, en: `Balance after this bill: ${inr(l.balance + total)}` } });
  }
  const past = live(ctx.orders).filter((o) => o.retailerId === rid).map((o) => orderTotals(o).total).sort((a, b) => a - b);
  const median = past.length >= 3 ? past[Math.floor(past.length / 2)] : 0;
  if (median && total > median * 3) out.push({ tone: "warn", text: { hi: `आम बिल (${inr(median)}) से ${Math.round(total / median)} गुना बड़ा`, en: `${Math.round(total / median)}× their usual bill (${inr(median)})` } });
  const now = ctx.now ?? Date.now();
  const key = (xs: { productId: string; qty: number }[]) => xs.map((x) => `${x.productId}:${x.qty}`).sort().join("|");
  const dup = live(ctx.orders).find((o) => o.retailerId === rid && now - o.createdAt < 30 * 60_000 && key(o.items) === key(lines));
  if (dup) out.push({ tone: "bad", text: { hi: `यही बिल ${dup.invoiceNo} ${Math.round((now - dup.createdAt) / 60000)} मिनट पहले बना है — दोबारा?`, en: `Same bill ${dup.invoiceNo} was made ${Math.round((now - dup.createdAt) / 60000)} min ago — again?` } });
  return out;
}

/** Explain where a payment goes (oldest bills first) and whether it is proven. */
export function planPayment(rid: string | null, amount: number | null, mode: string, ctx: Ctx, inferred?: boolean, billId?: string) {
  const reasons: Reason[] = [];
  const r = ctx.retailers.find((x) => x.id === rid);
  if (inferred && r) reasons.push({ tone: "info", text: { hi: `“उनके” = ${r.nameHi} (पिछली बात से)`, en: `“unke” = ${r.name} (from the sentence before)` } });
  let settles: ReturnType<typeof allocatePayment>["settles"] = [];
  let advance = 0;
  if (rid && amount) {
    ({ settles, advance } = allocatePayment(rid, amount, ctx.orders, ctx.payments, ctx.openings, billId));
    if (settles.length) reasons.push({ tone: "ok", text: {
      hi: `${billId ? "चुने बिल में" : "सबसे पुराने बिल में"} लगेगा: ${settles.map((s) => `${s.label} ${inr(s.amount)}${s.full ? " (पूरा)" : ""}`).join(", ")}`,
      en: `${billId ? "Applied to the chosen bill" : "Applied oldest-first"}: ${settles.map((s) => `${s.label} ${inr(s.amount)}${s.full ? " (cleared)" : ""}`).join(", ")}`,
    } });
    if (advance) reasons.push({ tone: "info", text: { hi: `${inr(advance)} एडवांस रहेगा`, en: `${inr(advance)} kept as advance` } });
  }
  if (mode === "upi" || mode === "cheque") {
    reasons.push({ tone: "warn", text: { hi: `${mode === "upi" ? "UPI" : "चेक"} — बैंक में जाँचने तक “अपुष्ट” रहेगा`, en: `${mode.toUpperCase()} — stays “unverified” until checked in the bank` } });
  }
  return { reasons, settles, advance };
}

export type PlannedCommand = Command & { plan?: never };
