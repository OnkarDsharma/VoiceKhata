// Run: npm run test:parser
import { PRODUCTS, RETAILERS } from "../src/data/catalog";
import { createMatcher } from "../src/lib/nlu/match";
import { parse, yesNo, type Command } from "../src/lib/nlu/parse";

const m = createMatcher(PRODUCTS, RETAILERS, { product: {}, retailer: {} });

type Expect = { kinds: string[]; retailer?: string; items?: [string, number][]; amount?: number; product?: string };
const cases: [string, Expect][] = [
  ["Sharma ji ko 10 peti Parle G aur 5 carton Maggi", { kinds: ["order"], retailer: "r01", items: [["parleg-80", 10], ["maggi", 5]] }],
  ["शर्मा जी को दस पेटी पारले जी भेजो", { kinds: ["order"], retailer: "r01", items: [["parleg-80", 10]] }],
  ["Gupta kirana ke liye 3 box Lifebuoy, 2 carton surf excel", { kinds: ["order"], retailer: "r02", items: [["lifebuoy", 3], ["surf", 2]] }],
  ["verma ko maggi 4 carton aur good day 2", { kinds: ["order"], retailer: "r03", items: [["maggi", 4], ["goodday", 2]] }],
  ["Jain super mart ko dhai peti fortune tel", { kinds: ["order"], retailer: "r04", items: [["fortune", 2.5]] }],
  ["agarwal ko do bag aashirvaad atta de do", { kinds: ["order"], retailer: "r05", items: [["aashirvaad", 2]] }],
  ["khan bhai ko 6 crate coke", { kinds: ["order"], retailer: "r07", items: [["coke", 6]] }],
  ["10 carton maggi mishra ji ko", { kinds: ["order"], retailer: "r09", items: [["maggi", 10]] }],
  ["Sharma ne 5000 diye", { kinds: ["payment"], retailer: "r01", amount: 5000 }],
  ["Gupta ne paanch hazaar diye upi se", { kinds: ["payment"], retailer: "r02", amount: 5000 }],
  ["verma ji ne sadhe teen hazar jama kiye", { kinds: ["payment"], retailer: "r03", amount: 3500 }],
  ["शर्मा ने 2000 रुपये दिए", { kinds: ["payment"], retailer: "r01", amount: 2000 }],
  ["Sharma ka kitna baaki hai", { kinds: ["dues"], retailer: "r01" }],
  ["शर्मा जी का कितना बाकी है?", { kinds: ["dues"], retailer: "r01" }],
  ["kitna udhaar baaki hai", { kinds: ["dues"] }],
  ["Maggi ka stock kitna hai", { kinds: ["stock"], product: "maggi" }],
  ["kya stock khatam ho raha hai", { kinds: ["stock"] }],
  ["aaj ka hisaab batao", { kinds: ["briefing"] }],
  ["Sharma ko 10 parle g, Verma ne 2000 diye aur maggi kitna bacha", { kinds: ["order", "payment", "stock"], retailer: "r01" }],
  ["soni ko teen carton colgate aur 2 carton red label", { kinds: ["order"], retailer: "r12", items: [["colgate", 3], ["redlabel", 2]] }],
  ["Sharma ke yahan visit kiya, kal order denge", { kinds: ["visit"], retailer: "r01" }],
  ["Gupta ki dukan band thi", { kinds: ["visit"], retailer: "r02" }],
  ["Verma ne aaj order nahi diya", { kinds: ["visit"], retailer: "r03" }],
  ["Sharma ka maal deliver ho gaya, 3000 cash mila", { kinds: ["delivery"], retailer: "r01", amount: 3000 }],
  ["जैन सुपर मार्ट का माल पहुँच गया", { kinds: ["delivery"], retailer: "r04" }],
  ["patel ko 1 carton amul ghee aur chaar bag namak", { kinds: ["order"], retailer: "r06", items: [["amulghee", 1], ["tatasalt", 4]] }],
];

let pass = 0;
for (const [text, exp] of cases) {
  const { commands, roman } = parse(text, m);
  const errs: string[] = [];
  const kinds = commands.map((c) => c.kind);
  if (kinds.join() !== exp.kinds.join()) errs.push(`kinds ${kinds.join()} ≠ ${exp.kinds.join()}`);
  const c0 = commands[0] as Command;
  const rid = c0 && "retailer" in c0 ? c0.retailer?.retailerId : undefined;
  if (exp.retailer && rid !== exp.retailer) errs.push(`retailer ${rid} ≠ ${exp.retailer}`);
  if (exp.items && c0?.kind === "order") {
    const got = c0.items.map((i) => [i.productId, i.qty]);
    if (JSON.stringify(got) !== JSON.stringify(exp.items)) errs.push(`items ${JSON.stringify(got)} ≠ ${JSON.stringify(exp.items)}`);
  }
  if (exp.amount && c0?.kind === "delivery" && c0.cash !== exp.amount) errs.push(`cash ${c0.cash} ≠ ${exp.amount}`);
  if (exp.amount && c0?.kind === "payment" && c0.amount !== exp.amount) errs.push(`amount ${c0.amount} ≠ ${exp.amount}`);
  if (exp.product && c0?.kind === "stock" && c0.productId !== exp.product) errs.push(`product ${c0.productId} ≠ ${exp.product}`);
  if (errs.length) console.log(`✗ ${text}\n    roman: ${roman}\n    ${errs.join("\n    ")}`);
  else { pass++; console.log(`✓ ${text}`); }
}

const yn: [string, string | null][] = [["haan", "yes"], ["हाँ", "yes"], ["haan theek hai", "yes"], ["nahi", "no"], ["cancel karo", "no"], ["ok", "yes"]];
for (const [t, e] of yn) {
  const g = yesNo(t);
  if (g === e) pass++; else console.log(`✗ yesNo(${t}) = ${g} ≠ ${e}`);
}
const total = cases.length + yn.length;
console.log(`\n${pass}/${total} passed`);
process.exit(pass === total ? 0 : 1);
