// Text normalisation for Hindi / Hinglish trade speech.
// Turns "शर्मा जी को दस पेटी पारले" or "Sharma ji ko 10 peti Parle" into
// roman tokens with numbers already resolved.

const DEVANAGARI_WORDS: Record<string, string> = {
  को: "ko", ने: "ne", के: "ke", का: "ka", की: "ki", लिए: "liye", लिये: "liye",
  दिए: "diye", दिये: "diye", दिया: "diya", दी: "di", दे: "de", दो: "do", दिजिए: "dijiye", दीजिए: "dijiye",
  पेटी: "peti", कार्टन: "carton", कार्टून: "carton", डिब्बा: "dibba", डिब्बे: "dibbe", बॉक्स: "box", बोरी: "bori",
  पैकेट: "packet", बैग: "bag", क्रेट: "crate", दर्जन: "darjan", पीस: "piece",
  बाकी: "baki", बाक़ी: "baki", बकाया: "bakaya", उधार: "udhar", कितना: "kitna", कितने: "kitne", कितनी: "kitni",
  है: "hai", हैं: "hain", और: "aur", तथा: "aur", फिर: "phir", भी: "bhi",
  रुपये: "rupaye", रुपए: "rupaye", रुपया: "rupaye", हज़ार: "hazar", हजार: "hazar", लाख: "lakh", सौ: "sau",
  जी: "ji", स्टॉक: "stock", स्टोर: "store", जमा: "jama", हां: "haan", हाँ: "haan", हा: "haan", नहीं: "nahi", नही: "nahi",
  भेजो: "bhejo", भेज: "bhej", भेजना: "bhejna", चाहिए: "chahiye", लिखो: "likho", लिख: "likh", बचा: "bacha", बचे: "bache", बची: "bachi",
  एक: "ek", तीन: "teen", चार: "char", पांच: "panch", पाँच: "panch", छह: "chhah", छः: "chhah", सात: "saat",
  आठ: "aath", नौ: "nau", दस: "das", ग्यारह: "gyarah", बारह: "barah", पंद्रह: "pandrah", बीस: "bees", पच्चीस: "pachchis",
  तीस: "tees", चालीस: "chalis", पचास: "pachas", आधा: "aadha", डेढ़: "dedh", डेढ: "dedh", ढाई: "dhai", सवा: "sawa",
  साढ़े: "sadhe", साढे: "sadhe", पौने: "paune", नकद: "nakad", नक़द: "nakad", कैश: "cash", चेक: "cheque",
  वाला: "wala", वाली: "wali", वाले: "wale", बड़ा: "bada", बडा: "bada", छोटा: "chhota", लाल: "laal", पीला: "peela",
  आज: "aaj", कल: "kal", हिसाब: "hisab", मैगी: "maggi", पारले: "parle", सर्फ: "surf", साबुन: "sabun", तेल: "tel",
  शर्मा: "sharma", गुप्ता: "gupta", वर्मा: "verma", जैन: "jain", अग्रवाल: "agrawal", पटेल: "patel", ख़ान: "khan", खान: "khan",
  यादव: "yadav", मिश्रा: "mishra", सिंह: "singh", माहेश्वरी: "maheshwari", सोनी: "soni", राठौर: "rathore", चौधरी: "choudhary", बंसल: "bansal",
};

const VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o",
};
const MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
};
const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", क़: "q", ख़: "kh", ग़: "g", ज़: "z", ड़: "d", ढ़: "dh", फ़: "f", य़: "y",
};
const DIGITS: Record<string, string> = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

/** Rough phonetic transliteration of one Devanagari word to Roman. */
export function transliterateWord(word: string): string {
  if (DEVANAGARI_WORDS[word]) return DEVANAGARI_WORDS[word];
  const chars = Array.from(word.normalize("NFC"));
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    let c = chars[i];
    if (chars[i + 1] === "़") { c = c + "़"; i++; }
    if (DIGITS[c]) { out += DIGITS[c]; continue; }
    if (VOWELS[c]) { out += VOWELS[c]; continue; }
    if (CONSONANTS[c]) {
      out += CONSONANTS[c];
      const next = chars[i + 1];
      if (next === "्") { i++; continue; }
      if (next && MATRAS[next]) { out += MATRAS[next]; i++; continue; }
      // inherent vowel; dropped at word end (schwa deletion)
      if (i < chars.length - 1 && !(chars[i + 1] === "ं" || chars[i + 1] === "ँ") ) out += "a";
      else if (chars[i + 1] === "ं" || chars[i + 1] === "ँ") out += "a";
      continue;
    }
    if (c === "ं" || c === "ँ") { out += "n"; continue; }
    if (c === "ः") { out += "h"; continue; }
    if (c === "्" || c === "़") continue;
    out += c;
  }
  return out;
}

const hasDevanagari = (s: string) => /[ऀ-ॿ]/.test(s);

/** Lowercase roman text with Devanagari transliterated and punctuation cleaned. */
export function romanize(text: string): string {
  let s = text.normalize("NFC").replace(/[।|]/g, " , ");
  if (hasDevanagari(s)) {
    s = s.replace(/[ऀ-ॿ]+/g, (w) => ` ${transliterateWord(w)} `);
  }
  s = s.toLowerCase()
    .replace(/₹\s*/g, " ")
    .replace(/rs\.?\s*(?=\d)/g, " ")
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/[-–—_/]/g, " ")
    .replace(/(\d)\.(\d)/g, "$1\u0000$2") // keep decimals like 2.5
    .replace(/[.!?;]/g, " , ") // sentence ends separate clauses
    .replace(/\u0000/g, ".")
    .replace(/[:"“”()]/g, " ")
    .replace(/,/g, " , ")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

/** Aggressive key used for fuzzy matching: collapses spelling variants. */
export function phonetic(s: string): string {
  return romanize(s)
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/aa+/g, "a").replace(/ee+|ii+/g, "i").replace(/oo+|uu+/g, "u")
    .replace(/w/g, "v").replace(/z/g, "j").replace(/q/g, "k").replace(/ph/g, "f")
    .replace(/([kgcjtdpb])h/g, "$1")
    .replace(/(.)\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- numbers ----------

const SMALL: Record<string, number> = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, tin: 3, three: 3, char: 4, chaar: 4, four: 4,
  panch: 5, paanch: 5, pach: 5, five: 5, chhah: 6, chhe: 6, chah: 6, che: 6, cheh: 6, six: 6,
  saat: 7, sat: 7, seven: 7, aath: 8, ath: 8, eight: 8, nau: 9, nine: 9,
  das: 10, dus: 10, ten: 10, gyarah: 11, gyara: 11, eleven: 11, barah: 12, bara: 12, twelve: 12,
  terah: 13, tera: 13, chaudah: 14, chauda: 14, pandrah: 15, pandra: 15, fifteen: 15,
  solah: 16, sola: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, bis: 20, twenty: 20,
  ikkis: 21, bais: 22, teis: 23, chaubis: 24, pachchis: 25, pachis: 25, pachees: 25,
  tees: 30, thirty: 30, chalis: 40, chaalis: 40, forty: 40, pachas: 50, pachaas: 50, fifty: 50,
  sattar: 70, assi: 80, nabbe: 90,
};
const FRACTIONS: Record<string, number> = { aadha: 0.5, adha: 0.5, half: 0.5, dedh: 1.5, dhai: 2.5, dhaai: 2.5 };
const MODIFIERS: Record<string, number> = { sawa: 0.25, sava: 0.25, sadhe: 0.5, saade: 0.5, sade: 0.5, paune: -0.25 };
const MULTIPLIERS: Record<string, number> = {
  sau: 100, hundred: 100, hazar: 1000, hazaar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000,
};
// Accept spelling variants: "baarah"/"barah", "paanch"/"panch", "teen"/"tin", "hazaar"/"hazar"
const canon = (w: string) => w.replace(/aa+/g, "a").replace(/ee+|ii+/g, "i").replace(/oo+|uu+/g, "u").replace(/([^aeiou])h\b/, "$1");
for (const table of [SMALL, FRACTIONS, MODIFIERS, MULTIPLIERS] as Record<string, number>[]) {
  for (const [k, v] of Object.entries(table)) { const c = canon(k); if (!(c in table)) table[c] = v; }
}
const lookup = <T,>(table: Record<string, T>, w: string): T | undefined => table[w] ?? table[canon(w)];

/** Words after which "do" means "give", not 2 */
const DO_VERBS = new Set(["de", "kar", "bhej", "likh", "dal", "daal", "bata", "dikha", "rakh", "bol", "chala", "bana"]);

export const MEASURE_SUFFIX = /^(\d+(?:\.\d+)?)(g|gm|gms|gram|grams|kg|ml|l|ltr|litre|liter)$/;
const MEASURE_WORDS = new Set(["g", "gm", "gms", "gram", "grams", "kg", "ml", "ltr", "litre", "liter"]);

export type Token = { t: "word"; v: string } | { t: "num"; v: number; raw: string };

/** Everyday words that would otherwise canonicalise into a number ("saath" = with ≠ "sat" = 7) */
const NOT_NUMBERS = new Set(["saath", "sath", "so", "tera", "teri", "chhota", "chat", "sat"]);

/** After "do", these mean it was "give": "Vim bar do", "Vim bar do na", "Vim bar do aur Maggi bhi" */
const AFTER_DO_VERB = new Set(["na", "naa", "please", "plz", "ji", "bhai", "aur", "and", ",", "phir", "jaldi", "abhi", "dena", "zara"]);

function isNumberWord(w: string, prev?: string, next?: string) {
  if (NOT_NUMBERS.has(w) && w !== "sat") return false;
  if (w === "do" && prev && DO_VERBS.has(prev)) return false;
  if (w === "do" && (next === undefined || AFTER_DO_VERB.has(next))) return false;
  return lookup(SMALL, w) !== undefined || lookup(FRACTIONS, w) !== undefined || lookup(MODIFIERS, w) !== undefined || lookup(MULTIPLIERS, w) !== undefined || /^\d+(\.\d+)?k?$/.test(w);
}

/** Tokenise romanised text and fold number words ("sadhe teen hazar" → 3500). */
export function tokenize(roman: string): Token[] {
  const words = roman.split(" ").filter(Boolean);
  const out: Token[] = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    // "250 g", "250g", "1 kg" → keep as product spec word
    const m = w.match(MEASURE_SUFFIX);
    if (m) { out.push({ t: "word", v: `${m[1]}${m[2].startsWith("l") ? "l" : m[2].replace(/gms?|grams?|gram/, "g")}` }); i++; continue; }
    if (/^\d+(\.\d+)?$/.test(w) && MEASURE_WORDS.has(words[i + 1] ?? "")) {
      out.push({ t: "word", v: `${w}${words[i + 1].startsWith("l") ? "l" : words[i + 1].startsWith("k") ? "kg" : words[i + 1] === "ml" ? "ml" : "g"}` });
      i += 2; continue;
    }
    const prevWord = i > 0 ? words[i - 1] : undefined;
    if (!isNumberWord(w, prevWord, words[i + 1]) || (w === "k" && !/^\d/.test(words[i - 1] ?? ""))) {
      out.push({ t: "word", v: w }); i++; continue;
    }
    // fold a run of number words
    let total = 0, current = 0, mod = 0, used = 0, raw: string[] = [];
    let j = i;
    let sawValue = false;
    while (j < words.length) {
      const x = words[j];
      const xk = [SMALL, FRACTIONS, MODIFIERS, MULTIPLIERS].some((t) => x in t) ? x : canon(x);
      const p = j > 0 ? words[j - 1] : undefined;
      if (!isNumberWord(x, p, words[j + 1])) break;
      if (x === "k" && !sawValue) break;
      if (xk in MODIFIERS) { mod = MODIFIERS[xk]; }
      else if (/^\d+(\.\d+)?k$/.test(x)) { total += parseFloat(x) * 1000; sawValue = true; }
      else if (/^\d+(\.\d+)?$/.test(x)) {
        if (sawValue && current > 0 && lookup(MULTIPLIERS, words[j + 1] ?? "") === undefined) break; // two separate numbers
        current += parseFloat(x) + mod; mod = 0; sawValue = true;
      }
      else if (xk in FRACTIONS) { current += FRACTIONS[xk]; sawValue = true; }
      else if (xk in SMALL) {
        if (sawValue && current > 0 && current >= SMALL[xk] && current < 10 && lookup(MULTIPLIERS, words[j + 1] ?? "") === undefined) break;
        current += SMALL[xk] + mod; mod = 0; sawValue = true;
      }
      else if (xk in MULTIPLIERS) {
        const mult = MULTIPLIERS[xk];
        const base = (current || (mod ? 1 + mod : 1));
        if (mod && !current) mod = 0;
        if (mult >= 1000) { total += base * mult; current = 0; } else { current = base * mult; }
        sawValue = true;
      }
      raw.push(x); used++; j++;
    }
    if (mod && !sawValue) { out.push({ t: "word", v: w }); i++; continue; }
    if (mod) current += 1 + mod; // "sawa" alone
    const value = total + current;
    if (!used || !sawValue) { out.push({ t: "word", v: w }); i++; continue; }
    out.push({ t: "num", v: Math.round(value * 100) / 100, raw: raw.join(" ") });
    i = j;
    raw = [];
  }
  return out;
}

export function normalize(text: string) {
  const roman = romanize(text);
  return { roman, tokens: tokenize(roman) };
}
