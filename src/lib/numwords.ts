// Spell out numbers for speech engines that can't read digits (MMS-TTS).
// Indian grouping: lakh / crore.

const HI = "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानबे बानबे तिरानबे चौरानबे पंचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे".split(" ");
const EN_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN_TENS = ",,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety".split(",");

const en2 = (n: number) => (n < 20 ? EN_ONES[n] : `${EN_TENS[Math.floor(n / 10)]}${n % 10 ? " " + EN_ONES[n % 10] : ""}`);

function indian(n: number, two: (x: number) => string, w: { hundred: string; thousand: string; lakh: string; crore: string }): string {
  if (n < 100) return two(n);
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(`${indian(crore, two, w)} ${w.crore}`);
  if (lakh) parts.push(`${two(lakh)} ${w.lakh}`);
  if (thousand) parts.push(`${two(thousand)} ${w.thousand}`);
  if (hundred) parts.push(`${two(hundred)} ${w.hundred}`);
  if (n) parts.push(two(n));
  return parts.join(" ");
}

export const hindiNumber = (n: number) => indian(n, (x) => HI[x], { hundred: "सौ", thousand: "हज़ार", lakh: "लाख", crore: "करोड़" });
export const englishNumber = (n: number) => indian(n, en2, { hundred: "hundred", thousand: "thousand", lakh: "lakh", crore: "crore" });

/** Replace ₹ amounts, decimals and integers in text with words. */
export function spellNumbers(text: string, lang: "hi" | "en") {
  const word = lang === "hi" ? hindiNumber : englishNumber;
  const rupee = lang === "hi" ? "रुपये" : "rupees";
  const point = lang === "hi" ? "दशमलव" : "point";
  return text
    .replace(/₹\s?([\d,]+(?:\.\d+)?)/g, (_, d: string) => `${d} ${rupee}`)
    .replace(/(\d[\d,]*)(?:\.(\d+))?/g, (_, int: string, dec?: string) => {
      const n = Number(int.replace(/,/g, ""));
      if (!Number.isFinite(n)) return int;
      const decWords = dec && Number(dec) ? ` ${point} ${dec.split("").map((c) => word(Number(c))).join(" ")}` : "";
      return word(n) + decWords;
    })
    .replace(/%/g, lang === "hi" ? " प्रतिशत" : " percent")
    .replace(/\s+/g, " ")
    .trim();
}
