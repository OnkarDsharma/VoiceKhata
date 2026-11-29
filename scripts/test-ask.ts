// Question-engine routing corpus.  Run: npm run test:ask
// Checks that free-form questions reach the right tool and pick up the shop /
// product / period they mention. (Answers themselves come from the same domain
// functions the dashboard uses.)
import { PRODUCTS, RETAILERS } from "../src/data/catalog";
import { ask } from "../src/lib/ask";
import { createMatcher } from "../src/lib/nlu/match";
import { seedHistory } from "../src/lib/seed";

const h = seedHistory();
const ctx = {
  products: PRODUCTS, retailers: RETAILERS, orders: h.orders, payments: h.payments, openings: h.openings, stockMoves: h.stockMoves, visits: [], now: Date.now(),
  users: [{ id: "u-owner", name: "Rajesh", role: "owner" as const, pinHash: "", active: true }, { id: "u-amit", name: "Amit", role: "salesman" as const, pinHash: "", active: true }, { id: "u-ravi", name: "Ravi", role: "delivery" as const, pinHash: "", active: true }],
};
const m = createMatcher(PRODUCTS, RETAILERS, { product: {}, retailer: {} });

const C: [string, string, { shop?: string; product?: string; user?: string; period?: string }?][] = [
  ["मेरे दुकान में किस किस चीज़ की कमी है जो मुझे जल्दी ले लेना चाहिए", "reorder"],
  ["kis cheez ki kami hai", "reorder"],
  ["kaunsa maal khatam hone wala hai", "reorder"],
  ["kya mangwana hai is hafte", "reorder"],
  ["what should I order, running out of anything?", "reorder"],
  ["is hafte sabse zyada kya bika", "topSelling", { period: "this week" }],
  ["top products kaunse hain", "topSelling"],
  ["kaunsa maal nahi bik raha", "slowMoving"],
  ["dead stock kitna pada hai", "slowMoving"],
  ["aaj kitni bikri hui", "sales", { period: "today" }],
  ["kal ka business kaisa raha", "sales", { period: "yesterday" }],
  ["is mahine kitna becha", "sales", { period: "this month" }],
  ["kiska paisa sabse zyada atka hai", "dues"],
  ["30 din se purana udhaar kiska hai", "dues"],
  ["गुप्ता का कितना बाकी है", "shop", { shop: "r02" }],
  ["aaj kitna paisa aaya", "collections", { period: "today" }],
  ["is hafte kitna collection hua", "collections", { period: "this week" }],
  ["gupta kya kya leta hai", "shop", { shop: "r02" }],
  ["sharma ji ka poora hisaab batao", "shop", { shop: "r01" }],
  ["verma ne aakhri order kab diya", "shop", { shop: "r03" }],
  ["kaun si dukan ne kaafi din se order nahi diya", "inactive"],
  ["kaunse grahak gayab hain", "inactive"],
  ["sabse bade grahak kaun hain", "topShops"],
  ["kaunsi delivery baaki hai", "deliveries"],
  ["maal nahi pahuncha kiska", "deliveries"],
  ["amit ne aaj kya kiya", "team", { user: "u-amit" }],
  ["team ka aaj ka kaam dikhao", "team"],
  ["kuch gadbad to nahi hai", "alerts"],
  ["aaj kis baat pe dhyan dena hai", "alerts"],
  ["maggi kitni bachi hai", "stock", { product: "maggi" }],
  ["godown mein kitna maal hai", "stock"],
  ["gupta ka aakhri bill dikhao", "bills", { shop: "r02" }],
  ["aaj kitne bill bane", "bills"],
  ["tum kya kya bata sakte ho", "help"],
];

let ok = 0;
const fails: string[] = [];
let prev: Parameters<typeof ask>[4] = null;
for (const [q, tool, slots] of C) {
  const r = ask(q, ctx, m, "en", null);
  const errs: string[] = [];
  if (r.kind !== "answer") errs.push(`no answer (suggested: ${r.suggestions.join(" | ")})`);
  else {
    if (r.answer.tool !== tool) errs.push(`tool ${r.answer.tool} ≠ ${tool}`);
    if (slots?.shop && r.answer.slots.shopId !== slots.shop) errs.push(`shop ${r.answer.slots.shopId} ≠ ${slots.shop}`);
    if (slots?.product && r.answer.slots.productId !== slots.product) errs.push(`product ${r.answer.slots.productId} ≠ ${slots.product}`);
    if (slots?.user && r.answer.slots.userId !== slots.user) errs.push(`user ${r.answer.slots.userId} ≠ ${slots.user}`);
    if (slots?.period && r.answer.slots.period?.label.en !== slots.period) errs.push(`period ${r.answer.slots.period?.label.en} ≠ ${slots.period}`);
    if (!r.answer.say.hi || !r.answer.say.en) errs.push("empty answer");
    prev = { tool: r.answer.tool, slots: r.answer.slots };
  }
  if (errs.length) fails.push(`✗ ${q}\n    ${errs.join("\n    ")}`); else ok++;
}
// follow-up keeps the topic but swaps the shop
const first = ask("gupta kya kya leta hai", ctx, m, "en", null);
const follow = first.kind === "answer" ? ask("aur sharma ka?", ctx, m, "en", { tool: first.answer.tool, slots: first.answer.slots }) : null;
if (follow?.kind === "answer" && follow.answer.tool === "shop" && follow.answer.slots.shopId === "r01") ok++; else fails.push("✗ follow-up 'aur sharma ka?' did not reuse the shop question");
// off-topic gets suggestions, not a made-up answer
const off = ask("mausam kaisa hai", ctx, m, "en", null);
if (off.kind === "none" && off.suggestions.length) ok++; else fails.push("✗ off-topic question was not declined");
void prev;
console.log(fails.join("\n") || "No failures.");
console.log(`\nQuestion routing: ${ok}/${C.length + 2} correct`);
process.exit(fails.length ? 1 : 0);
