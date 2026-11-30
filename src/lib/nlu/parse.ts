// Rule-based intent + entity parser. Pure function: no UI, no storage.
// parse("Sharma ji ko 10 peti Parle-G aur 5 Maggi, Verma ne 2000 diye", matcher)
//   → [order(Sharma, [Parle-G×10, Maggi×5]), payment(Verma, 2000)]

import type { Matcher, MatchResult } from "./match";
import { normalize, romanize, tokenize, type Token } from "./normalize";
import { aliasKey } from "./match";

export interface ParsedItem {
  phrase: string;
  productId: string | null;
  qty: number;
  qtyGuessed: boolean;
  unitWord?: string;
  match: MatchResult;
}

export interface RetailerRef {
  phrase: string;
  retailerId: string | null;
  match: MatchResult;
}

export type Command =
  | {
      kind: "order"; retailer: RetailerRef; items: ParsedItem[];
      /** "Maggi mat daalna" — explicitly not to be included */
      excluded: { phrase: string; productId: string | null }[];
      /** "pichhli baar wala maal" — copy this retailer's last order */
      repeat?: boolean;
      /** "bill banana hai" / "make a bill" — start a bill even before shop or items are said */
      newBill?: boolean;
      /** retailer came from context ("unko", or the previous sentence), not named */
      retailerInferred?: boolean;
      /** from learned business expressions */
      terms?: "credit" | "cash" | "upi";
      urgent?: boolean;
      /** the expressions that set them, for explanation */
      phrasesUsed?: { phrase: string; meaning: string }[];
    }
  | {
      kind: "payment"; retailer: RetailerRef; amount: number | null; mode: "cash" | "upi" | "cheque";
      /** "purane udhaar mein laga dena" */
      allocation?: "oldest";
      retailerInferred?: boolean;
    }
  | { kind: "dues"; retailer: RetailerRef | null }
  | { kind: "stock"; productId: string | null; phrase: string }
  | { kind: "briefing" }
  | { kind: "visit"; retailer: RetailerRef; outcome: "no_order" | "follow_up" | "closed"; followUpDays: number | null; note: string }
  | { kind: "delivery"; retailer: RetailerRef; cash: number | null; failed: boolean; mode: "cash" | "upi" | "cheque" }
  | { kind: "unknown"; text: string };

export interface ParseResult {
  roman: string;
  commands: Command[];
}

const SEPARATORS = new Set(["aur", "and", ",", "phir", "then", "also", "tatha", "plus"]);
const UNITS = new Set([
  "carton", "cartons", "cartoon", "karton", "peti", "petti", "box", "boxes", "baksa", "dabba", "dibba", "dibbe", "dabbe",
  "packet", "packets", "pkt", "pack", "bag", "bags", "bori", "bora", "katta", "kattа", "crate", "crates", "case", "cases",
  "darjan", "dozen", "piece", "pieces", "pcs", "nag", "patti", "strip", "ladi", "unit", "units",
]);
const FILLER_SET = new Set([
  "ko", "ke", "liye", "ka", "ki", "ne", "order", "bhejo", "bhej", "bhejna", "bhejiye", "dena", "de", "dedo", "do", "dijiye",
  "chahiye", "likho", "likh", "lo", "daal", "dal", "karo", "kar", "please", "plz", "bhi", "wala", "wali", "wale", "vala", "vali",
  "hai", "hain", "the", "a", "an", "of", "for", "to", "send", "add", "aaj", "abhi", "jaldi", "mera", "humko", "unko", "inko",
  "yahan", "pe", "par", "me", "mein", "se", "saath", "sath", "ek", "sir", "bhaiya", "haan", "ji", "bhai", "daalna", "dalna", "dalo", "daalo",
  "bhejna", "dena", "dijiye", "dedena", "rakhna", "rakho", "arre", "are", "suno", "sun", "accha", "acha", "toh", "to", "bhi", "aap", "zara",
  "ab", "now", "today", "more", "extra", "rupaye", "rupees", "rupee", "rs",
  // "Agrawal ka bill banao" / "make a bill for Agrawal": asking for a bill, not naming a product
  "bill", "bil", "invoice", "challan", "parchi", "banao", "banaao", "banado", "banaado", "bana", "banaiye", "banaye", "banana", "banaana", "banaanaa", "banake", "banaa", "banaun", "banaaun", "banani", "banaani",
  "make", "create", "generate", "new", "naya", "nayi", "with", "containing", "items",
  // "Sharma ji ki dukaan", "2 Colgate 1 Vim bar inka bill banana hai": the shop and "these", not products
  "dukan", "dukkan", "shop", "inka", "inke", "inki", "iska", "iske", "iski", "unka", "unke", "unki", "karna", "karni", "maal", "mal", "saman",
]);
/** Fillers, also as Hindi speech comes out after romanising (इनका → inakaa, दुकान → dukaan), compared with aa → a folded */
const FILLERS = { has: (w: string) => FILLER_SET.has(w) || FILLER_SET.has(w.replace(/aa+/g, "a")) || FILLER_SET.has(w.replace(/aa+/g, "a").replace(/a(?=[kn][aei]?$)/, "")) };
/** Words that finish a shop's name: "Agrawal trader", "Sharma general store", "Jain mart" */
/** "bill banana hai", "bill banao", "naya bill", "make a bill" — after aa→a folding */
const NEW_BILL_RE = /\b(bill|bil|invoice|parchi|challan)\b.*\b(ban[a-z]*|bnan?[a-z]*|bnw[a-z]*|kar(na|ni|o|do|dijiye)|make|create|generate|likh[a-z]*|kaat[a-z]*|kat[a-z]*)\b|\b(make|create|generate|new|naya|nayi)\b.*\b(bill|bil|invoice)\b/;
/** "kitne bill bane", "aakhri bill dikhao" — questions about bills already made */
const BILL_QUESTION_RE = /\b(kitne|kitna|kitni|kaunse|kaunsa|kaun|dikhao|dikha|batao|show|last|akhri|pichhla|pichla|how many)\b/;
const SHOP_NAME_WORDS = new Set([
  "trader", "traders", "tradars", "trading", "store", "stores", "kirana", "general", "mart", "provision", "provisions", "bhandar", "brothers", "bros",
  "dairy", "super", "supermart", "agency", "agencies", "enterprises", "and", "sons",
  // as Hindi speech comes out after romanising (किराना → kiraanaa, ट्रेडर्स → tredars …), compared with aa → a folded
  "tredar", "tredars", "janaral", "janral", "provizan", "bradars", "deyari", "deyaree", "supar", "ejensi", "ejensee", "stor",
  // "Gupta Kirana ji", "Khan bhai", "Soni sahab": respect words after the name
  "ji", "jee", "sahab", "saheb", "bhai", "bhaiya", "seth",
]);
const isShopNameWord = (w: string) => SHOP_NAME_WORDS.has(w) || SHOP_NAME_WORDS.has(w.replace(/aa+/g, "a"));
const PAYMENT_WORDS = new Set(["diye", "diya", "di", "jama", "paid", "pay", "payment", "received", "mile", "mila", "mili", "chukaye", "chukaya", "bhare", "bhara", "aaye", "aaya", "aya", "gave", "given", "deposited", "deposit", "collected", "receive"]);
/** "Sharma ke udhaar se 1000 kam karo" — knocking money off a shop's dues is a payment */
const REDUCE_WORDS = new Set(["kam", "ghata", "ghatao", "ghatado", "ghatana", "deduct", "minus", "less", "reduce", "cut", "kaat", "kaato", "kato", "kaatna", "katna"]);
const QUESTION_WORDS = new Set(["kitna", "kitne", "kitni", "kya", "how", "much", "kab", "what"]);
const DUES_WORDS = new Set(["baki", "baaki", "bakaya", "udhar", "udhaar", "dues", "due", "outstanding", "pending", "balance", "hisab", "lena"]);
const STOCK_WORDS = new Set(["stock", "bacha", "bache", "bachi", "khatam", "inventory", "maal", "godown"]);
const BRIEFING_PHRASES = ["aaj ka hisab", "briefing", "summary", "report", "kaisa raha", "kya haal", "din kaisa", "business kaisa", "aaj kya"];
const MODE_WORDS: Record<string, "cash" | "upi" | "cheque"> = {
  cash: "cash", nakad: "cash", naqad: "cash", nagad: "cash", upi: "upi", gpay: "upi", phonepe: "upi", paytm: "upi", online: "upi",
  google: "upi", cheque: "cheque", check: "cheque", chek: "cheque",
};
const RETAILER_MARKERS = new Set(["ko", "ne", "ka", "ki", "ke"]);
const NEG_WORDS = new Set(["mat", "nahi", "nahin", "na", "mana", "bina", "chhod", "chhodo", "chod", "chodo", "hatao", "hata", "cancel", "nikalo", "nikal", "minus"]);
/** Pronouns that point back at the shop already mentioned: "unke 1500 mile", "unko 5 maggi" */
const PRONOUNS = new Set(["unke", "unka", "unki", "unko", "inke", "inka", "inki", "inko", "unhone", "inhone", "usne", "uske", "usko", "isko", "unse", "inse", "wahi", "vahi"]);
const ALLOCATE_RE = /\b(laga|lagao|lagana|adjust|kaat|kato|jod|jodo|jama kar)\w*\b/;
const REPEAT_RE = /\b(pichh?li|pichh?le|last)\s?(baar|bar|time|wala|wali|order|jaisa|jaise)|\bwahi (order|maal|saman|sab)\b|\bsame (order|as last)\b|\brepeat\b|\bdobara\b/;

const words = (ts: Token[]) => ts.filter((t): t is { t: "word"; v: string } => t.t === "word").map((t) => t.v);
const hasAny = (ts: Token[], set: Set<string>) => words(ts).some((w) => set.has(w));

const MORE_WORDS = new Set(["aur", "and", "plus"]);
/**
 * "aur" also means "more": "Sharma ne 1000 aur diye", "Sharma ne aaj aur 1000 diye".
 * Keep it inside the clause when it sits in a payment ("…1000 aur diye") instead of joining two commands.
 */
function moreNotAnd(tokens: Token[], i: number, current: Token[]): boolean {
  // "1000 aur diye" / "1000 aur de diye": number, then straight to the payment verb
  const soon = tokens.slice(i + 1, i + 3);
  if (soon.some((x) => x.t === "word" && PAYMENT_WORDS.has(x.v)) && soon.every((x) => x.t === "word") && current.some((t) => t.t === "num")) return true;
  // "Sharma ne aaj aur 1000 diye": shop said, amount + verb follow before the next separator
  if (current.some((t) => t.t === "num")) return false;
  const rest: Token[] = [];
  for (let j = i + 1; j < tokens.length; j++) { const x = tokens[j]; if (x.t === "word" && SEPARATORS.has(x.v)) break; rest.push(x); }
  return current.some((t) => t.t === "word" && (t.v === "ne" || PRONOUNS.has(t.v))) && rest.some((t) => t.t === "num") && hasAny(rest, PAYMENT_WORDS);
}

function splitClauses(tokens: Token[]): Token[][] {
  const out: Token[][] = [[]];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.t === "word" && SEPARATORS.has(t.v)) {
      if (!(MORE_WORDS.has(t.v) && moreNotAnd(tokens, i, out[out.length - 1]))) { if (out[out.length - 1].length) out.push([]); }
      continue;
    }
    out[out.length - 1].push(t);
  }
  return out.filter((c) => c.length);
}

/** Find a retailer mention in a clause. Returns it plus the clause with retailer tokens removed. */
function findRetailer(clause: Token[], m: Matcher, strict: boolean): { ref: RetailerRef | null; rest: Token[]; hadMarker: boolean } {
  const markerIdx = clause.findIndex((t, i) => t.t === "word" && RETAILER_MARKERS.has(t.v) && i > 0 && clause[i - 1].t === "word");
  const candidates: { start: number; end: number }[] = [];
  if (markerIdx > 0) {
    // window of words immediately before the marker
    let s = markerIdx;
    while (s > 0 && clause[s - 1].t === "word" && markerIdx - s < 4 && !UNITS.has((clause[s - 1] as { v: string }).v)) s--;
    for (let a = s; a < markerIdx; a++) candidates.push({ start: a, end: markerIdx });
  }
  // also windows at the start of the clause
  for (let len = 1; len <= 4; len++) {
    const win = clause.slice(0, len);
    if (win.every((t) => t.t === "word" && !RETAILER_MARKERS.has(t.v) && !UNITS.has(t.v))) candidates.push({ start: 0, end: len });
  }
  let best: { ref: RetailerRef; start: number; end: number } | null = null;
  for (const c of candidates) {
    const phrase = words(clause.slice(c.start, c.end)).join(" ");
    if (!phrase || words(clause.slice(c.start, c.end)).every((w) => FILLERS.has(w) || UNITS.has(w))) continue;
    const match = m.matchRetailer(phrase);
    const threshold = c.end === markerIdx ? 0.5 : strict ? 0.72 : 0.6;
    if (!match.id || match.confidence < threshold) continue;
    if (!best || match.confidence > best.ref.match.confidence || (match.confidence === best.ref.match.confidence && c.end - c.start > best.end - best.start)) {
      best = { ref: { phrase, retailerId: match.id, match }, start: c.start, end: c.end };
    }
  }
  if (!best) {
    // marker but nothing matched: keep phrase so the UI can ask
    if (markerIdx > 0) {
      let s = markerIdx;
      while (s > 0 && clause[s - 1].t === "word" && markerIdx - s < 3) s--;
      const phrase = words(clause.slice(s, markerIdx)).join(" ");
      const nextIsItems = clause[markerIdx].t === "word" && ["ko", "ne"].includes((clause[markerIdx] as { v: string }).v);
      if (nextIsItems && phrase) {
        const match = m.matchRetailer(phrase);
        return { ref: { phrase, retailerId: null, match }, rest: [...clause.slice(0, s), ...clause.slice(markerIdx + 1)], hadMarker: true };
      }
    }
    return { ref: null, rest: clause, hadMarker: false };
  }
  let end = best.end;
  // "Agrawal trader …": the rest of the shop's name, so "trader" isn't read as a product
  while (end < clause.length && end - best.start < 5 && clause[end].t === "word" && isShopNameWord((clause[end] as { v: string }).v)) end++;
  // "khan bhai ko", "gupta kirana ke liye": absorb words up to the marker
  if (markerIdx > 0 && end < markerIdx && markerIdx - end <= 2 && clause.slice(end, markerIdx).every((t) => t.t === "word")) end = markerIdx;
  if (clause[end] && clause[end].t === "word" && RETAILER_MARKERS.has((clause[end] as { v: string }).v)) end++;
  // "ke liye"
  if (clause[end] && clause[end].t === "word" && (clause[end] as { v: string }).v === "liye") end++;
  return { ref: best.ref, rest: [...clause.slice(0, best.start), ...clause.slice(end)], hadMarker: markerIdx > 0 };
}

/** Split a clause into item segments: [qty] [unit] product…  or  product… qty [unit] */
function extractItems(tokens: Token[], m: Matcher): ParsedItem[] {
  type Seg = { qty?: number; unit?: string; words: string[]; qtyFirst: boolean };
  const segs: Seg[] = [];
  let cur: Seg = { words: [], qtyFirst: false };
  const push = () => { if (cur.words.length || cur.qty !== undefined) segs.push(cur); cur = { words: [], qtyFirst: false }; };
  let correcting = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.t === "num") {
      // "10 peti, nahi nahi 12 peti" / "das nahi baarah": the new number replaces the old one
      if (correcting && cur.qty !== undefined) { cur.qty = t.v; correcting = false; continue; }
      correcting = false;
      if (cur.qty !== undefined) push();
      cur.qty = t.v;
      if (!cur.words.length) cur.qtyFirst = true;
      continue;
    }
    const w = t.v;
    if (NEG_WORDS.has(w) && tokens.slice(i + 1).some((x) => x.t === "num")) { correcting = true; continue; }
    if (UNITS.has(w) || m.extraUnits.has(w)) {
      // "3 carton pila packet": a unit word that belongs to a learned product name
      if (cur.words.length && m.matchProduct(`${cur.words.join(" ")} ${w}`).source === "learned") { cur.words.push(w); continue; }
      if (cur.unit && cur.words.length) push();
      cur.unit = w;
      continue;
    }
    if (FILLERS.has(w)) continue;
    if (cur.qty !== undefined && cur.words.length && !cur.qtyFirst) push();
    cur.words.push(w);
  }
  push();
  const items: ParsedItem[] = [];
  for (const s of segs) {
    if (!s.words.length) {
      // a bare number after an item: "maggi 5" handled above; dangling qty → attach to previous if it had none
      const prev = items[items.length - 1];
      if (prev && prev.qtyGuessed && s.qty) { prev.qty = s.qty; prev.qtyGuessed = false; }
      continue;
    }
    let phrase = s.words.join(" ");
    let match = m.matchProduct(phrase);
    let unitWord = s.unit;
    // learned vocabulary may include a unit word: "pila packet" = Maggi
    if (s.unit && match.source !== "learned") {
      const withUnit = m.matchProduct(`${phrase} ${s.unit}`);
      if (withUnit.source === "learned") { match = withUnit; phrase = `${phrase} ${s.unit}`; unitWord = undefined; }
    }
    items.push({ phrase, productId: match.id, qty: s.qty && s.qty > 0 ? s.qty : 1, qtyGuessed: !s.qty, unitWord, match });
  }
  return items;
}

function findProduct(tokens: Token[], m: Matcher): { productId: string | null; phrase: string } {
  const ws = words(tokens).filter((w) => !FILLERS.has(w) && !STOCK_WORDS.has(w) && !UNITS.has(w) && !["kitna", "kitne", "kitni", "kya", "how", "much", "many", "hai", "is", "left", "kam"].includes(w));
  if (!ws.length) return { productId: null, phrase: "" };
  const phrase = ws.join(" ");
  const match = m.matchProduct(phrase);
  return { productId: match.confidence >= 0.5 ? match.id : null, phrase };
}

/** Last resort for payments: a shop named anywhere in the clause ("received 1000 from Gupta"). */
function retailerAnywhere(clause: Token[], m: Matcher): RetailerRef | null {
  const ws = words(clause);
  let best: RetailerRef | null = null;
  for (let len = 3; len >= 1; len--) {
    for (let a = 0; a + len <= ws.length; a++) {
      const win = ws.slice(a, a + len);
      if (win.some((w) => FILLERS.has(w) || PAYMENT_WORDS.has(w) || MODE_WORDS[w] || REDUCE_WORDS.has(w) || DUES_WORDS.has(w))) continue;
      const match = m.matchRetailer(win.join(" "));
      if (match.id && match.confidence >= 0.72 && (!best || match.confidence > best.match.confidence)) best = { phrase: win.join(" "), retailerId: match.id, match };
    }
  }
  return best;
}

const NONE_REF: RetailerRef = { phrase: "", retailerId: null, match: { id: null, confidence: 0, source: "none", alternatives: [] } };
const DELIVERY_RE = /\b(deliver\w*|pahu?n?ch\w*|utar\w*|utra|maal de diya|maal pahu?n?cha)\b/;
const DELIVERY_FAIL_RE = /\b(nahi hua|nahi ho paya|wapas|return|vapas|band tha|mana kar)\b/;
const VISIT_RE = /\b(visit\w*|follow ?up|dukan band|shop band|band thi|band tha|order nahi|nahi diya order|kal order|baad me order|baad mein order|kal aana|parso)\b/;

/** Whole-utterance intents that shouldn't be split into clauses. */
function wholeIntent(roman: string, tokens: Token[], m: Matcher, text: string): Command | null {
  const nums = (tokens.filter((t) => t.t === "num") as { t: "num"; v: number }[]).map((n) => n.v);
  if (DELIVERY_RE.test(roman)) {
    const { ref } = findRetailer(tokens.filter((t) => t.t === "word"), m, false);
    const mode = words(tokens).map((w) => MODE_WORDS[w]).find(Boolean) ?? "cash";
    return { kind: "delivery", retailer: ref ?? NONE_REF, cash: nums.length ? Math.max(...nums) : null, failed: DELIVERY_FAIL_RE.test(roman), mode };
  }
  if (VISIT_RE.test(roman) && !nums.length) {
    const { ref } = findRetailer(tokens, m, false);
    const closed = /\b(band)\b/.test(roman);
    const followUpDays = /\bparso\b/.test(roman) ? 2 : /\b(agle hafte|next week)\b/.test(roman) ? 7 : /\b(kal|tomorrow)\b/.test(roman) ? 1 : null;
    const outcome = closed ? "closed" : followUpDays || /follow/.test(roman) ? "follow_up" : "no_order";
    return { kind: "visit", retailer: ref ?? NONE_REF, outcome, followUpDays: followUpDays ?? (outcome === "follow_up" ? 1 : null), note: text.trim() };
  }
  return null;
}

/** Find learned business expressions, remove them from the text, and return their meanings. */
function extractPhrases(roman: string, m: Matcher) {
  if (!m.phrases.length) return { roman, found: [] as { key: string; meaning: string }[] };
  let ws = roman.split(" ");
  const found: { key: string; meaning: string }[] = [];
  for (const ph of [...m.phrases].sort((a, b) => b.key.split(" ").length - a.key.split(" ").length)) {
    const n = ph.key.split(" ").length;
    for (let i = 0; i + n <= ws.length; i++) {
      if (aliasKey(ws.slice(i, i + n).join(" ")) === ph.key) {
        found.push(ph);
        ws = [...ws.slice(0, i), ",", ...ws.slice(i + n)];
        break;
      }
    }
  }
  return { roman: ws.join(" "), found };
}

export function parse(text: string, m: Matcher): ParseResult {
  const pre = extractPhrases(romanize(text), m);
  const roman = pre.roman;
  const tokens = tokenize(roman);
  if (!tokens.length) return { roman, commands: [] };
  const whole = wholeIntent(roman, tokens, m, text);
  if (whole) return { roman, commands: [whole] };
  const flat = roman.replace(/aa+/g, "a");
  if (BRIEFING_PHRASES.some((p) => flat.includes(p.replace(/aa+/g, "a")))) return { roman, commands: [{ kind: "briefing" }] };
  const newBill = NEW_BILL_RE.test(flat) && !BILL_QUESTION_RE.test(flat) && !text.includes("?");

  const commands: Command[] = [];
  let lastOrder: Extract<Command, { kind: "order" }> | null = null;
  let lastRetailer: RetailerRef | null = null; // for "unke", "unko"
  const NONE: RetailerRef = { phrase: "", retailerId: null, match: { id: null, confidence: 0, source: "none", alternatives: [] } };
  const pronoun = (c: Token[]) => words(c).some((w) => PRONOUNS.has(w));

  for (const clause of splitClauses(tokens)) {
    const nums = clause.filter((t) => t.t === "num") as { t: "num"; v: number }[];
    const text = words(clause).join(" ");
    const prev = commands[commands.length - 1];

    // --- "purane udhaar mein laga dena": an instruction for the payment just mentioned
    if (prev?.kind === "payment" && !nums.length && ALLOCATE_RE.test(text)) {
      prev.allocation = "oldest";
      continue;
    }
    // --- payment: "Verma ne 2000 diye", "unke 1500 cash bhi mile hain"
    // An amount next to a payment word is money in even when "udhaar/dues" is said too ("1000 diye, udhaar update karo"),
    // and "udhaar se 1000 kam karo" knocks money off the dues — unless it is really a question ("kitna baaki hai?").
    const asking = hasAny(clause, QUESTION_WORDS) || text.includes("?");
    const paidIn = hasAny(clause, PAYMENT_WORDS) && (!hasAny(clause, DUES_WORDS) || (nums.length > 0 && !asking)) && !(hasAny(clause, NEG_WORDS) && !nums.length);
    const knockedOff = nums.length > 0 && !asking && hasAny(clause, REDUCE_WORDS) && (hasAny(clause, DUES_WORDS) || !findProduct(findRetailer(clause, m, false).rest, m).productId);
    if (paidIn || knockedOff) {
      const ref = findRetailer(clause, m, false).ref ?? retailerAnywhere(clause, m);
      const mode = words(clause).map((w) => MODE_WORDS[w]).find(Boolean) ?? "cash";
      const amount = nums.length ? Math.max(...nums.map((n) => n.v)) : null;
      const inferred: boolean = !ref?.retailerId && !!lastRetailer?.retailerId && (pronoun(clause) || commands.length > 0);
      const retailer: RetailerRef = ref?.retailerId ? ref : inferred ? lastRetailer! : ref ?? NONE;
      commands.push({ kind: "payment", retailer, amount, mode, ...(inferred ? { retailerInferred: true } : {}), ...(ALLOCATE_RE.test(text) ? { allocation: "oldest" as const } : {}) });
      if (retailer.retailerId) lastRetailer = retailer;
      continue;
    }
    // --- dues: "Sharma ka kitna baaki hai?", "udhaar kitna hai"
    if (hasAny(clause, DUES_WORDS)) {
      const { ref } = findRetailer(clause, m, true);
      // "Sharma ne 1000 diye, ab kitna baaki hai?" — the payment card already shows the balance after this payment
      if (prev?.kind === "payment" && (!ref?.retailerId || ref.retailerId === prev.retailer.retailerId)) continue;
      const r = ref?.retailerId ? ref : pronoun(clause) && lastRetailer?.retailerId ? lastRetailer : null;
      commands.push({ kind: "dues", retailer: r });
      lastOrder = null;
      continue;
    }
    // --- stock: "Maggi kitna bacha hai", "stock kam kya hai"
    if (!REPEAT_RE.test(text) && (hasAny(clause, STOCK_WORDS) || (words(clause).includes("kitna") && !nums.length))) {
      const p = findProduct(clause, m);
      commands.push({ kind: "stock", ...p });
      lastOrder = null;
      continue;
    }
    // --- exclusion: "Maggi mat daalna", "bina Maggi", "Maggi cancel"
    if (hasAny(clause, NEG_WORDS) && !nums.length) {
      const ws = words(clause).filter((w) => !NEG_WORDS.has(w) && !FILLERS.has(w) && !UNITS.has(w) && !PRONOUNS.has(w));
      if (ws.length) {
        const phrase = ws.join(" ");
        const match = m.matchProduct(phrase);
        const productId = match.confidence >= 0.5 ? match.id : null;
        const target = lastOrder ?? ([...commands].reverse().find((c) => c.kind === "order") as Extract<Command, { kind: "order" }> | undefined) ?? null;
        if (target) {
          target.excluded.push({ phrase, productId });
          if (productId) target.items = target.items.filter((i) => i.productId !== productId);
        } else {
          lastOrder = { kind: "order", retailer: lastRetailer ?? NONE, items: [], excluded: [{ phrase, productId }] };
          commands.push(lastOrder);
        }
      }
      continue;
    }
    // --- order (default)
    const found = findRetailer(clause, m, lastOrder !== null);
    let { ref, rest } = found;
    const { hadMarker } = found;
    // "make a bill for Agrawal traders": the shop comes after "for"
    if (!ref) {
      const at = clause.findIndex((t) => t.t === "word" && (t.v === "for" || t.v === "to"));
      if (at >= 0) {
        const after = findRetailer(clause.slice(at + 1), m, true);
        if (after.ref?.retailerId) { ref = after.ref; rest = [...clause.slice(0, at), ...after.rest]; }
      }
    }
    const repeat = REPEAT_RE.test(text);
    let items = repeat ? [] : extractItems(rest.filter((t) => !(t.t === "word" && PRONOUNS.has(t.v))), m);
    // chatter like "arre bhai suno": no shop, no quantity, only weak guesses → not an order
    if (!ref && !repeat && items.every((i) => i.qtyGuessed && !i.unitWord && i.match.source !== "learned" && i.match.confidence < 0.75)) items = [];
    if (!ref && !repeat && !items.length) continue;
    if (ref && (hadMarker || !lastOrder || ref.retailerId !== lastOrder.retailer.retailerId)) {
      lastOrder = { kind: "order", retailer: ref, items, excluded: [], ...(repeat ? { repeat: true } : {}) };
      commands.push(lastOrder);
      if (ref.retailerId) lastRetailer = ref;
    } else if (lastOrder) {
      lastOrder.items.push(...items);
      if (repeat) lastOrder.repeat = true;
    } else if (items.length || repeat) {
      const inferred = !!lastRetailer?.retailerId;
      lastOrder = { kind: "order", retailer: lastRetailer ?? NONE, items, excluded: [], ...(repeat ? { repeat: true } : {}), ...(inferred ? { retailerInferred: true } : {}) };
      commands.push(lastOrder);
    }
  }

  // apply business expressions to the order(s) in this utterance
  if (pre.found.length) {
    const terms = pre.found.map((f) => f.meaning).find((x) => x === "credit" || x === "cash" || x === "upi") as "credit" | "cash" | "upi" | undefined;
    const urgent = pre.found.some((f) => f.meaning === "urgent");
    for (const c of commands) if (c.kind === "order") Object.assign(c, { ...(terms ? { terms } : {}), ...(urgent ? { urgent } : {}), phrasesUsed: pre.found.map((f) => ({ phrase: f.key, meaning: f.meaning })) });
  }
  if (newBill) {
    const order = commands.find((c): c is Extract<Command, { kind: "order" }> => c.kind === "order");
    if (order) order.newBill = true;
    else if (!commands.length) commands.push({ kind: "order", retailer: NONE, items: [], excluded: [], newBill: true });
  }
  const cleaned = commands.filter((c) => c.kind !== "order" || c.items.length > 0 || c.retailer.retailerId || c.repeat || c.excluded.length || c.newBill);
  if (!cleaned.length) return { roman, commands: [{ kind: "unknown", text }] };
  return { roman, commands: cleaned };
}

const YES = ["haan", "han", "ha", "haa", "yes", "ok", "okay", "theek", "thik", "sahi", "confirm", "bilkul", "kar do", "bana do", "done", "chalega", "ji haan", "yep", "haanji", "hanji"];
const NO = ["nahi", "nahin", "na", "no", "cancel", "galat", "ruko", "mat", "rehne do", "stop"];

export function yesNo(text: string): "yes" | "no" | null {
  const r = " " + normalize(text).roman + " ";
  if (NO.some((w) => r.includes(` ${w} `))) return "no";
  if (YES.some((w) => r.includes(` ${w} `))) return "yes";
  return null;
}
