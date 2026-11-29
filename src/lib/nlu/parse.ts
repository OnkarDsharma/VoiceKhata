// Rule-based intent + entity parser. Pure function: no UI, no storage.
// parse("Sharma ji ko 10 peti Parle-G aur 5 Maggi, Verma ne 2000 diye", matcher)
//   → [order(Sharma, [Parle-G×10, Maggi×5]), payment(Verma, 2000)]

import type { Matcher, MatchResult } from "./match";
import { normalize, type Token } from "./normalize";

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
  | { kind: "order"; retailer: RetailerRef; items: ParsedItem[] }
  | { kind: "payment"; retailer: RetailerRef; amount: number | null; mode: "cash" | "upi" | "cheque" }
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
const FILLERS = new Set([
  "ko", "ke", "liye", "ka", "ki", "ne", "order", "bhejo", "bhej", "bhejna", "bhejiye", "dena", "de", "dedo", "do", "dijiye",
  "chahiye", "likho", "likh", "lo", "daal", "dal", "karo", "kar", "please", "plz", "bhi", "wala", "wali", "wale", "vala", "vali",
  "hai", "hain", "the", "a", "an", "of", "for", "to", "send", "add", "aaj", "abhi", "jaldi", "mera", "humko", "unko", "inko",
  "yahan", "pe", "par", "me", "mein", "se", "saath", "sath", "ek", "sir", "bhaiya", "haan", "ji",
]);
const PAYMENT_WORDS = new Set(["diye", "diya", "di", "jama", "paid", "pay", "payment", "received", "mile", "mila", "mili", "chukaye", "chukaya", "bhare", "bhara", "aaye", "aaya", "aya"]);
const DUES_WORDS = new Set(["baki", "baaki", "bakaya", "udhar", "udhaar", "dues", "due", "outstanding", "pending", "balance", "hisab", "lena"]);
const STOCK_WORDS = new Set(["stock", "bacha", "bache", "bachi", "khatam", "inventory", "maal", "godown"]);
const BRIEFING_PHRASES = ["aaj ka hisab", "briefing", "summary", "report", "kaisa raha", "kya haal", "din kaisa", "business kaisa", "aaj kya"];
const MODE_WORDS: Record<string, "cash" | "upi" | "cheque"> = {
  cash: "cash", nakad: "cash", naqad: "cash", nagad: "cash", upi: "upi", gpay: "upi", phonepe: "upi", paytm: "upi", online: "upi",
  google: "upi", cheque: "cheque", check: "cheque", chek: "cheque",
};
const RETAILER_MARKERS = new Set(["ko", "ne", "ka", "ki", "ke"]);

const words = (ts: Token[]) => ts.filter((t): t is { t: "word"; v: string } => t.t === "word").map((t) => t.v);
const hasAny = (ts: Token[], set: Set<string>) => words(ts).some((w) => set.has(w));

function splitClauses(tokens: Token[]): Token[][] {
  const out: Token[][] = [[]];
  for (const t of tokens) {
    if (t.t === "word" && SEPARATORS.has(t.v)) { if (out[out.length - 1].length) out.push([]); continue; }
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
  for (const t of tokens) {
    if (t.t === "num") {
      if (cur.qty !== undefined) push();
      cur.qty = t.v;
      if (!cur.words.length) cur.qtyFirst = true;
      continue;
    }
    const w = t.v;
    if (UNITS.has(w)) { if (cur.unit && cur.words.length) push(); cur.unit = w; continue; }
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
    const phrase = s.words.join(" ");
    const match = m.matchProduct(phrase);
    items.push({ phrase, productId: match.id, qty: s.qty && s.qty > 0 ? s.qty : 1, qtyGuessed: !s.qty, unitWord: s.unit, match });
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

export function parse(text: string, m: Matcher): ParseResult {
  const { roman, tokens } = normalize(text);
  if (!tokens.length) return { roman, commands: [] };
  const whole = wholeIntent(roman, tokens, m, text);
  if (whole) return { roman, commands: [whole] };
  const flat = roman.replace(/aa+/g, "a");
  if (BRIEFING_PHRASES.some((p) => flat.includes(p.replace(/aa+/g, "a")))) return { roman, commands: [{ kind: "briefing" }] };

  const commands: Command[] = [];
  let lastOrder: Extract<Command, { kind: "order" }> | null = null;

  for (const clause of splitClauses(tokens)) {
    const nums = clause.filter((t) => t.t === "num") as { t: "num"; v: number }[];

    // --- payment: "Verma ne 2000 diye", "Gupta se 5 hazar mile UPI"
    if (hasAny(clause, PAYMENT_WORDS) && !hasAny(clause, DUES_WORDS)) {
      const { ref } = findRetailer(clause, m, false);
      const mode = words(clause).map((w) => MODE_WORDS[w]).find(Boolean) ?? "cash";
      const amount = nums.length ? Math.max(...nums.map((n) => n.v)) : null;
      commands.push({ kind: "payment", retailer: ref ?? { phrase: "", retailerId: null, match: { id: null, confidence: 0, source: "none", alternatives: [] } }, amount, mode });
      lastOrder = null;
      continue;
    }
    // --- dues: "Sharma ka kitna baaki hai?", "udhaar kitna hai"
    if (hasAny(clause, DUES_WORDS)) {
      const { ref } = findRetailer(clause, m, true);
      commands.push({ kind: "dues", retailer: ref?.retailerId ? ref : null });
      lastOrder = null;
      continue;
    }
    // --- stock: "Maggi kitna bacha hai", "stock kam kya hai"
    if (hasAny(clause, STOCK_WORDS) || (words(clause).includes("kitna") && !nums.length)) {
      const p = findProduct(clause, m);
      commands.push({ kind: "stock", ...p });
      lastOrder = null;
      continue;
    }
    // --- order (default)
    const { ref, rest, hadMarker } = findRetailer(clause, m, lastOrder !== null);
    const items = extractItems(rest, m);
    if (ref && (hadMarker || !lastOrder || ref.retailerId !== lastOrder.retailer.retailerId)) {
      lastOrder = { kind: "order", retailer: ref, items };
      commands.push(lastOrder);
    } else if (lastOrder) {
      lastOrder.items.push(...items);
    } else if (items.length) {
      lastOrder = { kind: "order", retailer: { phrase: "", retailerId: null, match: { id: null, confidence: 0, source: "none", alternatives: [] } }, items };
      commands.push(lastOrder);
    }
  }

  const cleaned = commands.filter((c) => c.kind !== "order" || c.items.length > 0 || c.retailer.retailerId);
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
