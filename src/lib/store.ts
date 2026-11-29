"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_DISTRIBUTOR, PRODUCTS, RETAILERS } from "@/data/catalog";
import { invoiceNo } from "./domain";
import { aliasKey } from "./nlu/match";
import { seedHistory } from "./seed";
import type { Distributor, Lang, LearnedAlias, Opening, Order, OrderItem, Payment, Product, Retailer, VoiceLog } from "./types";

interface State {
  seeded: boolean;
  lang: Lang;
  voiceLang: "hi-IN" | "en-IN";
  autoSpeak: boolean;
  distributor: Distributor;
  products: Product[];
  retailers: Retailer[];
  orders: Order[];
  payments: Payment[];
  openings: Opening[];
  invoiceSeq: number;
  aliases: { product: Record<string, string>; retailer: Record<string, string> };
  learned: LearnedAlias[];
  voiceLogs: VoiceLog[];
}

interface Actions {
  ensureSeeded(): void;
  reset(): void;
  setLang(l: Lang): void;
  setVoiceLang(l: State["voiceLang"]): void;
  setAutoSpeak(v: boolean): void;
  updateDistributor(d: Partial<Distributor>): void;
  createOrder(retailerId: string, items: OrderItem[], source: Order["source"], transcript?: string): Order;
  addPayment(retailerId: string, amount: number, mode: Payment["mode"], source: Payment["source"]): Payment;
  learn(kind: "product" | "retailer", phrase: string, targetId: string): boolean;
  forget(kind: "product" | "retailer", phrase: string): void;
  logVoice(transcript: string, kinds: string[], corrected?: boolean): void;
}

const initial = (): State => ({
  seeded: false,
  lang: "hi",
  voiceLang: "hi-IN",
  autoSpeak: true,
  distributor: DEFAULT_DISTRIBUTOR,
  products: PRODUCTS.map((p) => ({ ...p })),
  retailers: RETAILERS.map((r) => ({ ...r })),
  orders: [],
  payments: [],
  openings: [],
  invoiceSeq: 1,
  aliases: { product: {}, retailer: {} },
  learned: [],
  voiceLogs: [],
});

const uid = () => Math.random().toString(36).slice(2, 10);

export const useStore = create<State & Actions>()(
  persist(
    (set, get) => ({
      ...initial(),
      ensureSeeded() {
        if (get().seeded) return;
        const h = seedHistory();
        set({ seeded: true, orders: h.orders, payments: h.payments, openings: h.openings, invoiceSeq: h.invoiceSeq });
      },
      reset() {
        const keep = { lang: get().lang, voiceLang: get().voiceLang, distributor: get().distributor };
        set({ ...initial(), ...keep });
        get().ensureSeeded();
      },
      setLang: (lang) => set({ lang }),
      setVoiceLang: (voiceLang) => set({ voiceLang }),
      setAutoSpeak: (autoSpeak) => set({ autoSpeak }),
      updateDistributor: (d) => set({ distributor: { ...get().distributor, ...d } }),
      createOrder(retailerId, items, source, transcript) {
        const now = Date.now();
        const seq = get().invoiceSeq;
        const order: Order = { id: `o${seq}-${uid()}`, invoiceNo: invoiceNo(now, seq), retailerId, items, createdAt: now, source, transcript };
        const stockDelta = new Map<string, number>();
        items.forEach((i) => stockDelta.set(i.productId, (stockDelta.get(i.productId) ?? 0) + i.qty));
        set({
          orders: [...get().orders, order],
          invoiceSeq: seq + 1,
          products: get().products.map((p) => (stockDelta.has(p.id) ? { ...p, stock: Math.max(0, Math.round((p.stock - stockDelta.get(p.id)!) * 100) / 100) } : p)),
        });
        return order;
      },
      addPayment(retailerId, amount, mode, source) {
        const p: Payment = { id: `p${uid()}`, retailerId, amount, mode, createdAt: Date.now(), source };
        set({ payments: [...get().payments, p] });
        return p;
      },
      learn(kind, phrase, targetId) {
        const key = aliasKey(phrase);
        if (!key) return false;
        const map = { ...get().aliases[kind], [key]: targetId };
        set({
          aliases: { ...get().aliases, [kind]: map },
          learned: [{ phrase: key, kind, targetId, at: Date.now() }, ...get().learned.filter((l) => !(l.kind === kind && l.phrase === key))],
        });
        return true;
      },
      forget(kind, phrase) {
        const map = { ...get().aliases[kind] };
        delete map[phrase];
        set({ aliases: { ...get().aliases, [kind]: map }, learned: get().learned.filter((l) => !(l.kind === kind && l.phrase === phrase)) });
      },
      logVoice(transcript, kinds, corrected = false) {
        set({ voiceLogs: [{ id: uid(), at: Date.now(), transcript, kinds, corrected }, ...get().voiceLogs].slice(0, 200) });
      },
    }),
    {
      name: "voicekhata-v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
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
