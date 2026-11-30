"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Khatu, type KhatuState } from "@/components/Khatu";
import { ProductPicker, RetailerPicker } from "@/components/Pickers";
import { Badge, Card, Icon, toast } from "@/components/ui";
import { inr, lineTotals, openBills, orderTotals, retailerLedger, stockLevels } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { createMatcher } from "@/lib/nlu/match";
import { parse, yesNo, type Command } from "@/lib/nlu/parse";
import { romanize } from "@/lib/nlu/normalize";
import { ask, SAMPLE_QUESTIONS, type Answer, type Slots } from "@/lib/ask";
import { planItems, planPayment, planRetailer, repeatItems, termReasons, validateOrder, type Ctx, type Reason } from "@/lib/nlu/understand";
import { duesReply, orderReadback, paymentReadback, stockReply } from "@/lib/replies";
import { whatsappText, waLink } from "@/lib/share";
import { activeAliases, can, useCurrentUser, useMaps, useStore } from "@/lib/store";
import { briefing } from "@/lib/domain";
import { useIntegrations } from "@/lib/sync";
import { browserSpeechBlocked, speak, stopSpeaking, useClipRecorder, useSpeechRecognition } from "@/lib/voice";
import { outcomeLabel } from "@/lib/labels";

type Src = "learned" | "fuzzy" | "none" | "manual" | "history" | "repeat";
interface DItem { key: string; phrase: string; productId: string | null; qty: number; source: Src; confidence: number; alternatives: string[]; justLearned?: boolean; reasons?: Reason[]; ask?: string[]; price?: number }
interface DOrder {
  key: string; kind: "order"; retailerId: string | null; retailerPhrase: string; retailerSource: Src; retailerAlts: string[]; items: DItem[];
  status: "pending" | "saved" | "cancelled"; orderId?: string;
  excluded: { phrase: string; productId: string | null }[]; repeatOf?: string; inferred?: boolean;
  retailerAsk?: string[]; terms?: "credit" | "cash" | "upi"; urgent?: boolean; phrasesUsed?: { phrase: string; meaning: string }[];
}
interface DPayment { key: string; kind: "payment"; retailerId: string | null; retailerPhrase: string; amount: number | null; mode: "cash" | "upi" | "cheque"; status: "pending" | "saved" | "cancelled"; allocation?: boolean; inferred?: boolean; retailerAsk?: string[]; billId?: string }
interface DAnswer { key: string; kind: "answer"; icon: string; title: string; text: string; speech?: string; href?: string; confused?: boolean }
interface DVisit { key: string; kind: "visit"; retailerId: string | null; retailerPhrase: string; outcome: "no_order" | "follow_up" | "closed"; followUpDays: number | null; note: string; status: "pending" | "saved" | "cancelled" }
interface DDelivery { key: string; kind: "delivery"; retailerId: string | null; retailerPhrase: string; orderId: string | null; cash: number | null; mode: "cash" | "upi" | "cheque"; failed: boolean; status: "pending" | "saved" | "cancelled" }
interface DInsight { key: string; kind: "insight"; answer: Answer }
interface DSuggest { key: string; kind: "suggest"; text: string; suggestions: string[] }
type Draft = DOrder | DPayment | DAnswer | DVisit | DDelivery | DInsight | DSuggest;

/** Oldest undelivered bill for a shop — what the delivery person is most likely dropping off. */
function pendingOrderFor(retailerId: string | null) {
  if (!retailerId) return null;
  return useStore.getState().orders.filter((o) => o.retailerId === retailerId && o.delivery?.status !== "delivered").sort((a, b) => a.createdAt - b.createdAt)[0]?.id ?? null;
}

const k = () => Math.random().toString(36).slice(2, 9);
const ctxOf = (st: ReturnType<typeof useStore.getState>): Ctx => ({
  products: st.products, retailers: st.retailers, orders: st.orders, payments: st.payments, openings: st.openings,
  stockMoves: st.stockMoves, learned: st.learned, users: st.users,
  rates: st.rates, units: activeAliases(st.learned, st.currentUserId).units,
});
const ORDINALS: Record<string, number> = { pehla: 0, pahla: 0, first: 0, ek: 0, "1": 0, pehle: 0, doosra: 1, dusra: 1, second: 1, do: 1, "2": 1, teesra: 2, tisra: 2, third: 2, teen: 2, "3": 2, chautha: 3, fourth: 3, char: 3, "4": 3 };


/** Shop, owner and product names, so cloud speech spells them the way the catalogue does. */
function speechHints() {
  const st = useStore.getState();
  const names = [
    ...st.retailers.slice(0, 150).flatMap((r) => [r.name, r.owner]),
    ...st.products.slice(0, 150).map((p) => p.name),
  ];
  return [...new Set(names.filter(Boolean))];
}

export default function OrderPage() {
  const { t, lang } = useT();
  const s = useStore();
  const { productById, retailerById } = useMaps();
  const sr = useSpeechRecognition();
  // Cloud speech (Gemini) is the default whenever the server has a key, unless the
  // user picked another engine in Settings. If it fails this session (rate limit,
  // offline), fall back to the free engines until the page is reopened.
  const [cloudDown, setCloudDown] = useState(false);
  const cloud = useClipRecorder({
    onError: (eng) => {
      if (eng !== "cloud" || !useStore.getState().sttAuto) return;
      setCloudDown(true);
      toast(useStore.getState().lang === "hi" ? "क्लाउड आवाज़ अभी नहीं चल रही — मुफ़्त आवाज़ पहचान पर चल रहे हैं। फिर से बोलिए" : "Cloud speech isn't working right now — using free speech recognition. Try again", "learn");
    },
  });
  const sl = s.replyLang; // language Khatu speaks in (independent of the screen language)
  const user = useCurrentUser();
  const startedAt = useRef<number | null>(null);
  const logId = useRef<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [text, setText] = useState("");
  const [transcript, setTranscript] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [phase, setPhase] = useState<"idle" | "speaking" | "confirm">("idle");
  const [picker, setPicker] = useState<null | { type: "product"; dkey: string; ikey?: string } | { type: "retailer"; dkey: string }>(null);
  const handleRef = useRef<(t: string) => void>(() => {});
  const lastAsk = useRef<{ tool: Answer["tool"]; slots: Slots } | null>(null);
  const chooseProductRef = useRef<(dkey: string, ikey: string | undefined, id: string) => void>(() => {});
  const chooseRetailerRef = useRef<(dkey: string, id: string) => void>(() => {});
  const engineRef = useRef<"browser" | "cloud" | "local" | "typed">("typed");

  // Shared business memory: team-approved terms + this user's own pending ones
  const aliasMap = useMemo(() => activeAliases(s.learned, s.currentUserId), [s.learned, s.currentUserId]);
  const matcher = useMemo(() => createMatcher(s.products, s.retailers, aliasMap), [s.products, s.retailers, aliasMap]);

  const update = useCallback((key: string, fn: (d: Draft) => Draft) => setDrafts((ds) => ds.map((d) => (d.key === key ? fn(d) : d))), []);

  // ---------- turn parsed commands into editable drafts ----------
  const toDrafts = useCallback((cmds: Command[]): Draft[] => {
    const st = useStore.getState();
    const ctx = { orders: st.orders, payments: st.payments, openings: st.openings, retailers: st.retailers, products: st.products };
    return cmds.map((c): Draft => {
      switch (c.kind) {
        case "order": {
          const rid = c.retailer.retailerId;
          const rep = c.repeat ? repeatItems(rid, ctxOf(st)) : null;
          const plans = rep ? rep.items : planItems(c.items, rid, ctxOf(st), st.currentUserId);
          const pr = c.retailerInferred ? { retailerId: rid } : planRetailer(c.retailer.match, c.retailer.phrase);
          return {
            key: k(), kind: "order", status: "pending",
            retailerId: pr.retailerId, retailerAsk: pr.ask, retailerPhrase: c.retailer.phrase, retailerSource: c.retailer.match.source, retailerAlts: c.retailer.match.alternatives,
            terms: c.terms, urgent: c.urgent,
            phrasesUsed: c.phrasesUsed?.map((p) => ({ ...p, phrase: st.learned.find((l) => l.kind === "phrase" && l.phrase === p.phrase)?.spoken ?? p.phrase })),
            items: plans.map((i) => ({ key: k(), phrase: i.phrase, productId: i.productId, qty: i.qty, source: i.source, confidence: i.confidence, alternatives: i.alternatives, reasons: i.reasons, ask: i.ask, price: i.price })),
            excluded: c.excluded, repeatOf: rep?.from?.invoiceNo, inferred: c.retailerInferred,
          };
        }
        case "payment": {
          const pr = c.retailerInferred ? { retailerId: c.retailer.retailerId } : planRetailer(c.retailer.match, c.retailer.phrase);
          return { key: k(), kind: "payment", status: "pending", retailerId: pr.retailerId, retailerAsk: pr.ask, retailerPhrase: c.retailer.phrase, amount: c.amount, mode: c.mode, allocation: c.allocation === "oldest", inferred: c.retailerInferred };
        }
        case "dues": {
          const r = c.retailer?.retailerId ? st.retailers.find((x) => x.id === c.retailer!.retailerId)! : null;
          return { key: k(), kind: "answer", icon: "book", title: r ? (lang === "hi" ? r.nameHi : r.name) : t("totalDues"), text: duesReply(r, ctx, lang), speech: duesReply(r, ctx, sl), href: "/dues" };
        }
        case "stock": {
          const p = c.productId ? st.products.find((x) => x.id === c.productId)! : null;
          const lv = stockLevels(st.products, st.orders, st.stockMoves);
          return { key: k(), kind: "answer", icon: "box", title: p ? (lang === "hi" ? p.nameHi : p.name) : t("lowStock"), text: stockReply(p, st.products, lang, lv), speech: stockReply(p, st.products, sl, lv), href: "/stock" };
        }
        case "visit":
          return { key: k(), kind: "visit", status: "pending", retailerId: c.retailer.retailerId, retailerPhrase: c.retailer.phrase, outcome: c.outcome, followUpDays: c.followUpDays, note: c.note };
        case "delivery":
          return { key: k(), kind: "delivery", status: "pending", retailerId: c.retailer.retailerId, retailerPhrase: c.retailer.phrase, orderId: pendingOrderFor(c.retailer.retailerId), cash: c.cash, mode: c.mode, failed: c.failed };
        case "briefing": {
          const b = briefing(st);
          return { key: k(), kind: "answer", icon: "bulb", title: t("briefing"), text: lang === "hi" ? b.hi : b.en, speech: b[sl], href: "/" };
        }
        default:
          return { key: k(), kind: "answer", icon: "x", title: t("didntGet"), text: `“${c.text}”`, speech: sl === "hi" ? "समझ नहीं आया, फिर से बोलिए।" : "Sorry, I didn't get that. Please say it again.", confused: true };
      }
    });
  }, [lang, t, sl]);

  const readback = useCallback((ds: Draft[]) => {
    const st = useStore.getState();
    const pm = Object.fromEntries(st.products.map((p) => [p.id, p]));
    const rm = Object.fromEntries(st.retailers.map((r) => [r.id, r]));
    const parts: string[] = [];
    for (const d of ds) {
      if (d.kind === "answer") parts.push(d.speech ?? d.text);
      if (d.kind === "insight") parts.push(d.answer.say[sl]);
      if (d.kind === "suggest") parts.push(sl === "hi" ? "ये मुझे समझ नहीं आया। आप ये पूछ सकते हैं।" : "I couldn't answer that. Here's what you can ask.");
      if (d.kind === "order" && d.status === "pending") {
        if (!d.retailerId && !d.items.length && !d.retailerPhrase) {
          parts.push(sl === "hi" ? "नया बिल। किस दुकान का बिल बनाऊँ?" : "New bill. Which shop is it for?");
        } else if (!d.retailerId) {
          const opts = (d.retailerAsk ?? []).slice(0, 3).map((id) => (sl === "hi" ? rm[id]?.nameHi : rm[id]?.name)).filter(Boolean);
          parts.push(opts.length ? `${sl === "hi" ? "कौनसी दुकान" : "Which shop"} — ${opts.join(sl === "hi" ? " या " : " or ")}?` : sl === "hi" ? "कौनसी दुकान?" : "Which shop?");
        }
        if (d.terms === "credit") parts.push(sl === "hi" ? "उधार खाते में।" : "On credit.");
        if (d.terms === "cash") parts.push(sl === "hi" ? "नकद सौदा, पेमेंट अभी जमा होगा।" : "Cash sale, payment recorded now.");
        if (d.urgent) parts.push(sl === "hi" ? "जल्दी डिलीवरी।" : "Urgent delivery.");
        const ok = d.items.filter((i) => i.productId).map((i) => ({ productId: i.productId!, qty: i.qty, price: i.price ?? pm[i.productId!].price, gst: pm[i.productId!].gst, p: pm[i.productId!] }));
        if (ok.length) parts.push(orderReadback(d.retailerId ? rm[d.retailerId] : undefined, ok, sl));
        if (d.retailerId && !d.items.length) {
          const r = rm[d.retailerId];
          parts.push(sl === "hi" ? `${r?.nameHi} का बिल बनाना है। किस माल का बिल बनाऊँ?` : `Bill for ${r?.name}. Which items should I add?`);
        }
        for (const i of d.items.filter((x) => !x.productId)) {
          const opts = (i.ask ?? []).slice(0, 3).map((id) => (sl === "hi" ? pm[id]?.nameHi : pm[id]?.name)).filter(Boolean);
          parts.push(opts.length ? `“${i.phrase}” — ${opts.join(sl === "hi" ? " या " : " or ")}?` : `${sl === "hi" ? "कौनसा सामान?" : "Which product?"} “${i.phrase}”`);
        }
        if (d.excluded.length) parts.push(sl === "hi" ? `${d.excluded.map((x) => (x.productId ? pm[x.productId]?.nameHi : x.phrase)).join(", ")} नहीं भेजेंगे।` : `Not sending ${d.excluded.map((x) => (x.productId ? pm[x.productId]?.name : x.phrase)).join(", ")}.`);
      }
      if (d.kind === "payment" && d.status === "pending" && d.amount) {
        const st = useStore.getState();
        const after = d.retailerId ? retailerLedger(d.retailerId, st.orders, st.payments, st.openings).balance - d.amount : undefined;
        parts.push(paymentReadback(d.retailerId ? rm[d.retailerId] : undefined, d.amount, d.mode, sl, after));
      }
      if (d.kind === "visit" && d.status === "pending") {
        const r = d.retailerId ? rm[d.retailerId] : undefined;
        parts.push(sl === "hi" ? `${r?.nameHi ?? "दुकान"} की विज़िट: ${outcomeLabel(d.outcome, "hi")}।` : `Visit to ${r?.name ?? "shop"}: ${outcomeLabel(d.outcome, "en")}.`);
      }
      if (d.kind === "delivery" && d.status === "pending") {
        const r = d.retailerId ? rm[d.retailerId] : undefined;
        parts.push(sl === "hi"
          ? `${r?.nameHi ?? "दुकान"} की डिलीवरी ${d.failed ? "नहीं हुई" : "हो गई"}${d.cash ? `, ${d.cash} रुपये मिले` : ""}।`
          : `${r?.name ?? "Shop"} delivery ${d.failed ? "failed" : "done"}${d.cash ? `, collected ${inr(d.cash)}` : ""}.`);
      }
    }
    // a bill with a shop but no items is waiting for the items, not for a yes
    const waitingItems = ds.some((d) => d.kind === "order" && d.status === "pending" && !d.items.length && !d.repeatOf);
    const needsConfirm = ds.some((d) => "status" in d && d.status === "pending") && !waitingItems;
    if (needsConfirm && sl === "hi") parts.push("पक्का करूँ?");
    if (needsConfirm && sl === "en") parts.push("Shall I confirm?");
    return { speech: parts.join(" "), needsConfirm };
  }, [sl]);

  const listenForConfirm = useCallback(() => {
    if (!sr.supported) return;
    setPhase("confirm");
    sr.start({ lang: useStore.getState().voiceLang, timeoutMs: 7000, onFinal: (txt) => handleRef.current(txt) });
  }, [sr]);

  const speakAndMaybeConfirm = useCallback(async (ds: Draft[]) => {
    const { speech, needsConfirm } = readback(ds);
    if (!useStore.getState().autoSpeak) { setPhase("idle"); return; }
    setPhase("speaking");
    await speak(speech, sl);
    const waitingItems = ds.some((d) => d.kind === "order" && d.status === "pending" && !d.items.length && !d.repeatOf);
    if (needsConfirm || waitingItems) listenForConfirm(); else setPhase("idle");
  }, [readback, sl, listenForConfirm]);

  // ---------- confirm / cancel ----------
  const pendingCount = drafts.filter((d) => "status" in d && d.status === "pending").length;
  // phones: once Khatu has answered, shrink the mic hero and slide the answer into view
  const compact = drafts.length > 0;
  const resultsRef = useRef<HTMLDivElement>(null);
  const firstKey = drafts[0]?.key;
  useEffect(() => {
    if (!firstKey || window.matchMedia("(min-width: 1024px)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [firstKey]);
  // running total of every pending bill, shown beside Confirm so it never scrolls out of view
  const pendingTotal = drafts.reduce((sum, d) => {
    if (d.kind !== "order" || d.status !== "pending") return sum;
    const items = d.items.flatMap((i) => {
      const p = i.productId ? productById[i.productId] : undefined;
      return p ? [{ productId: p.id, qty: i.qty, price: i.price ?? p.price, gst: p.gst }] : [];
    });
    return sum + orderTotals({ items }).total;
  }, 0);

  const confirmAll = useCallback(() => {
    const st = useStore.getState();
    const pm = Object.fromEntries(st.products.map((p) => [p.id, p]));
    let blocked = false;
    const next = drafts.map((d): Draft => {
      if (d.kind === "order" && d.status === "pending") {
        if (!d.retailerId || !d.items.length || d.items.some((i) => !i.productId)) { blocked = true; return d; }
        const items = d.items.map((i) => ({ productId: i.productId!, qty: i.qty, price: i.price ?? pm[i.productId!].price, gst: pm[i.productId!].gst }));
        if (!can(st.users.find((u) => u.id === st.currentUserId)?.role, "order")) { blocked = true; return d; }
        const o = st.createOrder(d.retailerId, items, "voice", transcript, startedAt.current ? Date.now() - startedAt.current : undefined, { terms: d.terms, urgent: d.urgent });
        return { ...d, status: "saved", orderId: o.id };
      }
      if (d.kind === "visit" && d.status === "pending") {
        if (!d.retailerId) { blocked = true; return d; }
        st.addVisit({ retailerId: d.retailerId, outcome: d.outcome, note: d.note, followUpAt: d.followUpDays ? new Date().setHours(0, 0, 0, 0) + d.followUpDays * 86_400_000 : undefined });
        return { ...d, status: "saved" };
      }
      if (d.kind === "delivery" && d.status === "pending") {
        if (!d.retailerId) { blocked = true; return d; }
        if (d.orderId) st.setDelivery(d.orderId, { status: d.failed ? "failed" : "delivered", cashCollected: d.cash ?? undefined });
        if (d.cash && !d.failed) st.addPayment(d.retailerId, d.cash, d.mode, "delivery", d.orderId ? st.orders.find((o) => o.id === d.orderId)?.invoiceNo : undefined, d.orderId ?? undefined);
        return { ...d, status: "saved" };
      }
      if (d.kind === "payment" && d.status === "pending") {
        if (!d.retailerId || !d.amount) { blocked = true; return d; }
        st.addPayment(d.retailerId, d.amount, d.mode, "voice", d.billId ? st.orders.find((o) => o.id === d.billId)?.invoiceNo : undefined, d.billId);
        return { ...d, status: "saved" };
      }
      return d;
    });
    setDrafts(next);
    if (blocked) {
      toast(lang === "hi" ? "कुछ चीज़ें अधूरी हैं — लाल वाली ठीक कीजिए" : "Some details are missing — fix the red ones", "warn");
      speak(sl === "hi" ? "कुछ चीज़ें अधूरी हैं।" : "Some details are missing.", sl);
      return;
    }
    const saved = next.filter((d) => "status" in d && d.status === "saved").length;
    if (saved) {
      toast(`✓ ${t("allDone")}`);
      startedAt.current = null;
      setCelebrate(true);
      setTimeout(() => setCelebrate(false), 2600);
      const st2 = useStore.getState();
      const pay = next.find((d): d is DPayment => d.kind === "payment" && d.status === "saved");
      const madeBill = next.some((d) => d.kind === "order" && d.status === "saved");
      let msg = madeBill ? (sl === "hi" ? "हो गया। बिल बन गया।" : "Done. Invoice created.") : sl === "hi" ? "हो गया।" : "Done.";
      if (pay?.retailerId) {
        const bal = retailerLedger(pay.retailerId, st2.orders, st2.payments, st2.openings).balance;
        msg += sl === "hi" ? ` अब ${st2.retailers.find((r) => r.id === pay.retailerId)?.nameHi} का ${Math.round(bal)} रुपये बाकी है।` : ` Balance now ${inr(bal)}.`;
      }
      if (st2.autoSpeak) speak(msg, sl);
    }
  }, [drafts, lang, t, transcript, sl]);

  const cancelAll = useCallback(() => {
    setDrafts((ds) => ds.map((d) => ("status" in d && d.status === "pending" ? { ...d, status: "cancelled" } : d)));
    speak(sl === "hi" ? "ठीक है, रद्द कर दिया।" : "Okay, cancelled.", sl);
  }, [sl]);

  // ---------- main entry: any text from mic, chips or keyboard ----------
  /** "Lifebuoy" / "doosra" / "Gupta Kirana" in reply to Khatu's question */
  const answerQuestion = useCallback((txt: string): boolean => {
    const roman = romanize(txt);
    const words = roman.split(" ");
    const ord = words.map((w) => ORDINALS[w]).find((n) => n !== undefined);
    for (const d of drafts) {
      if (d.kind === "order" && d.status === "pending") {
        const it = d.items.find((i) => !i.productId && i.ask?.length);
        if (it) {
          const m = matcher.matchProduct(txt);
          const pick = ord !== undefined && words.length <= 3 ? it.ask![ord] : [m.id, ...m.alternatives].find((id) => id && it.ask!.includes(id) && (id === m.id ? m.confidence >= 0.5 : false));
          if (pick) { chooseProductRef.current(d.key, it.key, pick); return true; }
        }
      }
      if ((d.kind === "order" || d.kind === "payment") && d.status === "pending" && !d.retailerId && d.retailerAsk?.length) {
        const m = matcher.matchRetailer(txt);
        const pick = ord !== undefined && words.length <= 3 ? d.retailerAsk[ord] : m.id && d.retailerAsk.includes(m.id) && m.confidence >= 0.5 ? m.id : null;
        if (pick) { chooseRetailerRef.current(d.key, pick); return true; }
      }
    }
    return false;
  }, [drafts, matcher]);

  const handleText = useCallback((raw: string) => {
    const txt = raw.trim();
    if (!txt) return;
    const openQuestion = drafts.some((d) => (d.kind === "order" && d.status === "pending" && (d.items.some((i) => !i.productId && i.ask?.length) || (!d.retailerId && d.retailerAsk?.length))) || (d.kind === "payment" && d.status === "pending" && !d.retailerId && d.retailerAsk?.length));
    if (openQuestion && txt.split(" ").length <= 4 && answerQuestion(txt)) {
      setPhase("idle");
      const sl2 = useStore.getState().replyLang;
      if (useStore.getState().autoSpeak) speak(sl2 === "hi" ? "ठीक है। पक्का करूँ?" : "Got it. Shall I confirm?", sl2).then(() => listenForConfirm());
      return;
    }
    if (phase === "confirm" || (pendingCount > 0 && yesNo(txt) && txt.split(" ").length <= 4)) {
      const yn = yesNo(txt);
      if (yn === "yes") { setPhase("idle"); confirmAll(); return; }
      if (yn === "no") { setPhase("idle"); cancelAll(); return; }
    }
    setTranscript(txt);
    startedAt.current ??= Date.now();
    const { commands } = parse(txt, matcher);
    // "Agrawal ka bill banao" … "3 carton Vim bar": the items go on the bill that is waiting for them
    // "Bill banana" … "Gupta ji" … "ek Vim bar, do Colgate": each answer fills the bill that is waiting
    const waiting = drafts.find((d): d is DOrder => d.kind === "order" && d.status === "pending" && !d.items.length && !d.repeatOf);
    const fits = (c: Command) => c.kind === "order" && (c.items.length > 0 || !!c.repeat || (!waiting?.retailerId && !!c.retailer.retailerId))
      && (!c.retailer.retailerId || !waiting?.retailerId || c.retailer.retailerId === waiting.retailerId);
    if (waiting && commands.length && commands.every(fits)) {
      const said = commands.find((c): c is Extract<Command, { kind: "order" }> => c.kind === "order" && !!c.retailer.retailerId)?.retailer;
      const shop = waiting.retailerId
        ? { phrase: waiting.retailerPhrase, retailerId: waiting.retailerId, match: { id: waiting.retailerId, confidence: 1, source: "exact" as const, alternatives: [] } }
        : said!;
      // Answering "which shop?" names the shop only: nothing goes on the bill until an item is said with its quantity
      const shopAnswer = !waiting.retailerId;
      const keep = (c: Command) => (c.kind === "order" && shopAnswer ? { ...c, items: c.items.filter((i) => !i.qtyGuessed || !!i.unitWord) } : c);
      const filled = toDrafts(commands.map((c) => ({ ...keep(c), retailer: shop, retailerInferred: !!waiting.retailerId })) as Command[]).filter((d): d is DOrder => d.kind === "order");
      const first = filled[0];
      const merged: DOrder = {
        ...waiting,
        ...(waiting.retailerId ? {} : { retailerId: first.retailerId, retailerAsk: first.retailerAsk, retailerPhrase: first.retailerPhrase, retailerSource: first.retailerSource, retailerAlts: first.retailerAlts }),
        items: filled.flatMap((f) => f.items), repeatOf: filled.find((f) => f.repeatOf)?.repeatOf, excluded: filled.flatMap((f) => f.excluded),
      };
      const ds = drafts.map((d) => (d.key === waiting.key ? merged : d));
      setDrafts(ds);
      speakAndMaybeConfirm(ds);
      return;
    }
    // Questions go to the on-device question engine; transactions stay with the parser.
    const st0 = useStore.getState();
    const q = ask(txt, { ...st0, now: Date.now() }, matcher, lang, lastAsk.current);
    // something to *record* needs a shop or an amount; "kaunsi delivery baaki hai?" is a question
    const transactional = commands.some((c) =>
      (c.kind === "payment" && (c.amount || c.retailer.retailerId)) ||
      ((c.kind === "visit" || c.kind === "delivery") && c.retailer.retailerId) ||
      (c.kind === "order" && (c.repeat || c.newBill || c.items.some((i) => !i.qtyGuessed))));
    const onlyUnknown = commands.every((c) => c.kind === "unknown");
    // "aaj ka hisaab" stays the briefing; "kal ka business kaisa raha" is a sales question
    const isBriefing = commands.some((c) => c.kind === "briefing") && !(q.kind === "answer" && ["sales", "collections", "topSelling", "team", "reorder", "alerts", "deliveries"].includes(q.answer.tool));
    let ds: Draft[];
    if (q.kind === "answer" && !transactional && !isBriefing && (q.question || q.score >= 3 || onlyUnknown || commands.every((c) => c.kind === "dues" || c.kind === "stock"))) {
      lastAsk.current = { tool: q.answer.tool, slots: q.answer.slots };
      ds = [{ key: k(), kind: "insight", answer: q.answer }];
    } else if (onlyUnknown) {
      ds = [{ key: k(), kind: "suggest", text: txt, suggestions: q.kind === "none" ? q.suggestions : SAMPLE_QUESTIONS.slice(0, 4) }];
    } else {
      lastAsk.current = null;
      ds = toDrafts(commands);
    }
    setDrafts(ds);
    logId.current = useStore.getState().logVoice(txt, ds.map((d) => (d.kind === "insight" ? `ask:${d.answer.tool}` : d.kind)), engineRef.current);
    engineRef.current = "typed";
    speakAndMaybeConfirm(ds);
  }, [phase, pendingCount, matcher, toDrafts, speakAndMaybeConfirm, confirmAll, cancelAll, drafts, answerQuestion, listenForConfirm, lang]);

  useEffect(() => { handleRef.current = handleText; }, [handleText]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leave confirm mode when the mic stops
    if (!sr.listening && phase === "confirm") setPhase("idle");
  }, [sr.listening, phase]);
  useEffect(() => () => stopSpeaking(), []);


  const integ = useIntegrations();
  const engine = s.sttAuto && integ.stt && !cloudDown ? "cloud" : s.sttEngine;
  const useCloud = engine !== "browser";
  const listening = sr.listening || cloud.recording;
  const micAvailable = useCloud || sr.supported;
  const startClip = (eng: "cloud" | "local") => {
    cloud.start(eng, useStore.getState().voiceLang, (txt) => { engineRef.current = eng; handleRef.current(txt); }, eng === "cloud" ? speechHints() : undefined);
  };

  // Brave (and some Chromium builds) expose the Web Speech API but block Google's
  // servers, so it fails instantly with "network". Use on-device speech instead.
  useEffect(() => {
    let alive = true;
    browserSpeechBlocked().then((blocked) => {
      if (alive && blocked && useStore.getState().sttEngine === "browser") useStore.getState().setSttEngine("local");
    });
    return () => { alive = false; };
  }, []);
  const startClipRef = useRef<(e: "cloud" | "local") => void>(() => {});
  useEffect(() => { startClipRef.current = startClip; });
  useEffect(() => {
    if (sr.error !== "network") return;
    useStore.getState().setSttEngine("local");
    toast(lang === "hi" ? "यह ब्राउज़र Google आवाज़ ब्लॉक करता है — अब फ़ोन/PC पर ही पहचानेंगे। बोलिए…" : "This browser blocks Google speech — switching to on-device speech. Speak now…", "learn");
    startClipRef.current("local");
  }, [sr.error, lang]);
  const mascot: KhatuState = celebrate ? "happy"
    : listening ? "listening"
      : cloud.busy ? "thinking"
        : phase === "speaking" ? "speaking"
          : drafts.some((d) => d.kind === "answer" && d.confused) ? "confused"
            : "idle";
  const micTap = () => {
    if (sr.listening) { sr.stop(); return; }
    if (cloud.recording) { cloud.stop(); return; }
    stopSpeaking();
    setPhase("idle");
    startedAt.current = Date.now();
    if (useCloud) { startClip(engine as "cloud" | "local"); return; }
    sr.start({ lang: s.voiceLang, onFinal: (txt) => { engineRef.current = "browser"; handleRef.current(txt); } });
  };

  // ---------- corrections → learning (side effects stay outside state updaters) ----------
  const pickProduct = (id: string) => {
    if (!picker || picker.type !== "product") return;
    chooseProduct(picker.dkey, picker.ikey, id);
  };
  const chooseProduct = (dkey: string, ikey: string | undefined, id: string) => {
    const d = drafts.find((x) => x.key === dkey);
    if (!d || d.kind !== "order") return;
    if (!ikey) {
      update(dkey, (x) => x.kind === "order" ? { ...x, items: [...x.items, { key: k(), phrase: "", productId: id, qty: 1, source: "manual", confidence: 1, alternatives: [] }] } : x);
      return;
    }
    const item = d.items.find((i) => i.key === ikey);
    if (!item) return;
    const learnIt = !!item.phrase && item.productId !== id;
    if (learnIt) {
      s.learn("product", item.phrase, id, transcript);
      const p = productById[id];
      const pending = useStore.getState().users.find((u) => u.id === useStore.getState().currentUserId)?.role !== "owner";
      toast(<span>🧠 {lang === "hi" ? "सीख लिया" : "Learned"}: “{item.phrase}” → {lang === "hi" ? p.nameHi : p.name}{pending ? (lang === "hi" ? " · मालिक की मंज़ूरी के बाद पूरी टीम को मिलेगा" : " · shared with the team once the owner approves") : (lang === "hi" ? " · पूरी टीम के लिए" : " · for the whole team")}</span>, "learn");
      if (logId.current) s.markCorrected(logId.current);
    }
    update(dkey, (x) => x.kind === "order" ? {
      ...x,
      items: x.items.map((i): DItem => (i.key !== ikey ? i : learnIt
        ? { ...i, productId: id, source: "learned", confidence: 1, justLearned: true, ask: undefined, reasons: [{ tone: "ok", text: { hi: `आपने सिखाया: “${i.phrase}” = ${productById[id]?.nameHi}`, en: `You taught: “${i.phrase}” = ${productById[id]?.name}` } }] }
        : { ...i, productId: id, ask: undefined })).map((i): DItem => {
        if (i.key !== ikey || !x.retailerId) return i;
        const rate = useStore.getState().rates.find((rr) => rr.retailerId === x.retailerId && rr.productId === id && rr.status === "approved");
        return { ...i, price: rate?.price };
      }),
    } : x);
  };
  const pickRetailer = (id: string) => { if (picker) chooseRetailer(picker.dkey, id); };
  const chooseRetailer = (dkey: string, id: string) => {
    const d = drafts.find((x) => x.key === dkey);
    if (!d || !("retailerPhrase" in d)) return;
    const learnIt = !!d.retailerPhrase && d.retailerId !== id;
    if (learnIt) {
      s.learn("retailer", d.retailerPhrase, id, transcript);
      if (logId.current) s.markCorrected(logId.current);
      toast(<span>🧠 {lang === "hi" ? "सीख लिया" : "Learned"}: “{d.retailerPhrase}” → {retailerById[id].name}</span>, "learn");
    }
    update(dkey, (x) => {
      if (!("retailerPhrase" in x)) return x;
      if (x.kind === "order") {
        // re-plan items against this shop (rates, habits) now that we know who it is
        const st = useStore.getState();
        const items = x.items.map((i) => {
          const rate = i.productId ? st.rates.find((rr) => rr.retailerId === id && rr.productId === i.productId && rr.status === "approved") : undefined;
          return rate ? { ...i, price: rate.price } : { ...i, price: undefined };
        });
        return { ...x, retailerId: id, retailerAsk: undefined, items, retailerSource: learnIt ? "learned" : x.retailerSource };
      }
      if (x.kind === "delivery") return { ...x, retailerId: id, orderId: pendingOrderFor(id) };
      if (x.kind === "payment") return { ...x, retailerId: id, retailerAsk: undefined, billId: undefined };
      return { ...x, retailerId: id };
    });
  };
  useEffect(() => { chooseProductRef.current = chooseProduct; chooseRetailerRef.current = chooseRetailer; });

  const pickerDraft = picker ? drafts.find((d) => d.key === picker.dkey) : undefined;
  const pickerItem = picker?.type === "product" && picker.ikey && pickerDraft?.kind === "order" ? pickerDraft.items.find((i) => i.key === picker.ikey) : undefined;

  return (
    <div className="relative isolate pt-2 lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(300px,350px)_1fr] lg:gap-7 lg:pt-0">
      <div aria-hidden className="voice-aura pointer-events-none absolute -inset-x-4 -top-4 bottom-0 -z-10 lg:-inset-x-10 lg:-top-6 lg:-bottom-10" />
      <div className="space-y-5 lg:min-h-0 lg:overflow-y-auto soft-scroll">
      {/* ---------- mic hero ---------- */}
      <div className={`glass ruled relative overflow-hidden rounded-3xl p-5 text-center ${compact ? "max-lg:px-4 max-lg:py-3.5" : ""}`}>
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-ink-3">{t("voiceLang")}</span>
          <div className="flex rounded-full border border-line bg-paper p-0.5 font-bold">
            {(["hi-IN", "en-IN"] as const).map((v) => (
              <button key={v} onClick={() => s.setVoiceLang(v)} aria-pressed={s.voiceLang === v} className={`rounded-full px-2.5 py-0.5 ${s.voiceLang === v ? "bg-ink text-white" : "text-ink-2"}`}>
                {v === "hi-IN" ? "हिंदी / Hinglish" : "English"}
              </button>
            ))}
          </div>
        </div>
        <div className={`my-4 flex items-center justify-center gap-5 ${compact ? "max-lg:my-2" : ""}`}>
          <span className={compact ? "max-lg:[&_svg]:h-16 max-lg:[&_svg]:w-16" : ""}><Khatu state={mascot} size={104} /></span>
          <div className={`relative grid h-28 w-28 place-items-center ${compact ? "max-lg:h-20 max-lg:w-20" : ""}`}>
            {listening && <><span className="mic-ring absolute inset-0 rounded-full bg-marigold/40" /><span className="mic-ring absolute inset-0 rounded-full bg-marigold/30 [animation-delay:0.5s]" /></>}
            <button
              onClick={micTap}
              disabled={!micAvailable || cloud.busy}
              aria-label={listening ? "Stop listening" : t("tapToSpeak")}
              className={`relative grid h-24 w-24 place-items-center rounded-full text-white shadow-xl transition active:scale-95 disabled:opacity-40 ${compact ? "max-lg:h-16 max-lg:w-16" : ""} ${listening ? "bg-khata" : "bg-marigold hover:bg-saffron"}`}
            >
              <Icon name={listening ? "stop" : "mic"} className={`h-11 w-11 ${compact ? "max-lg:h-8 max-lg:w-8" : ""}`} />
            </button>
          </div>
        </div>
        <p className={`min-h-7 text-lg font-semibold ${compact ? "max-lg:min-h-6 max-lg:text-base" : ""}`}>
          {listening ? (
            <span className="inline-flex items-center gap-2">
              <span className="wave inline-flex h-5 items-center gap-0.5">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-5 w-1 rounded bg-marigold" />)}</span>
              {phase === "confirm" ? t("sayHaan") : t("listening")}
            </span>
          ) : cloud.busy ? (
            <span className="text-indigo">
              {cloud.progress != null
                ? (lang === "hi" ? `आवाज़ मॉडल डाउनलोड… ${Math.round(cloud.progress)}%` : `Downloading speech model… ${Math.round(cloud.progress)}%`)
                : t("understanding")}
            </span>
          ) : celebrate ? (
            <span className="text-leaf">{t("recorded")}</span>
          ) : phase === "speaking" ? (
            <span className="text-indigo">🔊 …</span>
          ) : micAvailable ? t("tapToSpeak") : <span className="text-sm text-khata">{t("noMic")}</span>}
        </p>
        <p className="mx-auto mt-2 min-h-6 max-w-xs text-sm leading-relaxed text-ink-2 line-clamp-3">{sr.listening ? sr.interim : transcript && <>“{transcript}”</>}</p>
        {engine === "cloud" && <p className="text-[11px] font-semibold text-indigo">{integ.sttProvider === "gemini" ? "Gemini AI" : "Sarvam AI"} · cloud speech</p>}
        {engine === "local" && <p className="text-[11px] font-semibold text-indigo">{lang === "hi" ? "फ़ोन/PC पर ही आवाज़ पहचान (मुफ़्त)" : "On-device speech (free, private)"}</p>}
        {(cloud.error || (sr.error && !["unsupported", "network"].includes(sr.error))) && (
          <p className="mt-1 text-xs text-khata">
            {cloud.error === "mic-denied" || sr.error === "not-allowed"
              ? (lang === "hi" ? "माइक की इजाज़त नहीं मिली — ब्राउज़र के एड्रेस बार में 🎤 पर क्लिक करके Allow कीजिए" : "Microphone blocked — allow it from the 🎤 icon in the address bar")
              : cloud.error === "no-speech" ? (lang === "hi" ? "कुछ सुनाई नहीं दिया, फिर से बोलिए" : "Didn't hear anything — try again")
                : `Mic: ${cloud.error ?? sr.error}`}
          </p>
        )}
        {user && !can(user.role, "order") && <p className="mt-2 rounded-lg bg-marigold-2 px-2 py-1 text-xs text-saffron">{lang === "hi" ? "डिलीवरी मोड: डिलीवरी, पेमेंट और उधार बोल सकते हैं" : "Delivery mode: speak deliveries, payments and dues"}</p>}
      </div>

      {/* ---------- typed fallback ---------- */}
      <form onSubmit={(e) => { e.preventDefault(); handleText(text); setText(""); }} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("orType")} className="min-w-0 flex-1 rounded-2xl border border-line bg-card/80 px-4 py-3 outline-none transition focus:border-marigold focus:bg-card" aria-label={t("orType")} />
        <button className="grid w-12 place-items-center rounded-2xl bg-ink text-white transition hover:bg-ink/90" aria-label="Send"><Icon name="send" /></button>
      </form>

      {/* ---------- ask anything ---------- */}
      <div className={drafts.length ? "hidden lg:block" : ""}>
        <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-3">{lang === "hi" ? "कुछ भी पूछिए" : "Ask anything"}</p>
        <div className="flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS.map((e) => (
            <button key={e} onClick={() => handleText(e)} className="min-h-9 rounded-full bg-card/70 px-3.5 py-1.5 text-left text-[13px] leading-snug text-indigo ring-1 ring-indigo/15 transition hover:bg-card hover:ring-indigo/40">
              {e}
            </button>
          ))}
        </div>
      </div>
      </div>

      <div ref={resultsRef} className="mt-5 flex scroll-mt-20 flex-col gap-4 lg:mt-0 lg:min-h-0">
      {!drafts.length && (
        <div className="hidden flex-1 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-line/80 text-center text-ink-3 lg:flex">
          <Icon name="mic" className="h-10 w-10" />
          <p className="mt-3 text-lg font-semibold text-ink-2">{lang === "hi" ? "बोलिए या लिखिए — कार्ड यहाँ दिखेंगे" : "Speak or type — cards appear here"}</p>
          <p className="mt-1 text-sm">{lang === "hi" ? "ऑर्डर, पेमेंट, डिलीवरी, विज़िट या सवाल" : "Orders, payments, deliveries, visits or questions"}</p>
        </div>
      )}
      {/* ---------- what Khatu understood ---------- */}
      {drafts.some((d) => "status" in d) && <Understood drafts={drafts} />}
      {/* ---------- results ---------- */}
      <div className={`soft-scroll flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 ${drafts.length ? "" : "hidden"}`}>
      {drafts.map((d) => {
        if (d.kind === "answer")
          return (
            <Card key={d.key} className="rise">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo/10 text-indigo"><Icon name={d.icon} /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{d.title}</p>
                  <p className="text-ink-2">{d.text}</p>
                  <div className="mt-2 flex gap-3 text-sm font-semibold">
                    <button onClick={() => speak(d.speech ?? d.text, s.replyLang)} className="inline-flex items-center gap-1 text-indigo"><Icon name="speaker" className="h-4 w-4" />{t("readAloud")}</button>
                    {d.href && <Link href={d.href} className="inline-flex items-center gap-1 text-ink-2">{lang === "hi" ? "खोलिए" : "Open"}<Icon name="arrow" className="h-4 w-4" /></Link>}
                  </div>
                </div>
              </div>
            </Card>
          );
        if (d.kind === "insight") return <InsightCard key={d.key} a={d.answer} onAsk={handleText} />;
        if (d.kind === "suggest") return (
          <Card key={d.key} className="rise">
            <div className="flex items-start gap-3">
              <Khatu state="confused" size={56} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{lang === "hi" ? "ये मैं नहीं बता पाया" : "I couldn't answer that"}</p>
                <p className="text-sm text-ink-3">“{d.text}”</p>
                <p className="mt-2 text-sm text-ink-2">{lang === "hi" ? "आप ये पूछ सकते हैं:" : "You can ask:"}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {d.suggestions.map((x) => <button key={x} onClick={() => handleText(x)} className="min-h-10 rounded-full bg-paper px-3 text-left text-sm ring-1 ring-line hover:ring-marigold">{x}</button>)}
                </div>
              </div>
            </div>
          </Card>
        );
        if (d.kind === "payment") return <PaymentCard key={d.key} d={d} update={update} onPickRetailer={() => setPicker({ type: "retailer", dkey: d.key })} onChooseRetailer={(id) => chooseRetailer(d.key, id)} />;
        if (d.kind === "visit" || d.kind === "delivery") return <FieldCard key={d.key} d={d} update={update} onPickRetailer={() => setPicker({ type: "retailer", dkey: d.key })} />;
        return (
          <OrderCard
            key={d.key}
            d={d}
            update={update}
            onPickRetailer={() => setPicker({ type: "retailer", dkey: d.key })}
            onPickProduct={(ikey) => setPicker({ type: "product", dkey: d.key, ikey })}
            onChoose={(ikey, id) => chooseProduct(d.key, ikey, id)}
            onChooseRetailer={(id) => chooseRetailer(d.key, id)}
          />
        );
      })}
      </div>

      {pendingCount > 0 && (
        <div className="glass rise sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 flex shrink-0 items-center gap-2 rounded-2xl p-2 max-lg:bg-white/85 max-lg:shadow-[0_12px_40px_-12px_rgb(29_38_59/0.35)] lg:static">
          {pendingTotal > 0 && (
            <span className="hidden shrink-0 px-3 lg:block">
              <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-3">{t("total")} ({t("inclGst")})</span>
              <span className="text-xl font-extrabold leading-tight num">{inr(pendingTotal)}</span>
            </span>
          )}
          <button onClick={cancelAll} className="flex-1 rounded-xl bg-card py-3 font-bold text-ink-2 ring-1 ring-line transition hover:bg-paper">{t("cancel")}</button>
          <button onClick={confirmAll} className="flex-[2] rounded-xl bg-leaf py-3 text-base font-bold text-white shadow-md transition hover:bg-leaf/90">
            <span className="inline-flex items-center gap-2"><Icon name="check" />{t("confirm")}{pendingCount > 1 ? ` (${pendingCount})` : ""}</span>
          </button>
        </div>
      )}

      {drafts.length > 0 && pendingCount === 0 && (
        <button onClick={() => { setDrafts([]); setTranscript(""); }} className={`w-full shrink-0 rounded-2xl border border-dashed border-line bg-card/40 py-3 font-semibold text-ink-2 transition hover:bg-card/70 lg:py-2 lg:text-sm ${drafts.some((d) => "status" in d) ? "" : "lg:hidden"}`}>
          + {t("newOrder")}
        </button>
      )}
      </div>

      <ProductPicker
        open={picker?.type === "product"}
        onClose={() => setPicker(null)}
        onPick={pickProduct}
        heard={pickerItem?.phrase}
        suggestions={pickerItem?.alternatives ?? []}
      />
      <RetailerPicker
        open={picker?.type === "retailer"}
        onClose={() => setPicker(null)}
        onPick={pickRetailer}
        heard={pickerDraft && "retailerPhrase" in pickerDraft ? pickerDraft.retailerPhrase : undefined}
      />
    </div>
  );
}

function SourceBadge({ source, confidence, justLearned }: { source: Src; confidence: number; justLearned?: boolean }) {
  const { t } = useT();
  if (source === "learned") return <span className={justLearned ? "pop" : ""}><Badge tone="learn">🧠 {t("learned")}</Badge></span>;
  if (source === "none") return <Badge tone="bad">? {t("notSure")}</Badge>;
  if (source === "fuzzy" && confidence < 0.7) return <Badge tone="warn">{Math.round(confidence * 100)}%</Badge>;
  return null;
}

function ReasonLine({ r }: { r: Reason }) {
  const { lang } = useT();
  const icon = { ok: "✓", warn: "!", bad: "✕", info: "i" }[r.tone];
  const cls = { ok: "text-leaf", warn: "text-saffron", bad: "text-khata", info: "text-indigo" }[r.tone];
  return (
    <span className="flex items-start gap-2 text-xs leading-relaxed text-ink-2">
      <span className={`mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full text-[9px] font-black ${cls} ring-1 ring-current`}>{icon}</span>
      <span>{r.text[lang]}</span>
    </span>
  );
}

/** Header that tells the user, in one line, everything Khatu is about to do. */
function Understood({ drafts }: { drafts: Draft[] }) {
  const { lang } = useT();
  const orders = drafts.filter((d): d is DOrder => d.kind === "order");
  const pays = drafts.filter((d) => d.kind === "payment").length;
  const excl = orders.reduce((n, o) => n + o.excluded.length, 0);
  const asks = orders.reduce((n, o) => n + o.items.filter((i) => !i.productId).length + (o.retailerId ? 0 : 1), 0)
    + drafts.filter((d) => d.kind === "payment" && d.status === "pending" && !d.retailerId).length;
  const field = drafts.filter((d) => d.kind === "visit" || d.kind === "delivery").length;
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const bits = [
    orders.length && L(`${orders.length} ऑर्डर (${orders.reduce((n, o) => n + o.items.length, 0)} सामान)`, `${orders.length} order${orders.length > 1 ? "s" : ""} (${orders.reduce((n, o) => n + o.items.length, 0)} items)`),
    pays && L(`${pays} पेमेंट`, `${pays} payment${pays > 1 ? "s" : ""}`),
    excl && L(`${excl} मना`, `${excl} exclusion${excl > 1 ? "s" : ""}`),
    field && L(`${field} फ़ील्ड अपडेट`, `${field} field update${field > 1 ? "s" : ""}`),
  ].filter(Boolean);
  return (
    <div className="glass rise flex shrink-0 items-center gap-3 rounded-2xl px-4 py-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo/10 text-lg" aria-hidden>🧠</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink">{L("Khatu ने समझा", "Khatu understood")}</p>
        <p className="line-clamp-2 text-xs leading-snug text-ink-3 lg:truncate">{bits.join(" · ")}</p>
      </div>
      <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${asks ? "bg-marigold-2 text-saffron ring-1 ring-marigold/30" : "bg-leaf-2 text-leaf ring-1 ring-leaf/20"}`}>
        {asks ? L(`${asks} सवाल`, `${asks} to check`) : L("जाँच के लिए तैयार", "Ready to review")}
      </span>
    </div>
  );
}

/** "Which shop?" — tap (or say) one */
function ShopChips({ ask, onChoose }: { ask?: string[]; onChoose: (id: string) => void }) {
  const { lang } = useT();
  const { retailerById } = useMaps();
  if (!ask?.length) return null;
  return (
    <div className="mt-1 mb-2">
      <p className="text-xs font-semibold text-saffron">{lang === "hi" ? "कौनसी दुकान? दबाइए या बोलिए" : "Which shop? Tap or say it"}</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {ask.map((id) => retailerById[id] && (
          <button key={id} onClick={() => onChoose(id)} className="min-h-10 rounded-full border border-marigold/50 bg-marigold-2 px-3 py-1 text-sm font-semibold text-saffron">
            {lang === "hi" ? retailerById[id].nameHi : retailerById[id].name}
            <span className="ml-1 text-xs font-normal opacity-70">{retailerById[id].area}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Tap a line's price to change it for this bill, or save it as the shop's agreed rate. */
function PriceEdit({ d, i, update }: { d: DOrder; i: DItem; update: (key: string, fn: (d: Draft) => Draft) => void }) {
  const { lang } = useT();
  const s = useStore();
  const me = useCurrentUser();
  const { productById, retailerById } = useMaps();
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const p = i.productId ? productById[i.productId] : undefined;
  if (!p) return null;
  const price = i.price ?? p.price;
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const apply = (remember: boolean) => {
    const n = Number(val);
    if (!n || n <= 0) return;
    update(d.key, (x) => (x.kind === "order" ? { ...x, items: x.items.map((y) => (y.key === i.key ? { ...y, price: n } : y)) } : x));
    if (remember && d.retailerId) {
      const rate = s.setRate(d.retailerId, p.id, n);
      toast(rate.status === "approved"
        ? L(`${retailerById[d.retailerId]?.nameHi} का रेट ₹${n} याद रखा`, `Saved ₹${n} as ${retailerById[d.retailerId]?.name}'s rate`)
        : L("रेट मालिक की मंज़ूरी के लिए भेजा", "Rate sent to the owner for approval"), "learn");
    }
    setOpen(false); setVal("");
  };
  if (!open)
    return (
      <button disabled={d.status !== "pending"} onClick={() => { setOpen(true); setVal(String(price)); }} className={`text-xs underline decoration-dotted ${i.price && i.price !== p.price ? "font-semibold text-indigo" : "text-ink-3"}`}>
        {inr(price)}/{p.unit}{i.price && i.price !== p.price ? ` (${L("कैटलॉग", "list")} ${inr(p.price)})` : ""}
      </button>
    );
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5">
      <input autoFocus value={val} onChange={(e) => setVal(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="h-9 w-24 rounded-lg border border-line bg-paper px-2 font-bold num outline-none focus:border-marigold" aria-label="Price" />
      <button onClick={() => apply(false)} className="min-h-9 rounded-lg border border-line px-2 text-xs font-semibold">{L("सिर्फ़ इस बिल", "This bill only")}</button>
      {d.retailerId && <button onClick={() => apply(true)} className="min-h-9 rounded-lg bg-indigo px-2 text-xs font-semibold text-white">{me?.role === "owner" ? L("इस दुकान का रेट", "Shop's agreed rate") : L("रेट मंज़ूरी को भेजें", "Propose as shop rate")}</button>}
      <button onClick={() => setOpen(false)} className="min-h-9 px-1 text-xs text-ink-3">✕</button>
    </span>
  );
}

function OrderCard({ d, update, onPickRetailer, onPickProduct, onChoose, onChooseRetailer }: {
  d: DOrder; update: (key: string, fn: (d: Draft) => Draft) => void; onPickRetailer: () => void; onPickProduct: (ikey?: string) => void; onChoose: (ikey: string, id: string) => void; onChooseRetailer: (id: string) => void;
}) {
  const { t, lang } = useT();
  const s = useStore();
  const { productById, retailerById } = useMaps();
  const r = d.retailerId ? retailerById[d.retailerId] : undefined;
  const items = d.items.filter((i) => i.productId).map((i) => ({ productId: i.productId!, qty: i.qty, price: i.price ?? productById[i.productId!].price, gst: productById[i.productId!].gst }));
  const tot = orderTotals({ items });
  const saved = d.status === "saved";
  const order = d.orderId ? s.orders.find((o) => o.id === d.orderId) : undefined;
  const setQty = (ikey: string, delta: number) => update(d.key, (x) => x.kind === "order" ? { ...x, items: x.items.map((i) => (i.key === ikey ? { ...i, qty: Math.max(0.5, Math.round((i.qty + delta) * 2) / 2) } : i)) } : x);
  const remove = (ikey: string) => update(d.key, (x) => x.kind === "order" ? { ...x, items: x.items.filter((i) => i.key !== ikey) } : x);

  return (
    <Card className={`rise shrink-0 sm:px-6 sm:py-5 lg:pb-4 ${d.status === "cancelled" ? "opacity-50" : ""} ${saved ? "ring-leaf/40!" : ""}`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <button disabled={d.status !== "pending"} onClick={onPickRetailer} className={`min-h-10 min-w-0 rounded-xl px-2 py-1 text-left -ml-2 ${!r ? "bg-khata-2" : "hover:bg-paper"}`}>
          <span className="block text-xs font-semibold text-ink-3">{saved ? `✓ ${t("orderSaved")} · ${order?.invoiceNo ?? ""}` : t("newOrder")}</span>
          <span className="flex items-center gap-2 text-lg font-bold">
            {r ? (lang === "hi" ? r.nameHi : r.name) : <span className="text-khata">{t("unknownRetailer")}</span>}
            {!saved && d.status === "pending" && <Icon name="edit" className="h-4 w-4 text-ink-3" />}
          </span>
          {d.retailerPhrase && <span className="block text-xs text-ink-3">{t("heard")}: “{d.retailerPhrase}” {d.retailerSource === "learned" && "🧠"}</span>}
          {d.inferred && <span className="block text-xs text-indigo">{lang === "hi" ? "पिछली बात से दुकान ली" : "Shop taken from the earlier sentence"}</span>}
          {d.repeatOf && <span className="block text-xs text-indigo">{lang === "hi" ? `पिछला बिल ${d.repeatOf} दोहराया` : `Repeating ${d.repeatOf}`}</span>}
          {(d.terms || d.urgent) && (
            <span className="mt-1 flex flex-wrap gap-1">
              {d.terms === "credit" && <Badge tone="neutral">📒 {lang === "hi" ? "उधार" : "On credit"}</Badge>}
              {d.terms === "cash" && <Badge tone="ok">₹ {lang === "hi" ? "नकद सौदा" : "Cash sale"}</Badge>}
              {d.terms === "upi" && <Badge tone="warn">UPI</Badge>}
              {d.urgent && <Badge tone="bad">⚡ {lang === "hi" ? "जल्दी" : "Urgent"}</Badge>}
            </span>
          )}
        </button>
        {d.status === "cancelled" && <Badge tone="bad">{t("cancel")}</Badge>}
      </div>
      {d.status === "pending" && !d.retailerId && <ShopChips ask={d.retailerAsk} onChoose={onChooseRetailer} />}
      {d.status === "pending" && termReasons(d).length > 0 && <div className="mb-2 space-y-0.5">{termReasons(d).map((x, n) => <ReasonLine key={n} r={x} />)}</div>}

      <ul className="divide-y divide-line">
        {d.status === "pending" && !d.items.length && !d.repeatOf && (
          <li className="rounded-xl bg-marigold-2 px-3 py-2 text-sm text-saffron">
            {d.retailerId
              ? (lang === "hi" ? "किस माल का बिल बनाऊँ? बोलिए — जैसे “एक विम बार, दो कोलगेट”" : "Which items? Say them — e.g. “ek Vim bar, do Colgate”")
              : (lang === "hi" ? "किस दुकान का बिल बनाऊँ? दुकान का नाम बोलिए" : "Which shop is the bill for? Say the shop's name")}
          </li>
        )}
        {d.items.map((i) => {
          const p = i.productId ? productById[i.productId] : undefined;
          // "✓ name match" on every line is noise — the checks panel already says all matched
          const notes = (i.reasons ?? []).filter((r) => r.tone !== "ok");
          return (
            <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0.5">
              <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <button disabled={d.status !== "pending"} onClick={() => onPickProduct(i.key)} className={`w-full rounded-lg px-2 py-0.5 text-left -ml-2 transition ${!p ? "bg-khata-2" : "hover:bg-paper"}`}>
                <span className="flex flex-wrap items-center gap-1.5 text-[15px] font-semibold leading-snug">
                  {p ? (lang === "hi" ? p.nameHi : p.name) : <span className="text-khata">{t("unknownProduct")}</span>}
                  <SourceBadge source={i.source} confidence={i.confidence} justLearned={i.justLearned} />
                </span>
              </button>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-3">
                {i.phrase && <span className="truncate">“{i.phrase}”</span>}
                {i.phrase && <span aria-hidden className="text-line">•</span>}
                {p ? <>
                  <span>GST {p.gst}%</span>
                  <span aria-hidden className="text-line">•</span>
                  <PriceEdit d={d} i={i} update={update} />
                </> : <span>{lang === "hi" ? "दबाकर चुनिए" : "tap to choose"}</span>}
              </span>
              {d.status === "pending" && !p && i.ask && i.ask.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {i.ask.map((id) => productById[id] && (
                    <button key={id} onClick={() => onChoose(i.key, id)} className="min-h-9 rounded-full border border-marigold/50 bg-marigold-2 px-3 py-1 text-sm font-semibold text-saffron">
                      {lang === "hi" ? productById[id].nameHi : productById[id].name}
                    </button>
                  ))}
                </div>
              )}
              {d.status === "pending" && notes.length > 0 && (
                <div className="mt-1.5 space-y-1">{notes.map((r, n) => <ReasonLine key={n} r={r} />)}</div>
              )}
              </div>
              {d.status === "pending" ? (
                <div className="flex shrink-0 items-center rounded-full bg-paper/70 p-0.5 ring-1 ring-line">
                  <button onClick={() => (i.qty <= 0.5 ? remove(i.key) : setQty(i.key, -1))} className="grid h-9 w-9 place-items-center rounded-full transition hover:bg-card" aria-label="Less"><Icon name={i.qty <= 0.5 ? "x" : "minus"} className="h-4 w-4" /></button>
                  <span className="w-12 text-center text-[15px] font-bold leading-tight num">{i.qty}<span className="block text-[10px] font-medium text-ink-3">{p?.unit}</span></span>
                  <button onClick={() => setQty(i.key, 1)} className="grid h-9 w-9 place-items-center rounded-full transition hover:bg-card" aria-label="More"><Icon name="plus" className="h-4 w-4" /></button>
                </div>
              ) : (
                <span className="shrink-0 font-semibold num">{i.qty} {p?.unit}</span>
              )}
              <span className="ml-auto shrink-0 text-right text-[15px] font-semibold num sm:ml-0 sm:w-24">{p ? inr(lineTotals({ productId: p.id, qty: i.qty, price: i.price ?? p.price, gst: p.gst }).total) : "—"}</span>
            </li>
          );
        })}
      </ul>
      {d.status === "pending" && (
        <button onClick={() => onPickProduct()} className="mt-1 min-h-10 text-sm font-semibold text-saffron">+ {t("addItem")}</button>
      )}
      {d.excluded.length > 0 && (
        <div className="mt-2 rounded-xl bg-khata-2/60 px-3 py-2 text-sm">
          <span className="font-bold text-khata">{lang === "hi" ? "नहीं भेजना:" : "Not to send:"} </span>
          {d.excluded.map((x) => (x.productId ? (lang === "hi" ? productById[x.productId]?.nameHi : productById[x.productId]?.name) : `“${x.phrase}”`)).join(", ")}
        </div>
      )}
      {d.status === "pending" && (
        <div className="mt-3 rounded-xl bg-paper/70 px-4 py-3 ring-1 ring-line">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-3">{lang === "hi" ? "Khatu की जाँच" : "Khatu's checks"}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-1.5">
            {validateOrder(d.retailerId, d.items, ctxOf(s)).map((r, n) => <ReasonLine key={n} r={r} />)}
          </div>
        </div>
      )}
      <div className={`mt-3 items-end justify-between gap-4 border-t border-dashed border-line pt-3 ${d.status === "pending" ? "flex lg:hidden" : "flex"}`}>
        <span className="text-xs leading-relaxed text-ink-3">
          <span className="block">{d.items.length} {t("items")}</span>
          <span className="block">GST {inr(tot.tax, 2)}</span>
        </span>
        <span className="text-right">
          <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-3">{t("total")} ({t("inclGst")})</span>
          <span className="text-[26px] font-extrabold leading-tight num">{inr(tot.total)}</span>
        </span>
      </div>
      {saved && order && r && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href={`/invoice#${order.id}`} className="flex items-center justify-center gap-1.5 rounded-xl border border-line py-2.5 font-semibold"><Icon name="print" className="h-4 w-4" />{t("viewInvoice")}</Link>
          <a
            href={waLink(whatsappText(order, r, s.distributor, productById, retailerLedger(r.id, s.orders, s.payments, s.openings).balance, typeof window !== "undefined" ? window.location.origin : ""))}
            target="_blank" rel="noreferrer" onClick={() => s.markShared(order.id)}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1fa855] py-2.5 font-semibold text-white"
          >
            <Icon name="whatsapp" className="h-4 w-4" />WhatsApp
          </a>
        </div>
      )}
    </Card>
  );
}

function PaymentCard({ d, update, onPickRetailer, onChooseRetailer }: { d: DPayment; update: (key: string, fn: (d: Draft) => Draft) => void; onPickRetailer: () => void; onChooseRetailer: (id: string) => void }) {
  const { t, lang } = useT();
  const s = useStore();
  const { retailerById } = useMaps();
  const r = d.retailerId ? retailerById[d.retailerId] : undefined;
  const bal = r ? retailerLedger(r.id, s.orders, s.payments, s.openings).balance : 0;
  const set = (patch: Partial<DPayment>) => update(d.key, (x) => (x.kind === "payment" ? { ...x, ...patch } : x));
  return (
    <Card className={`rise ${d.status === "cancelled" ? "opacity-50" : ""} ${d.status === "saved" ? "ring-leaf/40!" : ""}`}>
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-leaf-2 text-leaf"><Icon name="rupee" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-ink-3">{d.status === "saved" ? `✓ ${t("paymentSaved")}` : t("recordPayment")}</p>
          <button disabled={d.status !== "pending"} onClick={onPickRetailer} className={`-ml-1 rounded-lg px-1 text-left text-lg font-bold ${!r ? "bg-khata-2 text-khata" : ""}`}>
            {r ? (lang === "hi" ? r.nameHi : r.name) : t("unknownRetailer")}
          </button>
          {d.retailerPhrase && <p className="text-xs text-ink-3">{t("heard")}: “{d.retailerPhrase}”</p>}
          {d.status === "pending" && !d.retailerId && <ShopChips ask={d.retailerAsk} onChoose={onChooseRetailer} />}
          <div className="mt-2 flex items-center gap-2">
            <span className="text-2xl font-extrabold text-leaf">₹</span>
            <input
              disabled={d.status !== "pending"}
              inputMode="numeric"
              value={d.amount ?? ""}
              onChange={(e) => set({ amount: Number(e.target.value.replace(/\D/g, "")) || null })}
              className={`w-36 rounded-lg border px-2 py-1 text-2xl font-extrabold num outline-none ${!d.amount ? "border-khata bg-khata-2" : "border-line"}`}
              aria-label={t("amount")}
            />
          </div>
          <div className="mt-2 flex gap-1.5">
            {(["cash", "upi", "cheque"] as const).map((m) => (
              <button key={m} disabled={d.status !== "pending"} onClick={() => set({ mode: m })} className={`rounded-full border px-3 py-1 text-sm font-semibold ${d.mode === m ? "border-ink bg-ink text-white" : "border-line"}`}>
                {m === "cash" ? (lang === "hi" ? "नकद" : "Cash") : m === "upi" ? "UPI" : lang === "hi" ? "चेक" : "Cheque"}
              </button>
            ))}
          </div>
          {d.status === "pending" && (
            <div className="mt-2 space-y-0.5">
              {planPayment(d.retailerId, d.amount, d.mode, ctxOf(s), d.inferred, d.billId).reasons.map((x, n) => <ReasonLine key={n} r={x} />)}
            </div>
          )}
          {d.status === "pending" && d.retailerId && (() => {
            const open = openBills(d.retailerId, s.orders, s.payments, s.openings).bills.filter((b) => b.due > 0.009 && !b.id.startsWith("opening"));
            if (!open.length) return null;
            return (
              <label className="mt-2 block text-xs">
                <span className="font-semibold text-ink-3">{lang === "hi" ? "किस बिल का पेमेंट?" : "Which bill is this for?"}</span>
                <select value={d.billId ?? ""} onChange={(e) => set({ billId: e.target.value || undefined })} className="mt-1 h-10 w-full rounded-lg border border-line bg-paper px-2 text-sm">
                  <option value="">{lang === "hi" ? "अपने-आप: सबसे पुराने बिल पहले" : "Automatic: oldest bills first"}</option>
                  {open.slice(-12).reverse().map((b) => <option key={b.id} value={b.id}>{b.label} · {inr(b.due)} {lang === "hi" ? "बाकी" : "due"}</option>)}
                </select>
              </label>
            );
          })()}
          {r && <p className="mt-2 text-sm text-ink-2">{t("balance")}: <b className="num">{inr(bal)}</b>{d.status === "pending" && d.amount ? <> → <b className="num text-leaf">{inr(bal - d.amount)}</b></> : null}</p>}
        </div>
      </div>
    </Card>
  );
}

function FieldCard({ d, update, onPickRetailer }: { d: DVisit | DDelivery; update: (key: string, fn: (d: Draft) => Draft) => void; onPickRetailer: () => void }) {
  const { t, lang } = useT();
  const s = useStore();
  const { retailerById } = useMaps();
  const r = d.retailerId ? retailerById[d.retailerId] : undefined;
  const order = d.kind === "delivery" && d.orderId ? s.orders.find((o) => o.id === d.orderId) : undefined;
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  return (
    <Card className={`rise ${d.status === "cancelled" ? "opacity-50" : ""} ${d.status === "saved" ? "ring-leaf/40!" : ""}`}>
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${d.kind === "visit" ? "bg-indigo/10 text-indigo" : "bg-marigold-2 text-saffron"}`}><Icon name={d.kind === "visit" ? "map" : "truck"} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-ink-3">{d.status === "saved" ? `✓ ${t("allDone")}` : d.kind === "visit" ? L("विज़िट लिखें", "Log visit") : L("डिलीवरी", "Delivery")}</p>
          <button disabled={d.status !== "pending"} onClick={onPickRetailer} className={`-ml-1 rounded-lg px-1 text-left text-lg font-bold ${!r ? "bg-khata-2 text-khata" : ""}`}>
            {r ? (lang === "hi" ? r.nameHi : r.name) : t("unknownRetailer")}
          </button>
          {d.kind === "visit" ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(["no_order", "follow_up", "closed"] as const).map((o) => (
                <button key={o} disabled={d.status !== "pending"} onClick={() => update(d.key, (x) => (x.kind === "visit" ? { ...x, outcome: o } : x))}
                  className={`rounded-full border px-3 py-1 text-sm font-semibold ${d.outcome === o ? "border-ink bg-ink text-white" : "border-line"}`}>{outcomeLabel(o, lang)}</button>
              ))}
              {d.followUpDays && <Badge tone="warn">{L(`${d.followUpDays} दिन बाद`, `in ${d.followUpDays}d`)}</Badge>}
            </div>
          ) : (
            <div className="mt-1 space-y-1 text-sm">
              <p className="text-ink-2">{order ? `${order.invoiceNo} · ${inr(orderTotals(order).total)}` : L("कोई बाकी बिल नहीं — सिर्फ़ पेमेंट जमा होगा", "No pending bill — only the payment will be recorded")}</p>
              <p>{d.failed ? <Badge tone="bad">{L("डिलीवरी नहीं हुई", "Not delivered")}</Badge> : <Badge tone="ok">{L("डिलीवर", "Delivered")}</Badge>} {d.cash ? <b className="num">· {inr(d.cash)} {d.mode.toUpperCase()}</b> : null}</p>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

/** An answer computed from the real books: spoken summary, table, how it was calculated, next questions. */
function InsightCard({ a, onAsk }: { a: Answer; onAsk: (q: string) => void }) {
  const { lang } = useT();
  const s = useStore();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  return (
    <section className="rise flex flex-col overflow-hidden rounded-3xl bg-card shadow-[0_12px_32px_-18px_rgb(29_38_59/0.25)] ring-1 ring-line lg:max-h-full lg:min-h-0">
      {/* headline: what Khatu found, in one breath */}
      <header className="flex shrink-0 items-start gap-3 px-4 pb-4 pt-4 sm:gap-4 sm:px-6 sm:pt-5 lg:pb-3.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-indigo/10 text-lg sm:h-11 sm:w-11 sm:text-xl" aria-hidden>📊</span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-indigo/70">{L("आपके असली हिसाब से", "From your live books")}</p>
          <h3 className="mt-0.5 text-lg font-bold leading-snug text-ink sm:text-xl">{a.title[lang]}</h3>
          <p className="mt-1.5 max-w-prose text-[15px] leading-relaxed text-ink-2 max-sm:-ml-[3.25rem] max-sm:mt-3">{a.say[lang]}</p>
        </div>
      </header>
      {a.rows.length > 0 && (
        <ul className="divide-y divide-line/70 border-y border-line sm:hidden">
          {a.rows.map((row, i) => (
            <li key={i} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[15px] font-semibold leading-snug text-ink">{row[0]}</span>
                {row.length > 1 && <span className="shrink-0 text-[15px] font-bold num text-ink">{row[1]}</span>}
              </div>
              {row.length > 2 && (
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-3">
                  {row.slice(2).map((cell, j) => (
                    <span key={j}><span className="text-ink-3/80">{a.columns[j + 2]?.[lang]}</span> <b className="font-semibold text-ink-2 num">{cell}</b></span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {a.rows.length > 0 && (
        <div className="soft-scroll hidden min-h-0 flex-1 overflow-auto border-y border-line sm:block">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-[1] bg-paper/95 text-left text-[11px] uppercase tracking-wide text-ink-3 backdrop-blur">
              <tr>{a.columns.map((c, i) => <th key={i} className={`py-2 font-semibold first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 ${i ? "whitespace-nowrap pl-4 text-right" : "pr-2"}`}>{c[lang]}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {a.rows.map((row, i) => (
                <tr key={i} className="align-top transition-colors hover:bg-paper/50">{row.map((cell, j) => <td key={j} className={`py-2 leading-snug first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6 ${j ? "whitespace-nowrap pl-4 text-right num text-ink-2" : "pr-2 font-medium text-ink"}`}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className="shrink-0 space-y-3 px-4 py-4 sm:px-6 sm:py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => speak(a.say[s.replyLang], s.replyLang)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-indigo/5 px-3.5 text-sm font-semibold text-indigo ring-1 ring-indigo/20 transition hover:bg-indigo/10"><Icon name="speaker" className="h-4 w-4" />{L("सुनाइए", "Read aloud")}</button>
          {a.action?.kind === "whatsapp" && (
            <a href={waLink(a.action.text)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#1fa855] px-3.5 text-sm font-semibold text-white"><Icon name="whatsapp" className="h-4 w-4" />{a.action.label[lang]}</a>
          )}
          {a.action?.kind === "link" && (
            <Link href={a.action.href} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold text-ink-2 ring-1 ring-line transition hover:bg-paper">{a.action.label[lang]}<Icon name="arrow" className="h-4 w-4" /></Link>
          )}
          <details className="group basis-full text-xs text-ink-3 open:ml-0 sm:ml-auto sm:basis-auto sm:open:basis-full">
            <summary className="cursor-pointer list-none py-1 font-semibold hover:text-ink-2 sm:py-2">
              <span className="inline-block transition group-open:rotate-90">›</span> {L("कैसे निकाला?", "How was this calculated?")}
            </summary>
            <p className="leading-relaxed">{a.how[lang]}</p>
          </details>
        </div>
        {a.follow.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <p className="mr-1 w-full text-[11px] sm:w-auto font-bold uppercase tracking-[0.08em] text-ink-3">{L("आगे पूछिए", "Ask next")}</p>
              {a.follow.map((f) => <button key={f} onClick={() => onAsk(f)} className="min-h-9 rounded-full bg-paper/80 px-3.5 text-left text-[13px] text-ink-2 ring-1 ring-line transition hover:text-ink hover:ring-marigold">{f}</button>)}
          </div>
        )}
      </footer>
    </section>
  );
}
