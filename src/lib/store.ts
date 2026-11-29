"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_DISTRIBUTOR, PRODUCTS, RETAILERS, withState } from "@/data/catalog";
import { invoiceNo } from "./domain";
import { aliasKey } from "./nlu/match";
import { seedHistory } from "./seed";
import type {
  Delivery, Distributor, Lang, LearnedAlias, Opening, Order, OrderItem, Payment, Product, Retailer, Role, User, Visit, VoiceLog,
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
  users: User[];
  currentUserId: string | null;
  invoiceSeq: number;
  aliases: { product: Record<string, string>; retailer: Record<string, string> };
  learned: LearnedAlias[];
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
  setAutoSpeak(v: boolean): void;
  setReplyLang(l: Lang): void;
  updateDistributor(d: Partial<Distributor>): void;
  // users
  addUser(name: string, role: Role, pin: string, phone?: string): User;
  updateUser(id: string, patch: Partial<Omit<User, "id" | "pinHash">> & { pin?: string }): void;
  login(id: string, pin: string): boolean;
  logout(): void;
  // trade
  createOrder(retailerId: string, items: OrderItem[], source: Order["source"], transcript?: string, captureMs?: number): Order;
  addPayment(retailerId: string, amount: number, mode: Payment["mode"], source: Payment["source"], ref?: string): Payment;
  addVisit(v: Omit<Visit, "id" | "at" | "userId" | "updatedAt">): Visit;
  setDelivery(orderId: string, patch: Partial<Delivery>): void;
  upsertProducts(list: Product[], replace?: boolean): void;
  upsertRetailers(list: Retailer[], replace?: boolean): void;
  updateRetailer(id: string, patch: Partial<Retailer>): void;
  // learning
  learn(kind: "product" | "retailer", phrase: string, targetId: string): boolean;
  forget(kind: "product" | "retailer", phrase: string): void;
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
  autoSpeak: true,
  replyLang: "hi",
  distributor: DEFAULT_DISTRIBUTOR,
  products: PRODUCTS.map((p) => ({ ...p })),
  retailers: RETAILERS.map(withState),
  orders: [],
  payments: [],
  openings: [],
  visits: [],
  users: DEMO_USERS,
  currentUserId: "u-owner",
  invoiceSeq: 1,
  aliases: { product: {}, retailer: {} },
  learned: [],
  voiceLogs: [],
  workspace: null,
  sync: { lastPushAt: null, lastPullAt: null, lastError: null, busy: false },
});

const now = () => Date.now();

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...initial(),

      ensureSeeded() {
        if (get().seeded || get().mode === "live") return;
        const h = seedHistory();
        const salesmen = ["u-amit", "u-owner"];
        const orders = h.orders.map((o, i) => ({
          ...o,
          createdBy: salesmen[i % 2],
          // older orders delivered; today's still pending
          delivery: o.createdAt < now() - 20 * 3_600_000
            ? { orderId: o.id, status: "delivered" as const, userId: "u-ravi", at: o.createdAt + 5 * 3_600_000 }
            : { orderId: o.id, status: "pending" as const },
          captureMs: o.source === "voice" ? 25_000 + ((i * 7919) % 70_000) : undefined,
        }));
        set({ seeded: true, orders, payments: h.payments, openings: h.openings, invoiceSeq: h.invoiceSeq });
      },
      startDemo() {
        set({ ...initial(), onboarded: true, lang: get().lang });
        get().ensureSeeded();
      },
      startLive(d, owner) {
        const ownerUser: User = { id: `u-${uid()}`, name: owner.name, role: "owner", pinHash: "", active: true, updatedAt: now() };
        ownerUser.pinHash = hashPin(ownerUser.id, owner.pin);
        set({
          ...initial(), lang: get().lang, onboarded: true, seeded: true, mode: "live", distributor: d,
          products: [], retailers: [], users: [ownerUser], currentUserId: ownerUser.id,
        });
      },
      reset() {
        const keep = { lang: get().lang, voiceLang: get().voiceLang, replyLang: get().replyLang };
        set({ ...initial(), ...keep });
      },
      setLang: (lang) => set({ lang }),
      setVoiceLang: (voiceLang) => set({ voiceLang }),
      setSttEngine: (sttEngine) => set({ sttEngine }),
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
      logout: () => set({ currentUserId: null }),

      createOrder(retailerId, items, source, transcript, captureMs) {
        const t = now();
        const seq = get().invoiceSeq;
        const id = `o${seq}-${uid()}`;
        const order: Order = {
          id, invoiceNo: invoiceNo(t, seq), retailerId, items, createdAt: t, source, transcript,
          createdBy: get().currentUserId ?? undefined, captureMs, delivery: { orderId: id, status: "pending" }, updatedAt: t,
        };
        const stockDelta = new Map<string, number>();
        items.forEach((i) => stockDelta.set(i.productId, (stockDelta.get(i.productId) ?? 0) + i.qty));
        set({
          orders: [...get().orders, order],
          invoiceSeq: seq + 1,
          products: get().products.map((p) => (stockDelta.has(p.id) ? { ...p, stock: Math.max(0, Math.round((p.stock - stockDelta.get(p.id)!) * 100) / 100), updatedAt: t } : p)),
        });
        return order;
      },
      addPayment(retailerId, amount, mode, source, ref) {
        const t = now();
        const p: Payment = { id: `p${uid()}`, retailerId, amount, mode, createdAt: t, source, createdBy: get().currentUserId ?? undefined, ref, updatedAt: t };
        set({ payments: [...get().payments, p] });
        return p;
      },
      addVisit(v) {
        const t = now();
        const visit: Visit = { ...v, id: `v${uid()}`, at: t, userId: get().currentUserId ?? "", updatedAt: t };
        set({ visits: [...get().visits, visit] });
        return visit;
      },
      setDelivery(orderId, patch) {
        const t = now();
        set({
          orders: get().orders.map((o) => (o.id === orderId
            ? { ...o, delivery: { ...(o.delivery ?? { orderId, status: "pending" }), ...patch, userId: get().currentUserId ?? undefined, at: t }, updatedAt: t }
            : o)),
        });
      },
      upsertProducts(list, replace) {
        const t = now();
        const base = replace ? [] : get().products;
        const map = new Map(base.map((p) => [p.id, p]));
        list.forEach((p) => map.set(p.id, { ...map.get(p.id), ...p, updatedAt: t }));
        set({ products: [...map.values()] });
      },
      upsertRetailers(list, replace) {
        const t = now();
        const base = replace ? [] : get().retailers;
        const map = new Map(base.map((r) => [r.id, r]));
        list.forEach((r) => map.set(r.id, { ...map.get(r.id), ...r, updatedAt: t }));
        set({ retailers: [...map.values()] });
      },
      updateRetailer(id, patch) {
        set({ retailers: get().retailers.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: now() } : r)) });
      },

      learn(kind, phrase, targetId) {
        const key = aliasKey(phrase);
        if (!key) return false;
        const map = { ...get().aliases[kind], [key]: targetId };
        set({
          aliases: { ...get().aliases, [kind]: map },
          learned: [{ phrase: key, kind, targetId, at: now() }, ...get().learned.filter((l) => !(l.kind === kind && l.phrase === key))],
        });
        return true;
      },
      forget(kind, phrase) {
        const map = { ...get().aliases[kind] };
        delete map[phrase];
        set({ aliases: { ...get().aliases, [kind]: map }, learned: get().learned.filter((l) => !(l.kind === kind && l.phrase === phrase)) });
      },
      logVoice(transcript, kinds, engine = "browser") {
        const id = uid();
        set({ voiceLogs: [{ id, at: now(), transcript, kinds, corrected: false, userId: get().currentUserId ?? undefined, engine }, ...get().voiceLogs].slice(0, 500) });
        return id;
      },
      markCorrected(logId) {
        set({ voiceLogs: get().voiceLogs.map((l) => (l.id === logId ? { ...l, corrected: true } : l)) });
      },

      setWorkspace: (workspace) => set({ workspace, sync: { ...get().sync, lastPushAt: null, lastPullAt: null, lastError: null } }),
      setSync: (patch) => set({ sync: { ...get().sync, ...patch } }),
      applyRemote(records) {
        // last-write-wins merge by updatedAt
        const s = get();
        const merge = <T extends { id: string; updatedAt?: number }>(list: T[], kind: string) => {
          const map = new Map(list.map((x) => [x.id, x]));
          for (const r of records) {
            if (r.kind !== kind) continue;
            const cur = map.get(r.id);
            if (!cur || (cur.updatedAt ?? 0) < r.updatedAt) map.set(r.id, { ...(r.data as T), updatedAt: r.updatedAt });
          }
          return [...map.values()];
        };
        const patch: Partial<State> = {
          products: merge(s.products, "product"),
          retailers: merge(s.retailers, "retailer"),
          orders: merge(s.orders, "order"),
          payments: merge(s.payments, "payment"),
          visits: merge(s.visits, "visit"),
          users: merge(s.users, "user"),
        };
        const dist = records.filter((r) => r.kind === "distributor").sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (dist) patch.distributor = { ...s.distributor, ...(dist.data as Distributor) };
        const aliasRecs = records.filter((r) => r.kind === "alias");
        if (aliasRecs.length) {
          const a = { product: { ...s.aliases.product }, retailer: { ...s.aliases.retailer } };
          for (const r of aliasRecs) { const d = r.data as LearnedAlias; a[d.kind][d.phrase] = d.targetId; }
          patch.aliases = a;
        }
        const maxSeq = Math.max(s.invoiceSeq, ...((patch.orders ?? []).map((o) => Number(o.invoiceNo.split("/").pop()) + 1).filter(Boolean)));
        patch.invoiceSeq = maxSeq;
        set(patch);
      },
    }),
    {
      name: "voicekhata-v1",
      version: 2,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      migrate: (persisted, version) => {
        const p = persisted as Partial<State>;
        if (version < 2) {
          const base = initial();
          return {
            ...base, ...p, onboarded: true, mode: "demo",
            distributor: { ...base.distributor, ...p.distributor, gstin: base.distributor.gstin },
            retailers: (p.retailers ?? base.retailers).map(withState),
            users: base.users, currentUserId: "u-owner",
            orders: (p.orders ?? []).map((o) => ({ ...o, delivery: o.delivery ?? { orderId: o.id, status: "delivered" as const } })),
          } as State;
        }
        return p as State;
      },
      partialize: (s) => ({ ...s, sync: { ...s.sync, busy: false } }),
    },
  ),
);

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

export const can = (role: Role | undefined, action: "settings" | "team" | "metrics" | "import" | "order" | "deliver" | "visit" | "payment") => {
  if (!role) return false;
  if (role === "owner") return true;
  if (role === "salesman") return ["order", "visit", "payment"].includes(action);
  return ["deliver", "payment"].includes(action);
};
