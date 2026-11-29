// "Ask Khatu" — a free, on-device question engine.
//
// No AI service, no key. A question in Hindi / Hinglish / English is routed to
// one of a set of *tools*; each tool computes the answer from the real business
// data (bills, stock moves, payments, deliveries, visits) and returns a spoken
// reply, a table, and a line explaining how it was calculated. Numbers are
// never made up — they come from the same functions the dashboard uses.

import { DAY, daysSince, inr, live, lowStock, orderTotals, retailerLedger, startOfDay, stockLevels } from "./domain";
import type { Matcher } from "./nlu/match";
import { phonetic, romanize, tokenize } from "./nlu/normalize";
import { radar } from "./radar";
import type { Opening, Order, Payment, Product, Retailer, StockMove, User, Visit } from "./types";

type L10n = { hi: string; en: string };
export interface AskCtx {
  products: Product[]; retailers: Retailer[]; orders: Order[]; payments: Payment[]; openings: Opening[];
  stockMoves: StockMove[]; users: User[]; visits: Visit[]; now: number;
}
export interface Answer {
  tool: ToolId;
  title: L10n;
  say: L10n;
  columns: L10n[];
  rows: string[][];
  how: L10n;
  follow: string[];
  action?: { kind: "whatsapp"; label: L10n; text: string } | { kind: "link"; label: L10n; href: string };
  slots: Slots;
}
interface Period { from: number; to: number; label: L10n; days: number }
export interface Slots { shopId?: string; productId?: string; period?: Period; userId?: string; days?: number }

type ToolId = "reorder" | "topSelling" | "slowMoving" | "sales" | "dues" | "collections" | "shop" | "inactive" | "topShops" | "deliveries" | "team" | "alerts" | "stock" | "bills" | "help";

// ---------------------------------------------------------------- vocabulary
// Words are compared on a phonetic key, so "kami"/"कमी", "khatam"/"khtm" etc. all match.
const TOOLS: Record<ToolId, { words: string[]; phrases: string[]; examples: string[] }> = {
  reorder: {
    words: ["kami", "khatam", "khtm", "mangwana", "mangwa", "mangana", "mangao", "reorder", "kharidna", "kharid", "kharidu", "purchase", "refill", "shortage", "short", "lana", "laana", "bharna", "replenish", "restock"],
    phrases: ["le lena", "lena chahiye", "kya lana", "kya mangwana", "khatam hone", "khatam ho raha", "khatam hone wala", "kam ho raha", "kam pad", "kitne din chalega", "kab khatam", "what to order", "running out", "low stock", "kya kharidna"],
    examples: ["Kis cheez ki kami hai jo jaldi mangwani chahiye?", "Kaunsa maal khatam hone wala hai?"],
  },
  topSelling: {
    words: ["best", "top", "popular", "hit", "demand"],
    phrases: ["sabse zyada bik", "sabse jyada bik", "zyada bik", "jyada bik", "zyada kya bik", "sabse zyada kya", "kya sabse zyada", "kaunsa sabse zyada", "sabse zyada kaunsa", "kya bik raha", "kya chal raha", "best seller", "top product", "sabse zyada becha", "most sold", "selling most", "sabse achha bik", "sabse tez"],
    examples: ["Is hafte sabse zyada kya bika?", "Top products kaunse hain?"],
  },
  slowMoving: {
    words: ["slow", "dead", "pada", "padha", "atka"],
    phrases: ["nahi bik", "kam bik", "nahi chal", "pada hai", "pada hua", "dead stock", "slow moving", "not selling", "kam chal"],
    examples: ["Kaunsa maal nahi bik raha?", "Dead stock kitna hai?"],
  },
  sales: {
    words: ["bikri", "bikree", "sale", "sales", "becha", "bechi", "bika", "kamai", "kamaya", "revenue", "turnover", "dhandha", "dhanda", "business", "galla"],
    phrases: ["kitna becha", "kitni bikri", "kitna bika", "kaisa raha", "kaisa chal", "aaj ka business", "total sale", "how much sold"],
    examples: ["Aaj kitni bikri hui?", "Is hafte ka business kaisa raha?"],
  },
  dues: {
    words: ["udhar", "udhaar", "baki", "baaki", "bakaya", "dues", "outstanding", "vasooli", "vasuli", "recovery", "atka", "fasa", "fansa"],
    phrases: ["paisa baki", "paisa atka", "kiska paisa", "kisne nahi diya", "kitna lena", "lena hai", "paise nahi diye", "sabse zyada udhar", "who owes"],
    examples: ["Kiska paisa sabse zyada atka hai?", "30 din se purana udhaar kiska hai?"],
  },
  collections: {
    words: ["collection", "vasool", "vasul", "jama"],
    phrases: ["paisa aaya", "paise aaye", "kitna mila", "kitna aaya", "payment aaya", "kitna jama", "kitna collect", "cash aaya", "money received"],
    examples: ["Aaj kitna paisa aaya?", "Is hafte kitna collection hua?"],
  },
  shop: {
    words: ["hisab", "hisaab", "profile", "history", "details", "khata"],
    phrases: ["kya leta", "kya mangata", "kya leti", "kya kharidta", "kab aaya", "kab liya", "last order", "aakhri order", "akhri order", "aakhri baar", "kitna leta", "ke bare", "ke baare", "about"],
    examples: ["Gupta kya-kya leta hai?", "Sharma ji ka poora hisaab batao"],
  },
  inactive: {
    words: ["inactive", "gayab", "missing", "lost"],
    phrases: ["nahi aaya", "nahi aaye", "order nahi diya", "order nahi aaya", "kaun nahi", "kisne order nahi", "kitne din se nahi", "band ho gaya", "bahut din se", "not ordered"],
    examples: ["Kaun si dukan ne kaafi din se order nahi diya?", "Kaunse grahak gayab hain?"],
  },
  topShops: {
    words: ["grahak", "customer", "customers"],
    phrases: ["sabse bada customer", "sabse bada grahak", "sabse zyada kharida", "top customer", "best customer", "sabse badi dukan", "kaunsi dukan sabse"],
    examples: ["Sabse bade grahak kaun hain?", "Top customers is mahine"],
  },
  deliveries: {
    words: ["delivery", "deliveries", "dispatch", "gaadi", "gadi", "pahuncha", "pahucha"],
    phrases: ["delivery baki", "maal nahi pahuncha", "deliver nahi", "kaunsi delivery", "kya deliver", "pending delivery", "gaadi mein"],
    examples: ["Kaunsi delivery baaki hai?", "Kya maal gaadi mein load hona hai?"],
  },
  team: {
    words: ["team", "salesman", "staff", "kaam", "performance", "ladke"],
    phrases: ["ne aaj kya kiya", "ne kya kiya", "kitne order banaye", "kitna kaam", "kisne kitna", "team ka"],
    examples: ["Amit ne aaj kya kiya?", "Team ka aaj ka kaam dikhao"],
  },
  alerts: {
    words: ["gadbad", "galat", "problem", "issue", "alert", "dhyan", "khatra", "risk"],
    phrases: ["kuch gadbad", "kuch galat", "dhyan dena", "kya dhyan", "koi problem"],
    examples: ["Kuch gadbad to nahi hai?", "Aaj kis baat pe dhyan dena hai?"],
  },
  stock: {
    words: ["stock", "bacha", "bache", "bachi", "godown", "maal", "inventory"],
    phrases: ["kitna bacha", "kitne bache", "kitna maal", "stock kitna", "how much stock"],
    examples: ["Maggi kitni bachi hai?", "Godown mein kitna maal hai?"],
  },
  bills: {
    words: ["bill", "bills", "invoice", "parchi"],
    phrases: ["bill dikhao", "aakhri bill", "last bill", "kitne bill", "kaunse bill", "aaj ke bill"],
    examples: ["Gupta ka aakhri bill dikhao", "Aaj kitne bill bane?"],
  },
  help: {
    words: ["help", "madad", "sahayata"],
    phrases: ["kya kar sakte", "kya puch sakta", "kya bata sakte", "what can you"],
    examples: ["Tum kya-kya bata sakte ho?"],
  },
};

const QUESTION_CUES = ["kya", "kaun", "kaunsa", "kaunsi", "kaunse", "kitna", "kitni", "kitne", "kab", "kis", "kise", "kiska", "kiski", "kiske", "kaise", "kahan", "batao", "bataiye", "dikhao", "dikhaiye", "list", "which", "what", "how", "who", "when", "show", "tell"];

const key = (w: string) => phonetic(w);
const toolKeys = Object.fromEntries(
  (Object.keys(TOOLS) as ToolId[]).map((id) => [id, { words: TOOLS[id].words.map(key), phrases: TOOLS[id].phrases.map(key) }]),
) as Record<ToolId, { words: string[]; phrases: string[] }>;
const ALL_TOOL_WORDS = new Set(Object.values(toolKeys).flatMap((t) => [...t.words, ...t.phrases.flatMap((p) => p.split(" "))]));

/** Score each tool for a question; higher is better. */
export function route(text: string): { tool: ToolId | null; score: number; question: boolean; ranked: { tool: ToolId; score: number }[] } {
  const roman = romanize(text);
  const ws = roman.split(" ").filter(Boolean).map(key);
  const joined = ` ${ws.join(" ")} `;
  const question = /\?/.test(text) || ws.some((w) => QUESTION_CUES.map(key).includes(w));
  const ranked = (Object.keys(TOOLS) as ToolId[]).map((tool) => {
    const t = toolKeys[tool];
    let score = 0;
    for (const w of t.words) if (ws.some((x) => x === w || (w.length >= 4 && x.startsWith(w)))) score += 2;
    for (const p of t.phrases) if (joined.includes(` ${p} `) || joined.includes(` ${p}`)) score += 3;
    return { tool, score };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  return { tool: best.score > 0 ? best.tool : null, score: best.score, question, ranked };
}

// ---------------------------------------------------------------- slots
function periodFrom(roman: string, now: number, fallbackDays: number): Period {
  const today = startOfDay(now);
  const r = ` ${roman} `;
  const n = r.match(/ (\d+) (din|dino|days?) /);
  if (/ (aaj|aj|today) /.test(r)) return { from: today, to: now, label: { hi: "आज", en: "today" }, days: 1 };
  if (/ (kal|yesterday) /.test(r) && !/ kal se /.test(r)) return { from: today - DAY, to: today, label: { hi: "कल", en: "yesterday" }, days: 1 };
  if (n) return { from: today - (Number(n[1]) - 1) * DAY, to: now, label: { hi: `पिछले ${n[1]} दिन`, en: `last ${n[1]} days` }, days: Number(n[1]) };
  if (/ (pichhle|pichle|last) (hafte|week) /.test(r)) return { from: today - 13 * DAY, to: today - 6 * DAY, label: { hi: "पिछले हफ़्ते", en: "last week" }, days: 7 };
  if (/ (hafte|hafta|week|saptah) /.test(r)) return { from: today - 6 * DAY, to: now, label: { hi: "इस हफ़्ते", en: "this week" }, days: 7 };
  if (/ (mahine|mahina|month) /.test(r)) { const d = new Date(now); const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); return { from, to: now, label: { hi: "इस महीने", en: "this month" }, days: Math.max(1, Math.round((now - from) / DAY)) }; }
  return fallbackDays === 1
    ? { from: today, to: now, label: { hi: "आज", en: "today" }, days: 1 }
    : { from: today - (fallbackDays - 1) * DAY, to: now, label: { hi: `पिछले ${fallbackDays} दिन`, en: `last ${fallbackDays} days` }, days: fallbackDays };
}

function slotsFrom(text: string, ctx: AskCtx, m: Matcher): Omit<Slots, "period"> & { roman: string } {
  const roman = romanize(text);
  const words = roman.split(" ").filter((w) => w && !ALL_TOOL_WORDS.has(key(w)) && !QUESTION_CUES.map(key).includes(key(w)));
  let shopId: string | undefined, productId: string | undefined, best = 0, bestP = 0;
  for (let len = 3; len >= 1; len--) {
    for (let i = 0; i + len <= words.length; i++) {
      const phrase = words.slice(i, i + len).join(" ");
      if (phrase.length < 3) continue;
      const r = m.matchRetailer(phrase);
      if (r.id && r.confidence >= 0.78 && r.confidence > best) { best = r.confidence; shopId = r.id; }
      const p = m.matchProduct(phrase);
      if (p.id && (p.source === "learned" || p.confidence >= 0.82) && p.confidence > bestP) { bestP = p.confidence; productId = p.id; }
    }
  }
  const userId = ctx.users.find((u) => words.some((w) => key(w) === key(u.name.toLowerCase())))?.id;
  if (userId && shopId && ctx.retailers.find((r) => r.id === shopId)?.owner.toLowerCase().includes(ctx.users.find((u) => u.id === userId)!.name.toLowerCase())) shopId = undefined;
  const dm = roman.match(/(\d+) (din|dino|days?)/);
  const nums = tokenize(roman).filter((t) => t.t === "num");
  return { roman, shopId, productId, userId, days: dm ? Number(dm[1]) : nums.length === 1 && / din /.test(` ${roman} `) ? (nums[0] as { v: number }).v : undefined };
}

// ---------------------------------------------------------------- helpers
const pn = (p: Product | undefined, hi: boolean) => (p ? (hi ? p.nameHi : p.name) : "—");
const rn = (r: Retailer | undefined, hi: boolean) => (r ? (hi ? r.nameHi : r.name) : "—");
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const both = (hi: string, en: string): L10n => ({ hi, en });

/** Units sold per product per day over the last `days` days. */
function velocity(ctx: AskCtx, days: number) {
  const since = ctx.now - days * DAY;
  const sold = new Map<string, number>();
  for (const o of live(ctx.orders)) if (o.createdAt >= since) for (const it of o.items) sold.set(it.productId, (sold.get(it.productId) ?? 0) + it.qty);
  return { sold, perDay: (id: string) => (sold.get(id) ?? 0) / days };
}

// ---------------------------------------------------------------- tools
type Tool = (ctx: AskCtx, s: Slots, lang: "hi" | "en") => Omit<Answer, "tool" | "slots">;

const tools: Record<ToolId, Tool> = {
  reorder(ctx) {
    const levels = stockLevels(ctx.products, ctx.orders, ctx.stockMoves);
    const v = velocity(ctx, 14);
    const list = ctx.products.map((p) => {
      const avail = levels[p.id]?.available ?? 0;
      const rate = v.perDay(p.id);
      const daysLeft = rate > 0 ? avail / rate : avail > 0 ? Infinity : 0;
      const target = Math.ceil(rate * 14 + p.reorder); // two weeks of sales + safety stock
      return { p, avail, rate, daysLeft, order: Math.max(0, target - Math.max(0, avail)) };
    }).filter((x) => x.order > 0 && (x.daysLeft <= 7 || x.avail <= x.p.reorder)).sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 10);
    const top = list.slice(0, 3);
    const dl = (d: number) => (d === Infinity ? "—" : d <= 0 ? "0" : num(Math.round(d * 10) / 10));
    return {
      title: both("जल्दी मंगवाने वाला माल", "Restock soon"),
      say: list.length
        ? both(`${list.length} चीज़ें जल्दी मंगवानी चाहिए। सबसे ज़रूरी: ${top.map((x) => `${x.p.nameHi} — ${dl(x.daysLeft)} दिन का बचा, ${x.order} ${x.p.unit} मंगवाइए`).join("; ")}।`,
          `${list.length} items need restocking. Most urgent: ${top.map((x) => `${x.p.name} — ${dl(x.daysLeft)} days left, order ${x.order} ${x.p.unit}`).join("; ")}.`)
        : both("अभी सब सामान कम से कम एक हफ़्ता चलेगा — कुछ मंगवाने की जल्दी नहीं।", "Everything will last at least a week — nothing urgent to order."),
      columns: [both("सामान", "Item"), both("उपलब्ध", "Available"), both("रोज़ बिक्री", "Sells/day"), both("कितने दिन", "Days left"), both("मंगवाएँ", "Order")],
      rows: list.map((x) => [`${x.p.name}`, `${num(x.avail)} ${x.p.unit}`, num(Math.round(x.rate * 10) / 10), dl(x.daysLeft), `${x.order} ${x.p.unit}`]),
      how: both("पिछले 14 दिन की असली बिक्री से रोज़ की औसत बिक्री; उपलब्ध = गोदाम − बुक किया हुआ; मंगवाएँ = 14 दिन की बिक्री + रीऑर्डर लेवल − उपलब्ध।",
        "Average daily sales from the last 14 days of bills; available = godown − booked on bills; order = 14 days of sales + reorder level − available."),
      follow: ["Is hafte sabse zyada kya bika?", "Kaunsa maal nahi bik raha?"],
      action: list.length ? { kind: "whatsapp", label: both("सप्लायर को खरीद सूची भेजें", "Send purchase list to supplier"), text: `Namaste, kripya yeh maal bhejiye:\n${list.map((x) => `• ${x.p.name} — ${x.order} ${x.p.unit}`).join("\n")}\n\n— VoiceKhata` } : undefined,
    };
  },

  topSelling(ctx, s) {
    const per = s.period!;
    const qty = new Map<string, { q: number; amt: number }>();
    for (const o of live(ctx.orders)) if (o.createdAt >= per.from && o.createdAt < per.to + 1) for (const it of o.items) {
      const t = qty.get(it.productId) ?? { q: 0, amt: 0 };
      qty.set(it.productId, { q: t.q + it.qty, amt: t.amt + it.qty * it.price });
    }
    const pm = Object.fromEntries(ctx.products.map((p) => [p.id, p]));
    const list = [...qty.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 8);
    return {
      title: both(`सबसे ज़्यादा बिकने वाला माल · ${per.label.hi}`, `Best sellers · ${per.label.en}`),
      say: list.length ? both(`${per.label.hi} सबसे ज़्यादा बिका: ${list.slice(0, 3).map(([id, t]) => `${pm[id]?.nameHi} ${num(t.q)} ${pm[id]?.unit}, ${Math.round(t.amt)} रुपये`).join("; ")}।`,
        `Best sellers ${per.label.en}: ${list.slice(0, 3).map(([id, t]) => `${pm[id]?.name} ${num(t.q)} ${pm[id]?.unit} (${inr(t.amt)})`).join("; ")}.`)
        : both(`${per.label.hi} कोई बिक्री नहीं।`, `No sales ${per.label.en}.`),
      columns: [both("सामान", "Item"), both("बिका", "Sold"), both("बिक्री (GST से पहले)", "Sales (pre-GST)")],
      rows: list.map(([id, t]) => [pm[id]?.name ?? id, `${num(t.q)} ${pm[id]?.unit ?? ""}`, inr(t.amt)]),
      how: both(`${per.label.hi} के सभी चालू बिलों की लाइनों को जोड़कर (रद्द बिल छोड़कर)।`, `Sum of all live bill lines ${per.label.en} (cancelled bills excluded).`),
      follow: ["Kaunsa maal nahi bik raha?", "Kis cheez ki kami hai?"],
    };
  },

  slowMoving(ctx) {
    const levels = stockLevels(ctx.products, ctx.orders, ctx.stockMoves);
    const v = velocity(ctx, 30);
    const list = ctx.products.map((p) => ({ p, sold: v.sold.get(p.id) ?? 0, onHand: levels[p.id]?.onHand ?? 0 }))
      .filter((x) => x.onHand > 0).map((x) => ({ ...x, cover: x.sold > 0 ? x.onHand / (x.sold / 30) : Infinity }))
      .sort((a, b) => b.cover - a.cover).slice(0, 8);
    const stuck = list.reduce((a, x) => a + x.onHand * x.p.price, 0);
    return {
      title: both("धीमा चलने वाला माल", "Slow-moving stock"),
      say: both(`ये माल धीरे बिक रहा है: ${list.slice(0, 3).map((x) => `${x.p.nameHi} — 30 दिन में ${num(x.sold)} बिका, ${num(x.onHand)} पड़ा है`).join("; ")}। इनमें करीब ${Math.round(stuck)} रुपये का माल अटका है।`,
        `Slow movers: ${list.slice(0, 3).map((x) => `${x.p.name} — ${num(x.sold)} sold in 30 days, ${num(x.onHand)} on hand`).join("; ")}. About ${inr(stuck)} is tied up in these.`),
      columns: [both("सामान", "Item"), both("30 दिन में बिका", "Sold (30d)"), both("गोदाम में", "On hand"), both("कितने दिन का माल", "Days of stock")],
      rows: list.map((x) => [x.p.name, `${num(x.sold)} ${x.p.unit}`, `${num(x.onHand)} ${x.p.unit}`, x.cover === Infinity ? "∞" : String(Math.round(x.cover))]),
      how: both("गोदाम में पड़ा माल ÷ पिछले 30 दिन की रोज़ की औसत बिक्री।", "Stock on hand ÷ average daily sales over the last 30 days."),
      follow: ["Is hafte sabse zyada kya bika?", "Kis cheez ki kami hai?"],
    };
  },

  sales(ctx, s) {
    const per = s.period!;
    const inP = (o: Order, from: number, to: number) => o.createdAt >= from && o.createdAt < to + 1;
    const bills = live(ctx.orders).filter((o) => inP(o, per.from, per.to));
    const total = bills.reduce((a, o) => a + orderTotals(o).total, 0);
    const len = per.to - per.from;
    const prev = live(ctx.orders).filter((o) => inP(o, per.from - Math.max(len, DAY), per.from - 1)).reduce((a, o) => a + orderTotals(o).total, 0);
    const change = prev ? Math.round(((total - prev) / prev) * 100) : null;
    const voice = bills.filter((o) => o.source === "voice").length;
    const days = Array.from({ length: Math.min(per.days, 31) }, (_, i) => {
      const from = startOfDay(per.from) + i * DAY;
      const list = live(ctx.orders).filter((o) => inP(o, from, from + DAY - 1));
      return { from, n: list.length, t: list.reduce((a, o) => a + orderTotals(o).total, 0) };
    }).filter((d) => d.from <= ctx.now);
    return {
      title: both(`बिक्री · ${per.label.hi}`, `Sales · ${per.label.en}`),
      say: both(`${per.label.hi} ${bills.length} बिल, कुल ${Math.round(total)} रुपये की बिक्री${change != null ? `, पिछली बार से ${Math.abs(change)} प्रतिशत ${change >= 0 ? "ज़्यादा" : "कम"}` : ""}। औसत बिल ${bills.length ? Math.round(total / bills.length) : 0} रुपये।`,
        `${per.label.en}: ${bills.length} bills, ${inr(total)} in sales${change != null ? `, ${Math.abs(change)}% ${change >= 0 ? "up" : "down"} on the previous period` : ""}. Average bill ${inr(bills.length ? total / bills.length : 0)}.`),
      columns: per.days > 1 ? [both("दिन", "Day"), both("बिल", "Bills"), both("बिक्री", "Sales")] : [both("आँकड़ा", "Metric"), both("मान", "Value")],
      rows: per.days > 1
        ? days.map((d) => [new Date(d.from).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }), String(d.n), inr(d.t)])
        : [["Bills", String(bills.length)], ["Sales (incl. GST)", inr(total)], ["Average bill", inr(bills.length ? total / bills.length : 0)], ["By voice", `${voice}/${bills.length}`]],
      how: both("सभी चालू बिलों का GST सहित जोड़; तुलना उतनी ही पिछली अवधि से।", "Sum of all live bills incl. GST; compared with the same-length period before."),
      follow: ["Sabse zyada kya bika?", "Aaj kitna paisa aaya?"],
    };
  },

  dues(ctx, s, lang) {
    const hi = lang === "hi";
    if (s.shopId) return tools.shop(ctx, s, lang);
    const minDays = s.days ?? 0;
    const list = ctx.retailers.map((r) => ({ r, l: retailerLedger(r.id, ctx.orders, ctx.payments, ctx.openings) }))
      .map((x) => ({ ...x, age: daysSince(x.l.oldestUnpaidAt, ctx.now) ?? 0 }))
      .filter((x) => x.l.balance > 0 && x.age >= minDays).sort((a, b) => b.l.balance - a.l.balance);
    const total = list.reduce((a, x) => a + x.l.balance, 0);
    return {
      title: both(minDays ? `${minDays}+ दिन पुराना उधार` : "उधार किसका बाकी है", minDays ? `Dues older than ${minDays} days` : "Who owes you"),
      say: list.length ? both(`${list.length} दुकानों पर कुल ${Math.round(total)} रुपये बाकी। सबसे ज़्यादा: ${list.slice(0, 3).map((x) => `${x.r.nameHi} ${Math.round(x.l.balance)} रुपये, ${x.age} दिन से`).join("; ")}।`,
        `${list.length} shops owe ${inr(total)} in total. Highest: ${list.slice(0, 3).map((x) => `${x.r.name} ${inr(x.l.balance)} (${x.age} days)`).join("; ")}.`)
        : both("कोई उधार बाकी नहीं।", "No dues outstanding."),
      columns: [both("दुकान", "Shop"), both("बाकी", "Due"), both("कितने दिन से", "Oldest unpaid"), both("आखिरी पेमेंट", "Last paid")],
      rows: list.slice(0, 12).map((x) => [rn(x.r, hi), inr(x.l.balance), `${x.age} ${hi ? "दिन" : "days"}`, x.l.lastPaymentAt ? `${daysSince(x.l.lastPaymentAt, ctx.now)} ${hi ? "दिन पहले" : "days ago"}` : "—"]),
      how: both("हर दुकान: सारे चालू बिल − सारे पेमेंट; पुराने बिल पहले चुकते हैं (बिल से जुड़ा पेमेंट उसी बिल में)।", "Per shop: all live bills − all payments; payments clear the oldest bills first (bill-linked payments go to their bill)."),
      follow: ["30 din se purana udhaar kiska hai?", "Aaj kitna paisa aaya?"],
      action: { kind: "link", label: both("उधार खाता खोलें", "Open dues ledger"), href: "/dues" },
    };
  },

  collections(ctx, s, lang) {
    const hi = lang === "hi";
    const per = s.period!;
    const list = live(ctx.payments).filter((p) => p.createdAt >= per.from && p.createdAt <= per.to).sort((a, b) => b.createdAt - a.createdAt);
    const total = list.reduce((a, p) => a + p.amount, 0);
    const unv = list.filter((p) => !p.verified);
    const by = (m: string) => list.filter((p) => p.mode === m).reduce((a, p) => a + p.amount, 0);
    const rm = Object.fromEntries(ctx.retailers.map((r) => [r.id, r]));
    return {
      title: both(`पैसा आया · ${per.label.hi}`, `Collections · ${per.label.en}`),
      say: both(`${per.label.hi} ${list.length} पेमेंट में ${Math.round(total)} रुपये आए — नकद ${Math.round(by("cash"))}, UPI ${Math.round(by("upi") + by("link"))}।${unv.length ? ` इनमें ${unv.length} पेमेंट (${Math.round(unv.reduce((a, p) => a + p.amount, 0))} रुपये) अभी अपुष्ट हैं।` : ""}`,
        `${per.label.en}: ${inr(total)} from ${list.length} payments — cash ${inr(by("cash"))}, UPI ${inr(by("upi") + by("link"))}.${unv.length ? ` ${unv.length} (${inr(unv.reduce((a, p) => a + p.amount, 0))}) are still unverified.` : ""}`),
      columns: [both("दुकान", "Shop"), both("रकम", "Amount"), both("तरीका", "Mode"), both("स्थिति", "Status")],
      rows: list.slice(0, 15).map((p) => [rn(rm[p.retailerId], hi), inr(p.amount), p.mode.toUpperCase(), p.verified ? (hi ? "पक्का" : "verified") : hi ? "अपुष्ट" : "unverified"]),
      how: both("उस अवधि के सभी चालू (वापस न लिए) पेमेंट।", "All live (not reversed) payments in the period."),
      follow: ["Kiska paisa sabse zyada atka hai?", "Aaj kitni bikri hui?"],
    };
  },

  shop(ctx, s, lang) {
    const hi = lang === "hi";
    const r = ctx.retailers.find((x) => x.id === s.shopId);
    if (!r) return tools.topShops(ctx, s, lang);
    const bills = live(ctx.orders).filter((o) => o.retailerId === r.id).sort((a, b) => b.createdAt - a.createdAt);
    const l = retailerLedger(r.id, ctx.orders, ctx.payments, ctx.openings);
    const month = bills.filter((o) => o.createdAt >= ctx.now - 30 * DAY);
    const monthTotal = month.reduce((a, o) => a + orderTotals(o).total, 0);
    const tally = new Map<string, { n: number; q: number }>();
    for (const o of bills) for (const it of o.items) { const t = tally.get(it.productId) ?? { n: 0, q: 0 }; tally.set(it.productId, { n: t.n + 1, q: t.q + it.qty }); }
    const pm = Object.fromEntries(ctx.products.map((p) => [p.id, p]));
    const top = [...tally.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6);
    const last = bills[0];
    return {
      title: both(`${r.nameHi} का हिसाब`, `${r.name} — profile`),
      say: both(`${r.nameHi}: पिछले 30 दिन में ${month.length} बिल, ${Math.round(monthTotal)} रुपये। ${last ? `आखिरी बिल ${daysSince(last.createdAt, ctx.now)} दिन पहले।` : ""} ${l.balance > 0 ? `${Math.round(l.balance)} रुपये बाकी, ${daysSince(l.oldestUnpaidAt, ctx.now)} दिन से।` : "कुछ बाकी नहीं।"} आमतौर पर लेते हैं: ${top.slice(0, 3).map(([id]) => pm[id]?.nameHi).join(", ")}।`,
        `${r.name}: ${month.length} bills worth ${inr(monthTotal)} in the last 30 days. ${last ? `Last bill ${daysSince(last.createdAt, ctx.now)} days ago.` : ""} ${l.balance > 0 ? `Owes ${inr(l.balance)} (${daysSince(l.oldestUnpaidAt, ctx.now)} days).` : "Nothing due."} Usually buys: ${top.slice(0, 3).map(([id]) => pm[id]?.name).join(", ")}.`),
      columns: [both("आमतौर पर लेते हैं", "Usually buys"), both("कितने बिलों में", "In bills"), both("औसत मात्रा", "Avg qty")],
      rows: top.map(([id, t]) => [pn(pm[id], hi), `${t.n}/${bills.length}`, `${num(Math.round((t.q / t.n) * 10) / 10)} ${pm[id]?.unit ?? ""}`]),
      how: both("इस दुकान के सभी चालू बिल और पेमेंट से।", "From all of this shop's live bills and payments."),
      follow: [`${r.name.split(" ")[0]} ko pichhli baar wala maal bhej do`, "Kaun si dukan ne kaafi din se order nahi diya?"],
      action: { kind: "link", label: both("उधार खाता खोलें", "Open ledger"), href: "/dues" },
    };
  },

  inactive(ctx, s, lang) {
    const hi = lang === "hi";
    const min = s.days ?? 0;
    const list = ctx.retailers.map((r) => {
      const ts = live(ctx.orders).filter((o) => o.retailerId === r.id).map((o) => o.createdAt).sort((a, b) => a - b);
      const last = ts[ts.length - 1];
      const gaps = ts.slice(1).map((t, i) => t - ts[i]);
      const usual = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length / DAY : null;
      const since = last ? (ctx.now - last) / DAY : Infinity;
      return { r, since, usual, n: ts.length };
    }).filter((x) => x.since >= Math.max(min, 3) && (x.usual == null || x.since > x.usual * 1.8 || min > 0)).sort((a, b) => b.since - a.since).slice(0, 10);
    return {
      title: both("जो दुकानें ऑर्डर नहीं दे रहीं", "Shops gone quiet"),
      say: list.length ? both(`${list.length} दुकानों ने अपनी आदत से ज़्यादा दिन से ऑर्डर नहीं दिया: ${list.slice(0, 3).map((x) => `${x.r.nameHi} — ${x.since === Infinity ? "कभी नहीं" : `${Math.floor(x.since)} दिन`}${x.usual ? `, आमतौर पर हर ${Math.round(x.usual)} दिन` : ""}`).join("; ")}। सेल्समैन को आज भेजिए।`,
        `${list.length} shops are overdue for an order: ${list.slice(0, 3).map((x) => `${x.r.name} — ${x.since === Infinity ? "never" : `${Math.floor(x.since)} days`}${x.usual ? `, usually every ${Math.round(x.usual)} days` : ""}`).join("; ")}. Worth a visit today.`)
        : both("सब दुकानें अपनी आदत के हिसाब से ऑर्डर दे रही हैं।", "Every shop is ordering on its usual rhythm."),
      columns: [both("दुकान", "Shop"), both("आखिरी ऑर्डर", "Last order"), both("आमतौर पर हर", "Usually every"), both("इलाका", "Area")],
      rows: list.map((x) => [rn(x.r, hi), x.since === Infinity ? "—" : `${Math.floor(x.since)} ${hi ? "दिन पहले" : "days ago"}`, x.usual ? `${Math.round(x.usual)} ${hi ? "दिन" : "days"}` : "—", x.r.area]),
      how: both("हर दुकान के बिलों के बीच का औसत अंतर; जिसका आखिरी ऑर्डर उस अंतर से 1.8 गुना से ज़्यादा पुराना है।", "Each shop's average gap between bills; flagged when the last order is more than 1.8× that gap ago."),
      follow: ["Sabse bade grahak kaun hain?", "Kiska paisa sabse zyada atka hai?"],
      action: { kind: "link", label: both("बीट प्लान खोलें", "Open beat plan"), href: "/visits" },
    };
  },

  topShops(ctx, s, lang) {
    const hi = lang === "hi";
    const per = s.period!;
    const list = ctx.retailers.map((r) => {
      const b = live(ctx.orders).filter((o) => o.retailerId === r.id && o.createdAt >= per.from && o.createdAt <= per.to);
      return { r, n: b.length, t: b.reduce((a, o) => a + orderTotals(o).total, 0), due: retailerLedger(r.id, ctx.orders, ctx.payments, ctx.openings).balance };
    }).filter((x) => x.n).sort((a, b) => b.t - a.t).slice(0, 10);
    return {
      title: both(`सबसे बड़े ग्राहक · ${per.label.hi}`, `Top customers · ${per.label.en}`),
      say: both(`${per.label.hi} सबसे बड़े ग्राहक: ${list.slice(0, 3).map((x) => `${x.r.nameHi} ${Math.round(x.t)} रुपये (${x.n} बिल)`).join("; ")}।`, `Top customers ${per.label.en}: ${list.slice(0, 3).map((x) => `${x.r.name} ${inr(x.t)} (${x.n} bills)`).join("; ")}.`),
      columns: [both("दुकान", "Shop"), both("बिल", "Bills"), both("खरीद", "Bought"), both("बाकी", "Due")],
      rows: list.map((x) => [rn(x.r, hi), String(x.n), inr(x.t), inr(Math.max(0, x.due))]),
      how: both("उस अवधि के चालू बिलों का GST सहित जोड़, दुकान के हिसाब से।", "Live bills incl. GST in the period, grouped by shop."),
      follow: ["Kaun si dukan ne kaafi din se order nahi diya?", "Kiska paisa sabse zyada atka hai?"],
    };
  },

  deliveries(ctx, _s, lang) {
    const hi = lang === "hi";
    const rm = Object.fromEntries(ctx.retailers.map((r) => [r.id, r]));
    const open = live(ctx.orders).filter((o) => o.delivery?.status !== "delivered").sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || a.createdAt - b.createdAt);
    const toLoad = open.filter((o) => o.delivery?.status !== "out");
    const out = open.filter((o) => o.delivery?.status === "out");
    const late = open.filter((o) => ctx.now - o.createdAt > DAY);
    return {
      title: both("बाकी डिलीवरी", "Pending deliveries"),
      say: both(`${toLoad.length} बिल लोड होने बाकी, ${out.length} रास्ते में।${late.length ? ` ${late.length} बिल 24 घंटे से पुराने हैं।` : ""}${open.some((o) => o.urgent) ? " जल्दी वाले पहले भेजिए।" : ""}`,
        `${toLoad.length} bills to dispatch, ${out.length} out for delivery.${late.length ? ` ${late.length} are over 24 h old.` : ""}${open.some((o) => o.urgent) ? " Send the urgent ones first." : ""}`),
      columns: [both("बिल", "Bill"), both("दुकान", "Shop"), both("स्थिति", "Status"), both("कितना पुराना", "Age")],
      rows: open.slice(0, 15).map((o) => [o.invoiceNo + (o.urgent ? " ⚡" : ""), rn(rm[o.retailerId], hi), o.delivery?.status === "out" ? (hi ? "रास्ते में" : "out") : o.delivery?.status === "failed" ? (hi ? "नहीं हुई" : "failed") : hi ? "लोड बाकी" : "to dispatch", `${Math.round((ctx.now - o.createdAt) / 3_600_000)} ${hi ? "घंटे" : "h"}`]),
      how: both("सभी चालू बिल जिनकी डिलीवरी पूरी नहीं हुई; जल्दी वाले ऊपर।", "All live bills not yet delivered; urgent first."),
      follow: ["Kis cheez ki kami hai?", "Kuch gadbad to nahi hai?"],
      action: { kind: "link", label: both("डिलीवरी खोलें", "Open deliveries"), href: "/deliveries" },
    };
  },

  team(ctx, s) {
    const per = s.period!;
    const users = ctx.users.filter((u) => u.active && (!s.userId || u.id === s.userId));
    const rows = users.map((u) => {
      const bills = live(ctx.orders).filter((o) => o.createdBy === u.id && o.createdAt >= per.from && o.createdAt <= per.to);
      const visits = ctx.visits.filter((v) => v.userId === u.id && v.at >= per.from && v.at <= per.to).length;
      const deliv = live(ctx.orders).filter((o) => o.delivery?.userId === u.id && o.delivery.status === "delivered" && (o.delivery.at ?? 0) >= per.from && (o.delivery.at ?? 0) <= per.to).length;
      const cash = live(ctx.payments).filter((p) => p.createdBy === u.id && p.createdAt >= per.from && p.createdAt <= per.to).reduce((a, p) => a + p.amount, 0);
      return { u, n: bills.length, t: bills.reduce((a, o) => a + orderTotals(o).total, 0), visits, deliv, cash };
    });
    const one = s.userId ? rows[0] : null;
    return {
      title: both(`टीम का काम · ${per.label.hi}`, `Team activity · ${per.label.en}`),
      say: one
        ? both(`${one.u.name} ने ${per.label.hi} ${one.n} बिल बनाए (${Math.round(one.t)} रुपये), ${one.visits} विज़िट कीं, ${one.deliv} डिलीवरी कीं और ${Math.round(one.cash)} रुपये जमा किए।`,
          `${one.u.name} ${per.label.en}: ${one.n} bills (${inr(one.t)}), ${one.visits} visits, ${one.deliv} deliveries, ${inr(one.cash)} collected.`)
        : both(`${per.label.hi}: ${rows.map((x) => `${x.u.name} — ${x.n} बिल, ${x.deliv} डिलीवरी`).join("; ")}।`, `${per.label.en}: ${rows.map((x) => `${x.u.name} — ${x.n} bills, ${x.deliv} deliveries`).join("; ")}.`),
      columns: [both("सदस्य", "Member"), both("बिल", "Bills"), both("बिक्री", "Sales"), both("विज़िट", "Visits"), both("डिलीवरी", "Deliveries"), both("पैसा लिया", "Collected")],
      rows: rows.map((x) => [x.u.name, String(x.n), inr(x.t), String(x.visits), String(x.deliv), inr(x.cash)]),
      how: both("हर सदस्य के नाम से दर्ज बिल, विज़िट, डिलीवरी और पेमेंट (गतिविधि रिकॉर्ड से)।", "Bills, visits, deliveries and payments recorded under each member's login."),
      follow: ["Aaj kitni bikri hui?", "Kaunsi delivery baaki hai?"],
      action: { kind: "link", label: both("टीम खोलें", "Open team"), href: "/team" },
    };
  },

  alerts(ctx, _s, lang) {
    const list = radar({ ...ctx, now: ctx.now });
    return {
      title: both("ध्यान देने वाली बातें", "Things that need attention"),
      say: list.length ? both(`${list.length} बातें ध्यान देने वाली हैं: ${list.slice(0, 3).map((a) => a.title.hi).join("; ")}।`, `${list.length} things need attention: ${list.slice(0, 3).map((a) => a.title.en.toLowerCase()).join("; ")}.`)
        : both("सब ठीक है — कोई गड़बड़ी नहीं मिली।", "All clear — nothing looks wrong."),
      columns: [both("बात", "Issue"), both("विवरण", "Detail")],
      rows: list.map((a) => [a.title[lang], a.detail[lang]]),
      how: both("बिल, पेमेंट, डिलीवरी और स्टॉक की आपस में जाँच (Exception Radar)।", "Cross-check of bills, payments, deliveries and stock (Exception Radar)."),
      follow: ["Kis cheez ki kami hai?", "Kiska paisa sabse zyada atka hai?"],
      action: { kind: "link", label: both("डैशबोर्ड खोलें", "Open dashboard"), href: "/" },
    };
  },

  stock(ctx, s, lang) {
    const hi = lang === "hi";
    const levels = stockLevels(ctx.products, ctx.orders, ctx.stockMoves);
    const v = velocity(ctx, 14);
    const list = s.productId ? ctx.products.filter((p) => p.id === s.productId) : lowStock(ctx.products, levels).concat(ctx.products.filter((p) => !lowStock(ctx.products, levels).includes(p))).slice(0, 12);
    const one = s.productId ? list[0] : null;
    const lv = one ? levels[one.id] : null;
    const days = one && v.perDay(one.id) > 0 ? Math.floor(lv!.available / v.perDay(one.id)) : null;
    return {
      title: one ? both(`${one.nameHi} का स्टॉक`, `${one.name} stock`) : both("स्टॉक", "Stock"),
      say: one && lv
        ? both(`${one.nameHi}: ${num(lv.available)} ${one.unit} बिक्री के लिए उपलब्ध (गोदाम में ${num(lv.onHand)}, बिलों में बुक ${num(lv.reserved)})।${days != null ? ` मौजूदा बिक्री से करीब ${days} दिन चलेगा।` : ""}`,
          `${one.name}: ${num(lv.available)} ${one.unit} available (${num(lv.onHand)} on hand, ${num(lv.reserved)} booked).${days != null ? ` At the current pace that's about ${days} days.` : ""}`)
        : both(`${lowStock(ctx.products, levels).length} चीज़ों का स्टॉक कम है।`, `${lowStock(ctx.products, levels).length} items are low.`),
      columns: [both("सामान", "Item"), both("उपलब्ध", "Available"), both("गोदाम", "On hand"), both("बुक", "Booked")],
      rows: list.map((p) => [pn(p, hi), `${num(levels[p.id].available)} ${p.unit}`, num(levels[p.id].onHand), num(levels[p.id].reserved)]),
      how: both("गोदाम = शुरुआती स्टॉक + सारी आवाजाही; उपलब्ध = गोदाम − बुक।", "On hand = opening stock + all movements; available = on hand − booked."),
      follow: ["Kis cheez ki kami hai?", "Kaunsa maal nahi bik raha?"],
      action: { kind: "link", label: both("स्टॉक खोलें", "Open stock"), href: "/stock" },
    };
  },

  bills(ctx, s, lang) {
    const hi = lang === "hi";
    const per = s.shopId ? { from: 0, to: ctx.now, label: both("अब तक", "so far"), days: 9999 } : s.period!;
    const rm = Object.fromEntries(ctx.retailers.map((r) => [r.id, r]));
    const list = ctx.orders.filter((o) => (!s.shopId || o.retailerId === s.shopId) && o.createdAt >= per.from && o.createdAt <= per.to).sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
    const liveList = list.filter((o) => !o.voidedAt);
    return {
      title: s.shopId ? both(`${rm[s.shopId]?.nameHi} के बिल`, `${rm[s.shopId]?.name} — bills`) : both(`बिल · ${per.label.hi}`, `Bills · ${per.label.en}`),
      say: list.length ? both(`${liveList.length} बिल, कुल ${Math.round(liveList.reduce((a, o) => a + orderTotals(o).total, 0))} रुपये। सबसे नया ${list[0].invoiceNo}, ${Math.round(orderTotals(list[0]).total)} रुपये।`,
        `${liveList.length} bills, ${inr(liveList.reduce((a, o) => a + orderTotals(o).total, 0))} in total. Latest ${list[0].invoiceNo}, ${inr(orderTotals(list[0]).total)}.`)
        : both("कोई बिल नहीं मिला।", "No bills found."),
      columns: [both("बिल", "Bill"), both("दुकान", "Shop"), both("रकम", "Amount"), both("स्थिति", "Status")],
      rows: list.map((o) => [o.invoiceNo, rn(rm[o.retailerId], hi), inr(orderTotals(o).total), o.voidedAt ? (hi ? "रद्द" : "cancelled") : o.delivery?.status === "delivered" ? (hi ? "डिलीवर" : "delivered") : hi ? "बाकी" : "pending"]),
      how: both("बिलों की सूची, सबसे नया पहले।", "Bill list, newest first."),
      follow: ["Aaj kitni bikri hui?", "Kaunsi delivery baaki hai?"],
      action: list[0] ? { kind: "link", label: both("सबसे नया बिल खोलें", "Open latest bill"), href: `/invoice#${list[0].id}` } : undefined,
    };
  },

  help() {
    const qs = (Object.keys(TOOLS) as ToolId[]).filter((t) => t !== "help").map((t) => TOOLS[t].examples[0]);
    return {
      title: both("आप Khatu से ये पूछ सकते हैं", "You can ask Khatu"),
      say: both("आप स्टॉक की कमी, बिक्री, उधार, पैसा आया, किसी दुकान का हिसाब, टीम का काम, डिलीवरी और गड़बड़ियों के बारे में पूछ सकते हैं। और बोलकर ऑर्डर, पेमेंट, डिलीवरी दर्ज कर सकते हैं।",
        "Ask about restocking, sales, dues, collections, any shop's history, team activity, deliveries and problems — or speak orders, payments and deliveries."),
      columns: [both("उदाहरण", "Example")],
      rows: qs.map((q) => [q]),
      how: both("सारे जवाब आपके असली बिल, स्टॉक और पेमेंट से निकलते हैं — कुछ भी अंदाज़े से नहीं।", "Every answer is computed from your real bills, stock and payments — nothing is guessed."),
      follow: qs.slice(0, 4),
    };
  },
};

const DEFAULT_PERIOD: Partial<Record<ToolId, number>> = { topSelling: 7, sales: 1, collections: 1, topShops: 30, team: 1, bills: 1 };

/**
 * Try to answer a question. `prev` lets follow-ups like "aur Gupta ka?" or
 * "aur is hafte?" reuse the last question with a new shop / product / period.
 */
export function ask(text: string, ctx: AskCtx, m: Matcher, lang: "hi" | "en", prev?: { tool: ToolId; slots: Slots } | null):
  | { kind: "answer"; answer: Answer; score: number; question: boolean }
  | { kind: "none"; suggestions: string[] } {
  const r = route(text);
  const sl = slotsFrom(text, ctx, m);
  let tool = r.tool;
  // follow-up: new shop/product/period, no new topic → reuse the previous question
  const followUp = !tool && prev && (sl.shopId || sl.productId || /\b(aur|or|and|phir)\b/.test(sl.roman));
  if (followUp) tool = prev!.tool;
  // a shop named without a topic → that shop's profile; a product named → its stock
  if (!tool && sl.shopId && r.question) tool = "shop";
  if (!tool && sl.productId && r.question) tool = "stock";
  if (tool === "dues" && sl.shopId) tool = "shop";
  if (!tool) {
    const suggestions = r.ranked.filter((x) => x.score > 0).map((x) => TOOLS[x.tool].examples[0]);
    return { kind: "none", suggestions: (suggestions.length ? suggestions : ["Kis cheez ki kami hai?", "Aaj kitni bikri hui?", "Kiska paisa sabse zyada atka hai?", "Kuch gadbad to nahi hai?"]).slice(0, 4) };
  }
  const slots: Slots = {
    shopId: sl.shopId ?? (followUp ? prev!.slots.shopId : undefined),
    productId: sl.productId ?? (followUp ? prev!.slots.productId : undefined),
    userId: sl.userId,
    days: sl.days,
    period: periodFrom(sl.roman, ctx.now, DEFAULT_PERIOD[tool] ?? 7),
  };
  if (followUp && !/\b(aaj|aj|kal|hafte|week|mahine|month|din)\b/.test(sl.roman) && prev!.slots.period) slots.period = prev!.slots.period;
  const out = tools[tool](ctx, slots, lang);
  return { kind: "answer", answer: { ...out, tool, slots }, score: followUp ? 3 : r.score, question: r.question };
}

/** Sample questions for the help chips. */
export const SAMPLE_QUESTIONS = ["Mere dukan mein kis cheez ki kami hai jo jaldi le leni chahiye?", "Is hafte sabse zyada kya bika?", "Kiska paisa sabse zyada atka hai?", "Kaun si dukan ne kaafi din se order nahi diya?", "Amit ne aaj kya kiya?", "Kuch gadbad to nahi hai?"];
