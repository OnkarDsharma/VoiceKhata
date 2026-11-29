import Fuse from "fuse.js";
import type { Product, Retailer } from "@/lib/types";
import { phonetic, romanize } from "./normalize";

export interface MatchResult {
  id: string | null;
  /** 0..1, higher is better */
  confidence: number;
  source: "learned" | "fuzzy" | "none";
  alternatives: string[];
  /** confidence of each alternative, same order */
  altConfidence?: number[];
}

interface Entry { id: string; k: string }

export interface Matcher {
  matchProduct(phrase: string): MatchResult;
  matchRetailer(phrase: string): MatchResult;
  /** learned local unit words ("bandal") */
  extraUnits: Set<string>;
  /** learned business expressions ("khata mein daal do" → credit) */
  phrases: { key: string; meaning: string }[];
}

const STRIP_RETAILER = new Set(["ji", "bhai", "sahab", "saab", "sir", "bhaiya", "wale", "wala", "ke", "ka", "ki", "yahan", "dukan"]);

function buildIndex(entries: Entry[]) {
  return new Fuse(entries, { keys: ["k"], includeScore: true, threshold: 0.5, ignoreLocation: true, minMatchCharLength: 2 });
}

function search(index: Fuse<Entry>, q: string): { id: string; score: number }[] {
  if (!q.trim()) return [];
  const res = index.search(q);
  const best = new Map<string, number>();
  for (const r of res) {
    const s = r.score ?? 1;
    // penalise big length mismatch (e.g. "parle" vs "parle g family pack")
    const lenPenalty = Math.min(0.25, Math.abs(r.item.k.length - q.length) / Math.max(q.length, r.item.k.length) * 0.25);
    const score = s + lenPenalty;
    if (!best.has(r.item.id) || best.get(r.item.id)! > score) best.set(r.item.id, score);
  }
  return [...best.entries()].map(([id, score]) => ({ id, score })).sort((a, b) => a.score - b.score);
}

export function aliasKey(phrase: string) {
  return phonetic(phrase).split(" ").filter((w) => !["vala", "vali", "vale", "ka", "ki", "ke"].includes(w)).join(" ").trim();
}

export function createMatcher(
  products: Product[],
  retailers: Retailer[],
  learned: { product: Record<string, string>; retailer: Record<string, string>; units?: { key: string }[]; phrases?: { key: string; meaning: string }[] },
): Matcher {
  const pEntries: Entry[] = products.flatMap((p) =>
    [p.name, `${p.brand} ${p.name}`, romanize(p.nameHi), ...p.aliases].map((s) => ({ id: p.id, k: phonetic(s) })),
  );
  const rEntries: Entry[] = retailers.flatMap((r) =>
    [r.name, r.owner, romanize(r.nameHi), ...r.aliases].map((s) => ({ id: r.id, k: phonetic(s) })),
  );
  const pIndex = buildIndex(pEntries);
  const rIndex = buildIndex(rEntries);

  const learnedP = Object.fromEntries(Object.entries(learned.product).map(([k, v]) => [aliasKey(k), v]));
  const learnedR = Object.fromEntries(Object.entries(learned.retailer).map(([k, v]) => [aliasKey(k), v]));

  function run(phrase: string, index: Fuse<Entry>, learnedMap: Record<string, string>, strip?: Set<string>): MatchResult {
    const key = aliasKey(phrase);
    if (!key) return { id: null, confidence: 0, source: "none", alternatives: [] };
    const results = () => {
      let q = phonetic(phrase);
      if (strip) q = q.split(" ").filter((w) => !strip.has(w)).join(" ");
      return search(index, q);
    };
    if (learnedMap[key]) {
      const rs = results().filter((r) => r.id !== learnedMap[key]).slice(0, 4);
      return { id: learnedMap[key], confidence: 1, source: "learned", alternatives: rs.map((r) => r.id), altConfidence: rs.map((r) => Math.max(0, 1 - r.score)) };
    }
    const res = results();
    if (!res.length) return { id: null, confidence: 0, source: "none", alternatives: [] };
    const top = res[0];
    const confidence = Math.max(0, Math.min(1, 1 - top.score));
    return {
      id: confidence >= 0.45 ? top.id : null,
      confidence,
      source: confidence >= 0.45 ? "fuzzy" : "none",
      alternatives: res.slice(confidence >= 0.45 ? 1 : 0, 5).map((r) => r.id),
      altConfidence: res.slice(confidence >= 0.45 ? 1 : 0, 5).map((r) => Math.max(0, 1 - r.score)),
    };
  }

  return {
    matchProduct: (phrase) => run(phrase, pIndex, learnedP),
    matchRetailer: (phrase) => run(phrase, rIndex, learnedR, STRIP_RETAILER),
    extraUnits: new Set((learned.units ?? []).map((u) => u.key)),
    phrases: learned.phrases ?? [],
  };
}
