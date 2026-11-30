// Voice-understanding accuracy corpus.  Run: npm run test:parser
//
// One overall % hides dangerous errors (95% intent accuracy is useless if 10% of
// quantities are wrong), so every field is scored separately: intent, shop,
// product, quantity, amount, exclusion — and broken down by category.
import { PRODUCTS, RETAILERS } from "../src/data/catalog";
import { aliasKey, createMatcher } from "../src/lib/nlu/match";
import { parse, yesNo, type Command } from "../src/lib/nlu/parse";

// Business memory for this corpus (as if the owner had taught these once)
const m = createMatcher(PRODUCTS, RETAILERS, {
  product: { "laal sabun": "lifebuoy", "pila packet": "maggi" },
  retailer: {},
  units: [{ key: "bandal" }],
  phrases: [["khata mein daal do", "credit"], ["nakad sauda", "cash"], ["jaldi bhejna", "urgent"]].map(([k, meaning]) => ({ key: aliasKey(k), meaning })),
});

type Item = [productId: string, qty: number];
interface Expect {
  cat: string;
  kinds: string[];
  retailer?: string;     // first command's shop
  items?: Item[];        // first order's lines
  amount?: number;       // first payment / delivery cash
  excluded?: string[];   // products explicitly excluded
  product?: string;      // stock query product
  repeat?: boolean;
  allocation?: boolean;
  terms?: string;
  urgent?: boolean;
  unit?: string;         // unit word on the first item
}

const C: [string, Expect][] = [
  // ---- shop named in Hindi script: "किराना", "ट्रेडर्स", "जी" are part of the name, not products
  ["गुप्ता किराना जी", { cat: "basic", kinds: ["order"], retailer: "r02", items: [] }],
  ["शर्मा जी की दुकान", { cat: "basic", kinds: ["order"], retailer: "r01", items: [] }],
  ["शर्मा जी का दुकान", { cat: "basic", kinds: ["order"], retailer: "r01", items: [] }],
  ["2 कोलगेट 1 विम बार इनका बिल बनाना है", { cat: "basic", kinds: ["order"], items: [["colgate", 2], ["vim", 1]] }],
  ["अग्रवाल ट्रेडर्स", { cat: "basic", kinds: ["order"], retailer: "r05", items: [] }],
  ["शर्मा जनरल स्टोर", { cat: "basic", kinds: ["order"], retailer: "r01", items: [] }],
  ["एक विम बार, दो कोलगेट, तीन पारले जी", { cat: "basic", kinds: ["order"], items: [["vim", 1], ["colgate", 2], ["parleg-80", 3]] }],
  // ---- "bill banana": start a new bill, even with no shop or items yet
  ["Bill banana", { cat: "basic", kinds: ["order"], items: [] }],
  ["बिल बनाना है", { cat: "basic", kinds: ["order"], items: [] }],
  ["naya bill banana hai", { cat: "basic", kinds: ["order"], items: [] }],
  ["Gupta ji ka bill banana hai", { cat: "basic", kinds: ["order"], retailer: "r02", items: [] }],
  ["Gupta Kirana ka bill banana hai", { cat: "basic", kinds: ["order"], retailer: "r02", items: [] }],
  ["गुप्ता जी का बिल बनाना है", { cat: "basic", kinds: ["order"], retailer: "r02", items: [] }],
  ["ek Vim Bar, do Colgate", { cat: "basic", kinds: ["order"], items: [["vim", 1], ["colgate", 2]] }],
  // ---- asking for a bill: the shop's full name and "bill banao" are not products
  ["Agrawal trader ka bill banao", { cat: "basic", kinds: ["order"], retailer: "r05", items: [] }],
  ["Agrawal trader का bill बनाओ", { cat: "basic", kinds: ["order"], retailer: "r05", items: [] }],
  ["Make a bill for Agrawal traders", { cat: "basic", kinds: ["order"], retailer: "r05", items: [] }],
  ["Make a bill for Agrawal traders with 3 carton Vim bar", { cat: "basic", kinds: ["order"], retailer: "r05", items: [["vim", 3]] }],
  ["Agrawal trader do Vim bar", { cat: "basic", kinds: ["order"], retailer: "r05", items: [["vim", 2]] }],
  ["Agrawal traders ko Vim bar do", { cat: "basic", kinds: ["order"], retailer: "r05", items: [["vim", 1]] }],
  ["Agrawal trader ka bill banao 2 carton Vim bar", { cat: "basic", kinds: ["order"], retailer: "r05", items: [["vim", 2]] }],
  ["Sharma general store ko 5 maggi", { cat: "basic", kinds: ["order"], retailer: "r01", items: [["maggi", 5]] }],
  // ---- payments said many ways: all should knock the amount off the shop's dues
  ["Ramesh G paid 1,000 more today", { cat: "money", kinds: ["payment"], retailer: "r01", amount: 1000 }],
  ["Sharma ji ne aaj 1000 aur diye", { cat: "money", kinds: ["payment"], retailer: "r01", amount: 1000 }],
  ["Gupta ji ne 1000 rupaye aur de diye", { cat: "money", kinds: ["payment"], retailer: "r02", amount: 1000 }],
  ["Received 1000 from Gupta today", { cat: "money", kinds: ["payment"], retailer: "r02", amount: 1000 }],
  ["Sharma ke udhaar se 1000 ghata do", { cat: "money", kinds: ["payment"], retailer: "r01", amount: 1000 }],
  ["Ramesh ji ne 1000 diye unka udhaar update karo", { cat: "money", kinds: ["payment"], retailer: "r01", amount: 1000 }],
  ["Sharma ji ne 1000 diye, ab kitna baaki hai", { cat: "money", kinds: ["payment"], retailer: "r01", amount: 1000 }],
  ["Sharma ka kitna baaki hai", { cat: "money", kinds: ["dues"], retailer: "r01" }],
  ["Sharma ko 10 maggi aur Verma ne 2000 diye", { cat: "multi", kinds: ["order", "payment"], retailer: "r01" }],
  // ---- basic Hinglish orders
  ["Sharma ji ko 10 peti Parle G aur 5 carton Maggi", { cat: "basic", kinds: ["order"], retailer: "r01", items: [["parleg-80", 10], ["maggi", 5]] }],
  ["Gupta kirana ke liye 3 box Lifebuoy, 2 carton surf excel", { cat: "basic", kinds: ["order"], retailer: "r02", items: [["lifebuoy", 3], ["surf", 2]] }],
  ["verma ko maggi 4 carton aur good day 2", { cat: "basic", kinds: ["order"], retailer: "r03", items: [["maggi", 4], ["goodday", 2]] }],
  ["khan bhai ko 6 crate coke", { cat: "basic", kinds: ["order"], retailer: "r07", items: [["coke", 6]] }],
  ["10 carton maggi mishra ji ko", { cat: "basic", kinds: ["order"], retailer: "r09", items: [["maggi", 10]] }],
  ["soni ko teen carton colgate aur 2 carton red label", { cat: "basic", kinds: ["order"], retailer: "r12", items: [["colgate", 3], ["redlabel", 2]] }],
  ["patel ko 1 carton amul ghee aur chaar bag namak", { cat: "basic", kinds: ["order"], retailer: "r06", items: [["amulghee", 1], ["tatasalt", 4]] }],
  ["Rathore ko 5 carton kurkure aur 5 carton lays", { cat: "basic", kinds: ["order"], retailer: "r13", items: [["kurkure", 5], ["lays", 5]] }],
  ["bansal kirana ko 2 bag cheeni", { cat: "basic", kinds: ["order"], retailer: "r15", items: [["sugar", 2]] }],
  ["Choudhary mart ko 3 carton vim bar", { cat: "basic", kinds: ["order"], retailer: "r14", items: [["vim", 3]] }],
  // ---- Devanagari (what Chrome hi-IN returns)
  ["शर्मा जी को दस पेटी पारले जी भेजो", { cat: "devanagari", kinds: ["order"], retailer: "r01", items: [["parleg-80", 10]] }],
  ["शर्मा ने 2000 रुपये दिए", { cat: "devanagari", kinds: ["payment"], retailer: "r01", amount: 2000 }],
  ["शर्मा जी का कितना बाकी है?", { cat: "devanagari", kinds: ["dues"], retailer: "r01" }],
  ["गुप्ता को पाँच कार्टन मैगी", { cat: "devanagari", kinds: ["order"], retailer: "r02", items: [["maggi", 5]] }],
  ["जैन सुपर मार्ट का माल पहुँच गया", { cat: "devanagari", kinds: ["delivery"], retailer: "r04" }],
  // ---- Hindi number words, fractions
  ["Jain super mart ko dhai peti fortune tel", { cat: "numbers", kinds: ["order"], retailer: "r04", items: [["fortune", 2.5]] }],
  ["agarwal ko do bag aashirvaad atta de do", { cat: "numbers", kinds: ["order"], retailer: "r05", items: [["aashirvaad", 2]] }],
  ["Gupta ne paanch hazaar diye upi se", { cat: "numbers", kinds: ["payment"], retailer: "r02", amount: 5000 }],
  ["verma ji ne sadhe teen hazar jama kiye", { cat: "numbers", kinds: ["payment"], retailer: "r03", amount: 3500 }],
  ["mishra ko sava do carton surf", { cat: "numbers", kinds: ["order"], retailer: "r09", items: [["surf", 2.25]] }],
  ["yadav ko baarah carton parle g", { cat: "numbers", kinds: ["order"], retailer: "r08", items: [["parleg-80", 12]] }],
  ["soni ne dedh hazaar diye", { cat: "numbers", kinds: ["payment"], retailer: "r12", amount: 1500 }],
  ["khan ne dhai sau rupaye diye", { cat: "numbers", kinds: ["payment"], retailer: "r07", amount: 250 }],
  // ---- payments, dues, stock, briefing
  ["Sharma ne 5000 diye", { cat: "money", kinds: ["payment"], retailer: "r01", amount: 5000 }],
  ["Sharma ka kitna baaki hai", { cat: "money", kinds: ["dues"], retailer: "r01" }],
  ["kitna udhaar baaki hai", { cat: "money", kinds: ["dues"] }],
  ["Maggi ka stock kitna hai", { cat: "money", kinds: ["stock"], product: "maggi" }],
  ["kya stock khatam ho raha hai", { cat: "money", kinds: ["stock"] }],
  ["aaj ka hisaab batao", { cat: "money", kinds: ["briefing"] }],
  // ---- negative instructions
  ["Gupta ko 3 peti Parle-G, Maggi mat daalna", { cat: "negation", kinds: ["order"], retailer: "r02", items: [["parleg-80", 3]], excluded: ["maggi"] }],
  ["Sharma ko 5 carton maggi aur 2 carton lays, lays nahi bhejna", { cat: "negation", kinds: ["order"], retailer: "r01", items: [["maggi", 5]], excluded: ["lays"] }],
  ["verma ko 2 box lux, bina surf ke", { cat: "negation", kinds: ["order"], retailer: "r03", items: [["lux", 2]], excluded: ["surf"] }],
  // ---- mid-sentence corrections
  ["Verma ko das nahi baarah peti maggi", { cat: "correction", kinds: ["order"], retailer: "r03", items: [["maggi", 12]] }],
  ["Sharma ko 5 nahi 6 carton good day", { cat: "correction", kinds: ["order"], retailer: "r01", items: [["goodday", 6]] }],
  ["Jain ko 10 peti, nahi nahi, 8 peti parle g", { cat: "correction", kinds: ["order"], retailer: "r04", items: [["parleg-80", 8]] }],
  // ---- several things in one breath
  ["Sharma ko 10 parle g, Verma ne 2000 diye aur maggi kitna bacha", { cat: "multi", kinds: ["order", "payment", "stock"], retailer: "r01" }],
  ["Khan bhai ko 3 crate coke, Jain ne 2000 diye aur Dhara kitna bacha", { cat: "multi", kinds: ["order", "payment", "stock"], retailer: "r07", items: [["coke", 3]] }],
  ["Gupta ko 2 carton maggi aur Verma ko 3 box lux", { cat: "multi", kinds: ["order", "order"], retailer: "r02", items: [["maggi", 2]] }],
  // ---- references back to the shop already named
  ["Gupta bhai ko 2 box laal wala sabun aur 3 peti Parle-G dena. Unke 1500 rupaye cash bhi mile hain, purane udhaar mein laga dena. Maggi mat daalna.",
    { cat: "coreference", kinds: ["order", "payment"], retailer: "r02", items: [["lifebuoy", 2], ["parleg-80", 3]], excluded: ["maggi"] }],
  ["Patel ko 4 carton yippee. Unhone 3000 diye", { cat: "coreference", kinds: ["order", "payment"], retailer: "r06", items: [["yippee", 4]] }],
  ["Mishra ko 2 bag atta, unka kitna baaki hai", { cat: "coreference", kinds: ["order", "dues"], retailer: "r09", items: [["aashirvaad", 2]] }],
  // ---- repeat orders
  ["Sharma ji ko pichhli baar wala maal bhej do", { cat: "repeat", kinds: ["order"], retailer: "r01", repeat: true }],
  ["Gupta ko wahi order dobara", { cat: "repeat", kinds: ["order"], retailer: "r02", repeat: true }],
  // ---- field work
  ["Sharma ke yahan visit kiya, kal order denge", { cat: "field", kinds: ["visit"], retailer: "r01" }],
  ["Gupta ki dukan band thi", { cat: "field", kinds: ["visit"], retailer: "r02" }],
  ["Verma ne aaj order nahi diya", { cat: "field", kinds: ["visit"], retailer: "r03" }],
  ["Sharma ka maal deliver ho gaya, 3000 cash mila", { cat: "field", kinds: ["delivery"], retailer: "r01", amount: 3000 }],
  // ---- learned business vocabulary
  ["Gupta ko 2 box laal wala sabun", { cat: "memory", kinds: ["order"], retailer: "r02", items: [["lifebuoy", 2]] }],
  ["Yadav ko 3 carton pila packet", { cat: "memory", kinds: ["order"], retailer: "r08", items: [["maggi", 3]] }],
  // ---- learned units and business expressions
  ["Verma ko 4 bandal parle g", { cat: "memory", kinds: ["order"], retailer: "r03", items: [["parleg-80", 4]], unit: "bandal" }],
  ["Sharma ko 5 carton maggi, khata mein daal do", { cat: "expression", kinds: ["order"], retailer: "r01", items: [["maggi", 5]], terms: "credit" }],
  ["Gupta ko 2 crate coke, nakad sauda", { cat: "expression", kinds: ["order"], retailer: "r02", items: [["coke", 2]], terms: "cash" }],
  ["Jain ko 3 box lux jaldi bhejna", { cat: "expression", kinds: ["order"], retailer: "r04", items: [["lux", 3]], urgent: true }],
  // ---- filler / noisy speech
  ["arre bhai suno, Sharma ji ko 5 carton maggi bhej dena", { cat: "noise", kinds: ["order"], retailer: "r01", items: [["maggi", 5]] }],
  ["haan toh Gupta ko 2 crate coke please", { cat: "noise", kinds: ["order"], retailer: "r02", items: [["coke", 2]] }],
];

const fields = ["intent", "retailer", "product", "quantity", "unit", "amount", "exclusion", "expression"] as const;
const score: Record<string, { ok: number; n: number }> = Object.fromEntries(fields.map((f) => [f, { ok: 0, n: 0 }]));
const byCat: Record<string, { ok: number; n: number }> = {};
const fails: string[] = [];

for (const [text, e] of C) {
  const { commands, roman } = parse(text, m);
  const errs: string[] = [];
  const check = (f: (typeof fields)[number], ok: boolean, msg: string) => { score[f].n++; if (ok) score[f].ok++; else errs.push(`${f}: ${msg}`); };
  const kinds = commands.map((c) => c.kind);
  check("intent", kinds.join() === e.kinds.join(), `${kinds.join()} ≠ ${e.kinds.join()}`);
  const c0 = commands[0] as Command | undefined;
  const rid = c0 && "retailer" in c0 ? c0.retailer?.retailerId : undefined;
  if (e.retailer) check("retailer", rid === e.retailer, `${rid} ≠ ${e.retailer}`);
  const order = commands.find((c) => c.kind === "order") as Extract<Command, { kind: "order" }> | undefined;
  if (e.items) {
    const got = order?.items ?? [];
    check("product", JSON.stringify(got.map((i) => i.productId)) === JSON.stringify(e.items.map((i) => i[0])), `${got.map((i) => i.productId)} ≠ ${e.items.map((i) => i[0])}`);
    check("quantity", JSON.stringify(got.map((i) => i.qty)) === JSON.stringify(e.items.map((i) => i[1])), `${got.map((i) => i.qty)} ≠ ${e.items.map((i) => i[1])}`);
  }
  if (e.product) check("product", c0?.kind === "stock" && c0.productId === e.product, `${c0?.kind === "stock" ? c0.productId : "-"} ≠ ${e.product}`);
  if (e.amount) {
    const money = commands.find((c) => c.kind === "payment" || c.kind === "delivery");
    const amt = money?.kind === "payment" ? money.amount : money?.kind === "delivery" ? money.cash : null;
    check("amount", amt === e.amount, `${amt} ≠ ${e.amount}`);
  }
  if (e.excluded) check("exclusion", JSON.stringify(order?.excluded.map((x) => x.productId)) === JSON.stringify(e.excluded), `${order?.excluded.map((x) => x.productId)} ≠ ${e.excluded}`);
  if (e.repeat) check("intent", !!order?.repeat, "repeat not detected");
  if (e.unit) check("unit", order?.items[0]?.unitWord === e.unit, `${order?.items[0]?.unitWord} ≠ ${e.unit}`);
  if (e.terms || e.urgent) check("expression", (order?.terms ?? undefined) === e.terms && !!order?.urgent === !!e.urgent, `terms ${order?.terms}/${order?.urgent} ≠ ${e.terms}/${e.urgent}`);
  byCat[e.cat] ??= { ok: 0, n: 0 };
  byCat[e.cat].n++;
  if (!errs.length) byCat[e.cat].ok++;
  else fails.push(`✗ [${e.cat}] ${text}\n    roman: ${roman}\n    ${errs.join("\n    ")}`);
}

// yes / no confirmation words
let ynOk = 0;
const yn: [string, string | null][] = [["haan", "yes"], ["हाँ", "yes"], ["haan theek hai", "yes"], ["nahi", "no"], ["cancel karo", "no"], ["ok", "yes"], ["bilkul", "yes"], ["ruko", "no"]];
for (const [t, ex] of yn) if (yesNo(t) === ex) ynOk++; else fails.push(`✗ yesNo(${t}) = ${yesNo(t)} ≠ ${ex}`);

const pct = (o: { ok: number; n: number }) => (o.n ? `${((o.ok / o.n) * 100).toFixed(1)}%`.padStart(6) : "   n/a");
console.log(fails.join("\n") || "No failures.");
console.log(`\nPer-field accuracy (${C.length} utterances)`);
for (const f of fields) console.log(`  ${f.padEnd(10)} ${pct(score[f])}  (${score[f].ok}/${score[f].n})`);
console.log("\nPer-category (utterance fully correct)");
for (const [k, v] of Object.entries(byCat)) console.log(`  ${k.padEnd(12)} ${pct(v)}  (${v.ok}/${v.n})`);
console.log(`  yes/no       ${pct({ ok: ynOk, n: yn.length })}  (${ynOk}/${yn.length})`);
const total = Object.values(byCat).reduce((a, b) => ({ ok: a.ok + b.ok, n: a.n + b.n }), { ok: 0, n: 0 });
console.log(`\nFully correct: ${total.ok}/${total.n} (${pct(total).trim()})`);
console.log("Note: typed/ideal transcripts. Real speech adds recognition errors — measure those in the field (More → Pilot metrics).");
process.exit(fails.length ? 1 : 0);
