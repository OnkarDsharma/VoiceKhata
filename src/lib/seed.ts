import { PRODUCTS, RETAILERS } from "@/data/catalog";
import { DAY, invoiceNo, orderTotals, startOfDay } from "./domain";
import type { LearnedAlias, Opening, Order, Payment, ShopRate, StockMove } from "./types";

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two weeks of believable trade history ending "now". Deterministic. */
export function seedHistory(now = Date.now()) {
  const rnd = mulberry32(42);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const orders: Order[] = [];
  const payments: Payment[] = [];
  let seq = 1;
  // Some retailers buy more; a couple are slow payers.
  const weight = [5, 4, 4, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1];
  const weighted = RETAILERS.flatMap((r, i) => Array(weight[i]).fill(r.id) as string[]);
  const slowPayers = new Set(["r02", "r07", "r13"]);
  const popular = ["parleg-80", "parleg-80", "maggi", "maggi", "goodday", "lifebuoy", "surf", "tatatea", "fortune", "tatasalt", "aashirvaad", "lays", "kurkure", "coke", "dairymilk", "colgate", "vim", "wheel"];

  const today = startOfDay(now);
  for (let d = 14; d >= 0; d--) {
    const dayStart = today - d * DAY;
    const isToday = d === 0;
    const nowHour = new Date(now).getHours();
    const count = isToday ? Math.min(6, Math.max(2, Math.floor((nowHour - 8) / 2))) : 7 + Math.floor(rnd() * 7);
    for (let k = 0; k < count; k++) {
      const hour = 9 + Math.floor(rnd() * 10);
      const at = dayStart + hour * 3_600_000 + Math.floor(rnd() * 3_600_000);
      if (isToday && at > now) continue;
      const rid = pick(weighted);
      const n = 2 + Math.floor(rnd() * 4);
      const used = new Set<string>();
      const items = [];
      for (let j = 0; j < n; j++) {
        const pid = rnd() < 0.7 ? pick(popular) : pick(PRODUCTS).id;
        if (used.has(pid)) continue;
        used.add(pid);
        const p = PRODUCTS.find((x) => x.id === pid)!;
        const caseSize = Number(p.pack.match(/^(\d+)\s*[×x]/)?.[1] ?? 1);
        const cases = 1 + Math.floor(rnd() * (p.price * caseSize > 3000 ? 2 : 6));
        items.push({ productId: pid, qty: cases * caseSize, price: p.price, gst: p.gst });
      }
      orders.push({ id: `o${seq}`, invoiceNo: invoiceNo(at, seq), retailerId: rid, items, createdAt: at, source: rnd() < 0.6 ? "voice" : "seed" });
      seq++;
    }
  }
  // Payments: most retailers settle ~80% of what they buy, slow payers ~35%
  for (const r of RETAILERS) {
    const mine = orders.filter((o) => o.retailerId === r.id);
    const billed = mine.reduce((s, o) => s + orderTotals(o).total, 0);
    const share = slowPayers.has(r.id) ? 0.1 : 0.65 + rnd() * 0.3;
    let toPay = Math.round((billed * share) / 500) * 500;
    const parts = 3 + Math.floor(rnd() * 4);
    let i = 0;
    while (toPay > 0 && i < parts) {
      const amt = i === parts - 1 ? toPay : Math.min(toPay, Math.round(((toPay / (parts - i)) * (0.7 + rnd() * 0.6)) / 500) * 500);
      const at = today - Math.floor(rnd() * 13) * DAY + (10 + Math.floor(rnd() * 8)) * 3_600_000;
      payments.push({ id: `p${r.id}${i}`, retailerId: r.id, amount: amt, mode: rnd() < 0.55 ? "upi" : "cash", createdAt: Math.min(at, now - 3_600_000), source: "seed", verified: true });
      toPay -= amt; i++;
    }
  }
  // Carried-forward balances from before the history window
  const openings: Opening[] = [
    { retailerId: "r02", amount: 12450, date: today - 41 * DAY },
    { retailerId: "r07", amount: 8200, date: today - 33 * DAY },
    { retailerId: "r13", amount: 5600, date: today - 22 * DAY },
    { retailerId: "r05", amount: 3100, date: today - 18 * DAY },
  ];
  // ---- a few realistic problems for Khatu's Exception Radar to catch ----
  const yesterdayEve = today - DAY + 18 * 3_600_000;
  // 1. UPI payment that Amit *said* was received — not yet verified in the bank
  payments.push({ id: "p-demo-unverified", retailerId: "r02", amount: 3000, mode: "upi", createdAt: yesterdayEve, source: "voice", createdBy: "u-amit", verified: false });
  // 2. The same bill booked twice, 3 minutes apart
  const todays = orders.filter((o) => o.createdAt >= today);
  const dupOf = todays[0] ?? orders[orders.length - 1];
  orders.push({ ...dupOf, id: `o${seq}`, invoiceNo: invoiceNo(dupOf.createdAt + 180_000, seq), createdAt: dupOf.createdAt + 180_000, source: "voice", items: dupOf.items.map((i) => ({ ...i })) });
  seq++;
  // 3. An unusually large order for a small shop
  const p1 = PRODUCTS.find((p) => p.id === "amulghee")!, p2 = PRODUCTS.find((p) => p.id === "tatatea")!;
  orders.push({ id: `o${seq}`, invoiceNo: invoiceNo(today + 9 * 3_600_000, seq), retailerId: "r15", createdAt: Math.min(now - 600_000, today + 9 * 3_600_000), source: "voice",
    items: [{ productId: p1.id, qty: 96, price: p1.price, gst: p1.gst }, { productId: p2.id, qty: 240, price: p2.price, gst: p2.gst }] });
  seq++;
  // 4. Physical count found less Parle-G than the books
  const stockMoves: StockMove[] = [{ id: "mv-demo-count", productId: "parleg-80", delta: -12, reason: "count", at: yesterdayEve, by: "u-owner", note: "Godown count" }];
  // Business memory: one approved term, one waiting for the owner's OK
  const learned: LearnedAlias[] = [
    { phrase: "chai wala dabba", kind: "product", targetId: "tatatea", at: today - 3 * DAY, by: "u-owner", status: "approved", reviewedBy: "u-owner", reviewedAt: today - 3 * DAY, example: "Mishra ko 2 chai wala dabba" },
    { phrase: "pila packet", kind: "product", targetId: "maggi", at: today - DAY, by: "u-amit", status: "pending", example: "Yadav ko 3 carton pila packet" },
  ];
  // a local unit word and a negotiated price, to show memory beyond product names
  learned.push({ phrase: "bandal", spoken: "bandal", kind: "unit", targetId: "*", value: 12, at: today - 5 * DAY, by: "u-owner", status: "approved", reviewedBy: "u-owner", reviewedAt: today - 5 * DAY, example: "Verma ko 4 bandal parle g" });
  const rates: ShopRate[] = [{ id: "rate-r02-parleg-80", retailerId: "r02", productId: "parleg-80", price: 19, at: today - 10 * DAY, by: "u-owner", status: "approved", reviewedBy: "u-owner", reviewedAt: today - 10 * DAY }];
  return { orders, payments, openings, invoiceSeq: seq, stockMoves, learned, rates };
}
