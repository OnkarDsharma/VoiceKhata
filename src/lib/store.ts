"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_DISTRIBUTOR, PRODUCTS, RETAILERS, withState } from "@/data/catalog";
import { inr, invoiceNo, orderTotals, stockLevels } from "./domain";
import { aliasKey } from "./nlu/match";
import { seedHistory } from "./seed";
import type {
  AuditEvent, Delivery, Distributor, Lang, LearnedAlias, Opening, Order, OrderItem, Payment, Product, Retailer, Role, ShopRate, StockMove, User, Visit, VoiceLog,
} from "./types";

export interface Workspace { id: string; secret: string }
export interface SyncState { lastPushAt: number | null; lastPullAt: number | null; lastError: string | null; busy: boolean }

interface State {
  seeded: boolean;
  onboarded: boolean;
  mode: "demo" | "live";
  lang: Lang;
  voiceLang: "hi-IN" | "en-IN";
  sttEngine: "browser" | "cloud" | "local";
  /** Use cloud speech (Gemini) whenever the server has it, until the user picks an engine in Settings. */
  sttAuto: boolean;
  autoSpeak: boolean;
  /** Language Khatu speaks replies in — Hindi by default, even with an English screen */
  replyLang: Lang;
  distributor: Distributor;
  products: Product[];
  retailers: Retailer[];
  orders: Order[];
  payments: Payment[];
  openings: Opening[];
  visits: Visit[];
  /** Append-only. On-hand stock is derived from these (see stockLevels). */
  stockMoves: StockMove[];
  /** Append-only audit trail. */
  events: AuditEvent[];
  users: User[];
  currentUserId: string | null;
  invoiceSeq: number;
  /** @deprecated v1/v2 alias maps — the business memory now lives in `learned` */
  aliases: { product: Record<string, string>; retailer: Record<string, string> };
  learned: LearnedAlias[];
  /** Negotiated per-shop prices */
  rates: ShopRate[];
  voiceLogs: VoiceLog[];
  workspace: Workspace | null;
  sync: SyncState;
}

interface Actions {
  ensureSeeded(): void;
  startDemo(): void;
  startLive(d: Distributor, owner: { name: string; pin: string }): void;
  reset(): void;
  setLang(l: Lang): void;
  setVoiceLang(l: State["voiceLang"]): void;
  setSttEngine(e: State["sttEngine"]): void;
  /** The user's own pick in Settings: turns off automatic cloud speech. */
  chooseSttEngine(e: State["sttEngine"]): void;
  setAutoSpeak(v: boolean): void;
  setReplyLang(l: Lang): void;
  updateDistributor(d: Partial<Distributor>): void;
  // users
  addUser(name: string, role: Role, pin: string, phone?: string): User;
  updateUser(id: string, patch: Partial<Omit<User, "id" | "pinHash">> & { pin?: string }): void;
  login(id: string, pin: string): boolean;
  /** Demo shop only: switch person with one tap, no PIN. Refused for a real (live) business. */
  demoSwitch(id: string): boolean;
  logout(): void;
  // trade (amounts are immutable once written; corrections are voids + new entries)
  createOrder(retailerId: string, items: OrderItem[], source: Order["source"], transcript?: string, captureMs?: number, extra?: { terms?: Order["terms"]; urgent?: boolean }): Order;
  voidOrder(id: string, reason: string): boolean;
  markShared(orderId: string): void;
  addPayment(retailerId: string, amount: number, mode: Payment["mode"], source: Payment["source"], ref?: string, billId?: string): Payment;
  verifyPayment(id: string): void;
  voidPayment(id: string): void;
  addVisit(v: Omit<Visit, "id" | "at" | "userId" | "updatedAt">): Visit;
  setDelivery(orderId: string, patch: Partial<Delivery>): void;
  countStock(productId: string, counted: number, note?: string): number;
  upsertProducts(list: Product[], replace?: boolean): void;
  upsertRetailers(list: Retailer[], replace?: boolean): void;
  updateRetailer(id: string, patch: Partial<Retailer>): void;
  // business memory
  learn(kind: LearnedAlias["kind"], phrase: string, targetId: string, example?: string, value?: number): LearnedAlias | null;
  approve(kind: LearnedAlias["kind"], phrase: string): void;
  revoke(kind: LearnedAlias["kind"], phrase: string): void;
  /** @deprecated use revoke */
  forget(kind: LearnedAlias["kind"], phrase: string): void;
  setRate(retailerId: string, productId: string, price: number): ShopRate;
  approveRate(id: string): void;
  revokeRate(id: string): void;
  logVoice(transcript: string, kinds: string[], engine?: VoiceLog["engine"]): string;
  markCorrected(logId: string): void;
  // sync
  setWorkspace(w: Workspace | null): void;
  setSync(patch: Partial<SyncState>): void;
  applyRemote(records: SyncRecord[]): void;
}

export interface SyncRecord { kind: string; id: string; data: unknown; updatedAt: number }

const uid = () => Math.random().toString(36).slice(2, 10);

/** Device-lock PIN hash (FNV-1a). Not a password store: it only guards a shared phone. */
export function hashPin(userId: string, pin: string) {
  let h = 0x811c9dc5;
  for (const c of `vk:${userId}:${pin}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

const DEMO_USERS: User[] = [
  { id: "u-owner", name: "Rajesh", role: "owner", pinHash: hashPin("u-owner", "1111"), active: true },
  { id: "u-amit", name: "Amit", role: "salesman", pinHash: hashPin("u-amit", "2222"), active: true },
  { id: "u-ravi", name: "Ravi", role: "delivery", pinHash: hashPin("u-ravi", "3333"), active: true },
];

const initial = (): State => ({
  seeded: false,
  onboarded: false,
  mode: "demo",
  lang: "hi",
  voiceLang: "hi-IN",
  sttEngine: "browser",
  sttAuto: true,
  autoSpeak: true,
  replyLang: "hi",
  distributor: DEFAULT_DISTRIBUTOR,
  products: PRODUCTS.map((p) => ({ ...p })),
  retailers: RETAILERS.map(withState),
  orders: [],
  payments: [],
  openings: [],
  visits: [],
  stockMoves: [],
  events: [],
  users: DEMO_USERS,
  currentUserId: "u-owner",
  invoiceSeq: 1,
  aliases: { product: {}, retailer: {} },
  learned: [],
  rates: [],
  voiceLogs: [],
  workspace: null,
  sync: { lastPushAt: null, lastPullAt: null, lastError: null, busy: false },
});

const now = () => Date.now();

/** Is this payment proven? Cash in hand and gateway callbacks are; "UPI kar diya" said aloud is not. */
const autoVerified = (mode: Payment["mode"], source: Payment["source"]) =>
  source === "gateway" || source === "seed" || mode === "cash" || mode === "link";

// ---------- monotonic merges for sync: status only moves forward, amounts never change ----------
const DELIVERY_RANK = { pending: 0, out: 1, failed: 2, delivered: 3 } as const;
function mergeOrder(a: Order, b: Order): Order {
  const newer = (b.updatedAt ?? 0) > (a.updatedAt ?? 0) ? b : a;
  const da = a.delivery, db = b.delivery;
  const delivery = !da ? db : !db ? da : DELIVERY_RANK[db.status] > DELIVERY_RANK[da.status] ? db : DELIVERY_RANK[da.status] > DELIVERY_RANK[db.status] ? da : (db.at ?? 0) > (da.at ?? 0) ? db : da;
  return {
    ...newer,
    items: a.items, // bill lines are immutable after creation
    delivery,
    voidedAt: a.voidedAt ?? b.voidedAt, voidedBy: a.voidedBy ?? b.voidedBy, voidReason: a.voidReason ?? b.voidReason,
    sharedAt: a.sharedAt && b.sharedAt ? Math.min(a.sharedAt, b.sharedAt) : a.sharedAt ?? b.sharedAt,
    updatedAt: Math.max(a.updatedAt ?? 0, b.updatedAt ?? 0),
  };
}
function mergePayment(a: Payment, b: Payment): Payment {
  return {
    ...a,
    amount: a.amount, // immutable
    verified: !!(a.verified || b.verified), verifiedBy: a.verifiedBy ?? b.verifiedBy,
    voidedAt: a.voidedAt ?? b.voidedAt, voidedBy: a.voidedBy ?? b.voidedBy,
    updatedAt: Math.max(a.updatedAt ?? 0, b.updatedAt ?? 0),
  };
}

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => {
      const me = () => get().currentUserId ?? undefined;
      const log = (e: Omit<AuditEvent, "id" | "at" | "by">) =>
        set({ events: [...get().events, { id: `e${uid()}${now().toString(36)}`, at: now(), by: me(), ...e }].slice(-3000) });

      return {
        ...initial(),

        ensureSeeded() {
          if (get().seeded || get().mode === "live") return;
          const h = seedHistory();
          const salesmen = ["u-amit", "u-owner"];
          const orders = h.orders.map((o, i) => ({
            ...o,
            createdBy: o.createdBy ?? salesmen[i % 2],
            // older bills delivered (with no proof — they pre-date the app); recent ones still pending
            delivery: o.createdAt < now() - 30 * 3_600_000
              ? { orderId: o.id, status: "delivered" as const, userId: "u-ravi", at: o.createdAt + 5 * 3_600_000 }
              : { orderId: o.id, status: "pending" as const },
            captureMs: o.source === "voice" ? 25_000 + ((i * 7919) % 70_000) : undefined,
            // history bills were already sent to the retailer
            sharedAt: o.createdAt + 120_000,
          }));
          // demo: one of today's voice bills was never sent on WhatsApp, and one is marked urgent
          const unsent = orders.filter((o) => o.source === "voice" && o.createdAt < now() - 2.5 * 3_600_000 && o.createdAt > now() - 2 * 86_400_000).slice(-1)[0];
          if (unsent) delete (unsent as Partial<Order>).sharedAt;
          const urgent = orders.filter((o) => o.delivery.status === "pending" && o.createdAt < now() - 5 * 3_600_000).slice(-1)[0];
          if (urgent) (urgent as Order).urgent = true;
          // Catalogue stock numbers are what's *available*; add back what pending demo bills reserve.
          const reserved = new Map<string, number>();
          for (const o of orders) if (o.delivery.status !== "delivered" && o.source !== "seed") for (const it of o.items) reserved.set(it.productId, (reserved.get(it.productId) ?? 0) + it.qty);
          const products = get().products.map((p) => ({ ...p, stock: p.stock + (reserved.get(p.id) ?? 0) }));
          set({ seeded: true, products, orders, payments: h.payments, openings: h.openings, invoiceSeq: h.invoiceSeq, stockMoves: h.stockMoves, learned: [...h.learned, ...DEFAULT_TERMS], rates: h.rates });
        },
        startDemo() {
          set({ ...initial(), onboarded: true, lang: get().lang, replyLang: get().replyLang });
          get().ensureSeeded();
        },
        startLive(d, owner) {
          const terms = DEFAULT_TERMS;
          const ownerUser: User = { id: `u-${uid()}`, name: owner.name, role: "owner", pinHash: "", active: true, updatedAt: now() };
          ownerUser.pinHash = hashPin(ownerUser.id, owner.pin);
          set({
            ...initial(), lang: get().lang, replyLang: get().replyLang, onboarded: true, seeded: true, mode: "live", distributor: d,
            products: [], retailers: [], users: [ownerUser], currentUserId: ownerUser.id, learned: terms,
          });
        },
        reset() {
          const keep = { lang: get().lang, voiceLang: get().voiceLang, replyLang: get().replyLang };
          set({ ...initial(), ...keep });
        },
        setLang: (lang) => set({ lang }),
        setVoiceLang: (voiceLang) => set({ voiceLang }),
        setSttEngine: (sttEngine) => set({ sttEngine }),
        chooseSttEngine: (sttEngine) => set({ sttEngine, sttAuto: false }),
        setAutoSpeak: (autoSpeak) => set({ autoSpeak }),
        setReplyLang: (replyLang) => set({ replyLang }),
        updateDistributor: (d) => set({ distributor: { ...get().distributor, ...d } }),

        addUser(name, role, pin, phone) {
          const u: User = { id: `u-${uid()}`, name, role, pinHash: "", phone, active: true, updatedAt: now() };
          u.pinHash = hashPin(u.id, pin);
          set({ users: [...get().users, u] });
          return u;
        },
        updateUser(id, patch) {
          set({
            users: get().users.map((u) => {
              if (u.id !== id) return u;
              const { pin, ...rest } = patch;
              return { ...u, ...rest, ...(pin ? { pinHash: hashPin(u.id, pin) } : {}), updatedAt: now() };
            }),
          });
        },
        login(id, pin) {
          const u = get().users.find((x) => x.id === id && x.active);
          if (!u || u.pinHash !== hashPin(id, pin)) return false;
          set({ currentUserId: id });
          return true;
        },
        demoSwitch(id) {
          if (get().mode !== "demo") return false;
          if (!get().users.some((x) => x.id === id && x.active)) return false;
          set({ currentUserId: id });
          return true;
        },
        logout: () => set({ currentUserId: null }),

        createOrder(retailerId, items, source, transcript, captureMs, extra) {
          const t = now();
          const seq = get().invoiceSeq;
          const id = `o${seq}-${uid()}`;
          const order: Order = {
            id, invoiceNo: invoiceNo(t, seq), retailerId, items, createdAt: t, source, transcript,
            createdBy: me(), captureMs, delivery: { orderId: id, status: "pending" }, updatedAt: t,
            ...(extra?.terms ? { terms: extra.terms } : {}), ...(extra?.urgent ? { urgent: true } : {}),
          };
          // No stock is deducted here: a confirmed bill *reserves* stock; delivery moves it out.
          set({ orders: [...get().orders, order], invoiceSeq: seq + 1 });
          const r = get().retailers.find((x) => x.id === retailerId);
          log({ type: "order.create", source: source === "voice" ? "voice" : "manual", ref: id, summary: `${order.invoiceNo} · ${r?.name} · ${inr(orderTotals(order).total)}${order.terms ? ` · ${order.terms}` : ""}${order.urgent ? " · urgent" : ""}` });
          // "nakad sauda": paid on the spot → record the payment against this very bill
          if (extra?.terms === "cash" || extra?.terms === "upi") get().addPayment(retailerId, orderTotals(order).total, extra.terms, source === "voice" ? "voice" : "manual", order.invoiceNo, id);
          return order;
        },
        voidOrder(id, reason) {
          const o = get().orders.find((x) => x.id === id);
          if (!o || o.voidedAt || o.delivery?.status === "delivered") return false;
          const t = now();
          set({ orders: get().orders.map((x) => (x.id === id ? { ...x, voidedAt: t, voidedBy: me(), voidReason: reason, updatedAt: t } : x)) });
          log({ type: "order.void", ref: id, summary: `${o.invoiceNo} cancelled — ${reason}` });
          return true;
        },
        markShared(orderId) {
          const o = get().orders.find((x) => x.id === orderId);
          if (!o || o.sharedAt) return;
          const t = now();
          set({ orders: get().orders.map((x) => (x.id === orderId ? { ...x, sharedAt: t, updatedAt: t } : x)) });
          log({ type: "order.share", ref: orderId, summary: `${o.invoiceNo} sent on WhatsApp` });
        },
        addPayment(retailerId, amount, mode, source, ref, billId) {
          const t = now();
          const verified = autoVerified(mode, source);
          const p: Payment = { id: `p${uid()}${t.toString(36)}`, retailerId, amount, mode, createdAt: t, source, createdBy: me(), ref, verified, updatedAt: t, ...(billId ? { billId } : {}) };
          set({ payments: [...get().payments, p] });
          const r = get().retailers.find((x) => x.id === retailerId);
          log({ type: "payment.create", source: source === "voice" ? "voice" : source === "gateway" ? "gateway" : source === "delivery" ? "delivery" : "manual", ref: p.id, summary: `${inr(amount)} ${mode.toUpperCase()} from ${r?.name}${verified ? "" : " (unverified)"}` });
          return p;
        },
        verifyPayment(id) {
          const t = now();
          const p = get().payments.find((x) => x.id === id);
          if (!p || p.verified) return;
          set({ payments: get().payments.map((x) => (x.id === id ? { ...x, verified: true, verifiedBy: me(), updatedAt: t } : x)) });
          log({ type: "payment.verify", ref: id, summary: `${inr(p.amount)} ${p.mode.toUpperCase()} verified` });
        },
        voidPayment(id) {
          const t = now();
          const p = get().payments.find((x) => x.id === id);
          if (!p || p.voidedAt) return;
          set({ payments: get().payments.map((x) => (x.id === id ? { ...x, voidedAt: t, voidedBy: me(), updatedAt: t } : x)) });
          log({ type: "payment.void", ref: id, summary: `${inr(p.amount)} ${p.mode.toUpperCase()} reversed` });
        },
        addVisit(v) {
          const t = now();
          const visit: Visit = { ...v, id: `v${uid()}`, at: t, userId: me() ?? "", updatedAt: t };
          set({ visits: [...get().visits, visit] });
          log({ type: "visit.create", ref: visit.id, summary: `${get().retailers.find((r) => r.id === v.retailerId)?.name}: ${v.outcome}` });
          return visit;
        },
        setDelivery(orderId, patch) {
          const t = now();
          const o = get().orders.find((x) => x.id === orderId);
          if (!o) return;
          const was = o.delivery?.status;
          set({
            orders: get().orders.map((x) => (x.id === orderId
              ? { ...x, delivery: { ...(x.delivery ?? { orderId, status: "pending" }), ...patch, userId: me(), at: t }, updatedAt: t }
              : x)),
          });
          // Stock physically leaves the godown at dispatch (or at delivery if it was never dispatched).
          // A failed delivery brings it back. Move ids are deterministic → idempotent across retries/sync.
          // Each dispatch attempt gets its own deterministic ids (attempt 0, 1, 2…), so retries and
          // sync are idempotent, and a re-dispatch after a failed delivery deducts again.
          const mine = get().stockMoves.filter((m) => m.ref === orderId);
          const outs = mine.filter((m) => m.reason === "dispatch" || m.reason === "delivery").length / Math.max(1, o.items.length);
          const rets = mine.filter((m) => m.reason === "return").length / Math.max(1, o.items.length);
          const isOut = outs > rets;
          const suffix = (n: number) => (n > 0 ? `-r${n}` : "");
          if ((patch.status === "out" || patch.status === "delivered") && !isOut) {
            const reason = patch.status === "out" ? ("dispatch" as const) : ("delivery" as const);
            const n = Math.floor(outs);
            const moves = o.items.map((it) => ({ id: `mv-${orderId}-${it.productId}${suffix(n)}`, productId: it.productId, delta: -it.qty, reason, ref: orderId, at: t, by: me() }));
            set({ stockMoves: [...get().stockMoves, ...moves.filter((m) => !mine.some((x) => x.id === m.id))] });
          }
          if (patch.status === "failed" && isOut) {
            const n = Math.floor(rets);
            const moves = o.items.map((it) => ({ id: `mv-ret-${orderId}-${it.productId}${suffix(n)}`, productId: it.productId, delta: it.qty, reason: "return" as const, ref: orderId, at: t, by: me(), note: "Delivery failed — back to godown" }));
            set({ stockMoves: [...get().stockMoves, ...moves.filter((m) => !mine.some((x) => x.id === m.id))] });
          }
          log({ type: "delivery.update", source: "delivery", ref: orderId, summary: `${o.invoiceNo} → ${patch.status ?? was}${patch.cashCollected ? ` · ${inr(patch.cashCollected)} collected` : ""}${patch.signature ? " · signed" : ""}` });
        },
        countStock(productId, counted, note) {
          const s = get();
          const lvl = stockLevels(s.products, s.orders, s.stockMoves)[productId];
          if (!lvl) return 0;
          const delta = Math.round((counted - lvl.onHand) * 100) / 100;
          if (delta === 0) return 0;
          const t = now();
          set({ stockMoves: [...s.stockMoves, { id: `mv-count-${uid()}`, productId, delta, reason: "count", at: t, by: me(), note }] });
          log({ type: "stock.count", ref: productId, summary: `${s.products.find((p) => p.id === productId)?.name}: counted ${counted}, book said ${lvl.onHand} (${delta > 0 ? "+" : ""}${delta})` });
          return delta;
        },
        upsertProducts(list, replace) {
          const t = now();
          const base = replace ? [] : get().products;
          const map = new Map(base.map((p) => [p.id, p]));
          list.forEach((p) => map.set(p.id, { ...map.get(p.id), ...p, updatedAt: t }));
          set({ products: [...map.values()] });
          log({ type: "import", summary: `${list.length} products ${replace ? "replaced" : "imported"}` });
        },
        upsertRetailers(list, replace) {
          const t = now();
          const base = replace ? [] : get().retailers;
          const map = new Map(base.map((r) => [r.id, r]));
          list.forEach((r) => map.set(r.id, { ...map.get(r.id), ...r, updatedAt: t }));
          set({ retailers: [...map.values()] });
          log({ type: "import", summary: `${list.length} shops ${replace ? "replaced" : "imported"}` });
        },
        updateRetailer(id, patch) {
          set({ retailers: get().retailers.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: now() } : r)) });
        },

        learn(kind, phrase, targetId, example, value) {
          const key = aliasKey(phrase);
          if (!key) return null;
          const role = get().users.find((u) => u.id === get().currentUserId)?.role;
          const t = now();
          const entry: LearnedAlias = {
            phrase: key, spoken: phrase.trim(), kind, targetId, at: t, by: me(), example, ...(value ? { value } : {}),
            status: role === "owner" ? "approved" : "pending",
            ...(role === "owner" ? { reviewedBy: me(), reviewedAt: t } : {}),
          };
          set({ learned: [entry, ...get().learned.filter((l) => !(l.kind === kind && l.phrase === key))] });
          const target = kind === "product" ? get().products.find((p) => p.id === targetId)?.name
            : kind === "retailer" ? get().retailers.find((r) => r.id === targetId)?.name
              : kind === "unit" ? `${value} packets${targetId !== "*" ? ` (${get().products.find((p) => p.id === targetId)?.name})` : ""}` : targetId;
          log({ type: "memory.learn", summary: `"${key}" → ${target}${entry.status === "pending" ? " (awaiting approval)" : ""}` });
          return entry;
        },
        approve(kind, phrase) {
          const t = now();
          set({ learned: get().learned.map((l) => (l.kind === kind && l.phrase === phrase ? { ...l, status: "approved", reviewedBy: me(), reviewedAt: t } : l)) });
          log({ type: "memory.approve", summary: `"${phrase}" approved for the team` });
        },
        revoke(kind, phrase) {
          const t = now();
          set({ learned: get().learned.map((l) => (l.kind === kind && l.phrase === phrase ? { ...l, status: "revoked", reviewedBy: me(), reviewedAt: t } : l)) });
          log({ type: "memory.revoke", summary: `"${phrase}" removed from memory` });
        },
        forget(kind, phrase) { get().revoke(kind, phrase); },
        setRate(retailerId, productId, price) {
          const role = get().users.find((u) => u.id === get().currentUserId)?.role;
          const t = now();
          const rate: ShopRate = {
            id: `rate-${retailerId}-${productId}-${t.toString(36)}`, retailerId, productId, price, at: t, by: me(),
            status: role === "owner" ? "approved" : "pending", ...(role === "owner" ? { reviewedBy: me(), reviewedAt: t } : {}),
          };
          // a new approved rate replaces the previous one for this shop+product (kept as revoked history)
          set({
            rates: [rate, ...get().rates.map((r) => (rate.status === "approved" && r.retailerId === retailerId && r.productId === productId && r.status !== "revoked" ? { ...r, status: "revoked" as const, reviewedAt: t, reviewedBy: me() } : r))],
          });
          log({ type: "rate.set", summary: `${get().retailers.find((r) => r.id === retailerId)?.name} · ${get().products.find((p) => p.id === productId)?.name} @ ${inr(price)}${rate.status === "pending" ? " (awaiting approval)" : ""}` });
          return rate;
        },
        approveRate(id) {
          const t = now();
          const r0 = get().rates.find((r) => r.id === id);
          if (!r0) return;
          set({
            rates: get().rates.map((r) => (r.id === id ? { ...r, status: "approved", reviewedBy: me(), reviewedAt: t }
              : r.retailerId === r0.retailerId && r.productId === r0.productId && r.status === "approved" ? { ...r, status: "revoked", reviewedBy: me(), reviewedAt: t } : r)),
          });
          log({ type: "rate.approve", summary: `Rate ${inr(r0.price)} approved` });
        },
        revokeRate(id) {
          const t = now();
          set({ rates: get().rates.map((r) => (r.id === id ? { ...r, status: "revoked", reviewedBy: me(), reviewedAt: t } : r)) });
          log({ type: "rate.revoke", summary: `Rate removed` });
        },
        logVoice(transcript, kinds, engine = "browser") {
          const id = uid();
          set({ voiceLogs: [{ id, at: now(), transcript, kinds, corrected: false, userId: me(), engine }, ...get().voiceLogs].slice(0, 500) });
          return id;
        },
        markCorrected(logId) {
          set({ voiceLogs: get().voiceLogs.map((l) => (l.id === logId ? { ...l, corrected: true } : l)) });
        },

        setWorkspace: (workspace) => set({ workspace, sync: { ...get().sync, lastPushAt: null, lastPullAt: null, lastError: null } }),
        setSync: (patch) => set({ sync: { ...get().sync, ...patch } }),
        applyRemote(records) {
          const s = get();
          const lww = <T extends { id: string; updatedAt?: number }>(list: T[], kind: string) => {
            const map = new Map(list.map((x) => [x.id, x]));
            for (const r of records) {
              if (r.kind !== kind) continue;
              const cur = map.get(r.id);
              if (!cur || (cur.updatedAt ?? 0) < r.updatedAt) map.set(r.id, { ...(r.data as T), updatedAt: r.updatedAt });
            }
            return [...map.values()];
          };
          const mergeWith = <T extends { id: string }>(list: T[], kind: string, fn: (a: T, b: T) => T) => {
            const map = new Map(list.map((x) => [x.id, x]));
            for (const r of records) {
              if (r.kind !== kind) continue;
              const cur = map.get(r.id);
              map.set(r.id, cur ? fn(cur, r.data as T) : (r.data as T));
            }
            return [...map.values()];
          };
          const union = <T extends { id: string }>(list: T[], kind: string) => {
            const have = new Set(list.map((x) => x.id));
            return [...list, ...records.filter((r) => r.kind === kind && !have.has(r.id)).map((r) => r.data as T)];
          };
          const learned = (() => {
            const map = new Map(s.learned.map((l) => [`${l.kind}:${l.phrase}`, l]));
            for (const r of records) {
              if (r.kind !== "alias") continue;
              const d = r.data as LearnedAlias;
              const k = `${d.kind}:${d.phrase}`;
              const cur = map.get(k);
              const stamp = (x: LearnedAlias) => Math.max(x.at, x.reviewedAt ?? 0);
              if (!cur || stamp(cur) < stamp(d)) map.set(k, d);
            }
            return [...map.values()].sort((a, b) => b.at - a.at);
          })();
          const patch: Partial<State> = {
            products: lww(s.products, "product"),
            retailers: lww(s.retailers, "retailer"),
            orders: mergeWith(s.orders, "order", mergeOrder),
            payments: mergeWith(s.payments, "payment", mergePayment),
            visits: union(s.visits, "visit"),
            users: lww(s.users, "user"),
            stockMoves: union(s.stockMoves, "move"),
            rates: (() => {
              const map = new Map(s.rates.map((r) => [r.id, r]));
              for (const r of records) {
                if (r.kind !== "rate") continue;
                const d = r.data as ShopRate;
                const cur = map.get(d.id);
                if (!cur || (cur.reviewedAt ?? cur.at) < (d.reviewedAt ?? d.at)) map.set(d.id, d);
              }
              return [...map.values()].sort((a, b) => b.at - a.at);
            })(),
            events: union(s.events, "event").sort((a, b) => a.at - b.at),
            learned,
          };
          const dist = records.filter((r) => r.kind === "distributor").sort((a, b) => b.updatedAt - a.updatedAt)[0];
          if (dist) patch.distributor = { ...s.distributor, ...(dist.data as Distributor) };
          patch.invoiceSeq = Math.max(s.invoiceSeq, ...((patch.orders ?? []).map((o) => Number(o.invoiceNo.split("/").pop()) + 1).filter(Boolean)));
          set(patch);
        },
      };
    },
    {
      name: "voicekhata-v1",
      version: 5,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      migrate: (persisted, version) => {
        let p = persisted as Partial<State>;
        const base = initial();
        if (version < 2) {
          p = {
            ...base, ...p, onboarded: true, mode: "demo",
            distributor: { ...base.distributor, ...p.distributor, gstin: base.distributor.gstin },
            retailers: (p.retailers ?? base.retailers).map(withState),
            users: base.users, currentUserId: "u-owner",
            orders: (p.orders ?? []).map((o) => ({ ...o, delivery: o.delivery ?? { orderId: o.id, status: "delivered" as const } })),
          };
        }
        if (version < 3) {
          p = {
            ...p,
            stockMoves: p.stockMoves ?? [],
            events: p.events ?? [],
            payments: (p.payments ?? []).map((x) => ({ ...x, verified: x.verified ?? true })),
            learned: (p.learned ?? []).map((l) => ({ ...l, status: l.status ?? "approved", by: l.by ?? "u-owner" })),
          };
        }
        if (version < 4) {
          const have = new Set((p.learned ?? []).map((l) => `${l.kind}:${l.phrase}`));
          p = { ...p, rates: p.rates ?? [], learned: [...(p.learned ?? []), ...DEFAULT_TERMS.filter((l) => !have.has(`${l.kind}:${l.phrase}`))] };
        }
        if (version < 5 && p.mode !== "live") {
          // demo catalogue moved from per-carton to per-piece prices: re-seed the demo books
          p = { ...p, products: base.products, orders: [], payments: [], openings: [], stockMoves: [], rates: [], visits: [], events: [], invoiceSeq: 1, seeded: false };
        }
        return p as State;
      },
      partialize: (s) => ({ ...s, sync: { ...s.sync, busy: false } }),
    },
  ),
);

const inForce = (l: LearnedAlias, userId: string | null) => l.status !== "revoked" && !(l.status === "pending" && l.by !== userId);

/** The vocabulary in force for this user: team-approved terms + this user's own pending ones. */
export function activeAliases(learned: LearnedAlias[], userId: string | null) {
  const out = {
    product: {} as Record<string, string>,
    retailer: {} as Record<string, string>,
    units: [] as { key: string; productId: string; value: number }[],
    phrases: [] as { key: string; meaning: string }[],
  };
  for (const l of learned) {
    if (!inForce(l, userId)) continue;
    if (l.kind === "product" || l.kind === "retailer") out[l.kind][l.phrase] ??= l.targetId;
    else if (l.kind === "unit" && l.value) out.units.push({ key: l.phrase, productId: l.targetId, value: l.value });
    else if (l.kind === "phrase") out.phrases.push({ key: l.phrase, meaning: l.targetId });
  }
  return out;
}

/** Approved negotiated price for a shop + product, if any. */
export const shopRate = (rates: ShopRate[], retailerId: string | null, productId: string) =>
  retailerId ? rates.find((r) => r.retailerId === retailerId && r.productId === productId && r.status === "approved") : undefined;

/** Business expressions every new workspace starts with (owner can add or remove). */
const DEFAULT_TERMS: LearnedAlias[] = [
  ["khata mein daal do", "credit"], ["khate mein daal do", "credit"], ["khata mein likh do", "credit"], ["udhaar mein likh do", "credit"],
  ["nakad sauda", "cash"], ["cash mein diya", "cash"], ["paisa haath mein mila", "cash"],
  ["upi se pay kar diya", "upi"],
  ["jaldi bhejna", "urgent"], ["aaj hi bhejna", "urgent"], ["urgent hai", "urgent"],
].map(([spoken, meaning]) => ({
  phrase: aliasKey(spoken), spoken, kind: "phrase" as const, targetId: meaning, at: 0, by: "u-owner", status: "approved" as const,
}));

export function useMaps() {
  const products = useStore((s) => s.products);
  const retailers = useStore((s) => s.retailers);
  return {
    productById: Object.fromEntries(products.map((p) => [p.id, p])) as Record<string, Product>,
    retailerById: Object.fromEntries(retailers.map((r) => [r.id, r])) as Record<string, Retailer>,
  };
}

export function useCurrentUser() {
  return useStore((s) => s.users.find((u) => u.id === s.currentUserId) ?? null);
}

export const can = (role: Role | undefined, action: "settings" | "team" | "metrics" | "import" | "order" | "deliver" | "visit" | "payment" | "approve" | "void") => {
  if (!role) return false;
  if (role === "owner") return true;
  if (role === "salesman") return ["order", "visit", "payment"].includes(action);
  return ["deliver", "payment"].includes(action);
};
