"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui";
import { inr, orderTotals, startOfDay } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useMaps, useStore } from "@/lib/store";
import type { Order } from "@/lib/types";

type Filter = "all" | "pending" | "delivered" | "cancelled";

const statusOf = (o: Order): Exclude<Filter, "all"> =>
  o.voidedAt ? "cancelled" : o.delivery?.status === "delivered" ? "delivered" : "pending";

const STATUS_TEXT = { pending: "text-saffron", delivered: "text-leaf", cancelled: "text-khata" } as const;

export default function OrdersPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const orders = useStore((s) => s.orders);
  const { retailerById } = useMaps();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const label = { all: L("सब", "All"), pending: L("बाकी", "Pending"), delivered: L("डिलीवर", "Delivered"), cancelled: L("रद्द", "Cancelled") };
  const locale = lang === "hi" ? "hi-IN" : "en-IN";

  const { groups, counts, shown } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const counts: Record<Filter, number> = { all: orders.length, pending: 0, delivered: 0, cancelled: 0 };
    for (const o of orders) counts[statusOf(o)]++;
    const list = [...orders]
      .filter((o) => filter === "all" || statusOf(o) === filter)
      .filter((o) => {
        if (!needle) return true;
        const r = retailerById[o.retailerId];
        return [o.invoiceNo, r?.name, r?.nameHi, r?.area].some((x) => x?.toLowerCase().includes(needle));
      })
      .sort((a, b) => b.createdAt - a.createdAt);
    const groups = new Map<number, Order[]>();
    for (const o of list) {
      const d = startOfDay(o.createdAt);
      groups.set(d, [...(groups.get(d) ?? []), o]);
    }
    return { groups: [...groups.entries()], counts, shown: list.length };
  }, [orders, q, filter, retailerById]);

  const [now] = useState(Date.now);
  const today = startOfDay(now);
  const dayName = (day: number) =>
    day === today ? L("आज", "Today") : day === startOfDay(today - 1) ? L("कल", "Yesterday") : new Date(day).toLocaleDateString(locale, { weekday: "long" });
  const time = (ts: number) => new Date(ts).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const live = (list: Order[]) => list.filter((o) => !o.voidedAt);

  return (
    <div className="pt-2 lg:max-w-5xl">
      {/* ---------- heading ---------- */}
      <header className="flex items-end justify-between gap-4 border-b-2 border-ink pb-3">
        <div>
          <h1 className="font-display text-[34px] leading-none">{L("बिल बही", "Bills")}</h1>
          <p className="mt-1.5 text-sm text-ink-3">
            {counts.all} {L("बिल", "bills")} · <span className={counts.pending ? "font-semibold text-saffron" : ""}>{counts.pending} {L("डिलीवरी बाकी", "to deliver")}</span>
          </p>
        </div>
        <Link href="/order" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-ink/90">
          <Icon name="mic" className="h-4 w-4" />{L("नया बिल", "New bill")}
        </Link>
      </header>

      {/* ---------- tools ---------- */}
      <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center">
        <label className="flex min-h-11 flex-1 items-center gap-2 rounded-xl bg-card px-3 ring-1 ring-line focus-within:ring-ink/40">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-ink-3" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("दुकान या बिल नंबर", "Shop or bill number")} className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3" />
          {q && <button onClick={() => setQ("")} aria-label={L("साफ़ करें", "Clear")} className="text-ink-3"><Icon name="x" className="h-4 w-4" /></button>}
        </label>
        <div className="flex gap-1 rounded-xl bg-card p-1 ring-1 ring-line" role="tablist">
          {(Object.keys(label) as Filter[]).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={`min-h-9 flex-1 rounded-lg px-2 text-[13px] sm:flex-none sm:px-3 font-semibold transition ${filter === f ? "bg-ink text-white" : "text-ink-2 hover:bg-paper"}`}>
              {label[f]} <span className={`hidden num sm:inline ${filter === f ? "text-white/60" : "text-ink-3"}`}>{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ---------- ledger ---------- */}
      {shown === 0 ? (
        <div className="py-16 text-center">
          <p className="font-display text-2xl text-ink-2">{L("कोई बिल नहीं मिला", "No bills here")}</p>
          <p className="mt-1 text-sm text-ink-3">{q ? L("कुछ और खोजिए", "Try another search") : L("बोलकर पहला बिल बनाइए", "Speak to make the first one")}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([day, list]) => (
            <section key={day}>
              <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
                <h2 className="flex items-baseline gap-2">
                  <span className="text-[17px] font-bold">{dayName(day)}</span>
                  <span className="text-xs text-ink-3">{new Date(day).toLocaleDateString(locale, { day: "numeric", month: "short" })} · {list.length}</span>
                </h2>
                <span className="text-[15px] font-bold num">{inr(live(list).reduce((s, o) => s + orderTotals(o).total, 0))}</span>
              </div>

              <div className="overflow-hidden rounded-xl bg-card ring-1 ring-line">
                {/* desktop column heads */}
                <div className="hidden grid-cols-[7rem_1fr_5rem_5rem_7rem_8rem] gap-4 border-b border-line bg-paper/60 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3 md:grid">
                  <span>{L("बिल नं.", "Bill no.")}</span><span>{L("दुकान", "Shop")}</span><span>{L("समय", "Time")}</span>
                  <span className="text-right">{L("आइटम", "Items")}</span><span>{L("स्थिति", "Status")}</span><span className="text-right">{L("रकम", "Amount")}</span>
                </div>
                <ul className="divide-y divide-line">
                  {list.map((o) => {
                    const r = retailerById[o.retailerId];
                    const st = statusOf(o);
                    const name = (lang === "hi" ? r?.nameHi : r?.name) ?? "—";
                    const amt = inr(orderTotals(o).total);
                    return (
                      <li key={o.id}>
                        <Link href={`/invoice#${o.id}`} className={`group block px-4 py-3 hover:bg-paper/60 ${st === "cancelled" ? "opacity-55" : ""}`}>
                          {/* mobile */}
                          <span className="flex items-start gap-3 md:hidden">
                            <span className="min-w-0 flex-1">
                              <span className={`flex items-center gap-1.5 text-[15px] font-semibold ${st === "cancelled" ? "line-through" : ""}`}>
                                <span className="truncate">{name}</span>
                                {o.source === "voice" && <Icon name="mic" className="h-3.5 w-3.5 shrink-0 text-saffron" />}
                              </span>
                              <span className="mt-0.5 block text-xs text-ink-3">
                                <span className="font-mono">{o.invoiceNo}</span> · {time(o.createdAt)} · <span className={`font-semibold ${STATUS_TEXT[st]}`}>{label[st]}</span>
                              </span>
                            </span>
                            <span className={`shrink-0 pt-0.5 text-[15px] font-bold num ${st === "cancelled" ? "line-through" : ""}`}>{amt}</span>
                          </span>
                          {/* desktop */}
                          <span className="hidden grid-cols-[7rem_1fr_5rem_5rem_7rem_8rem] items-center gap-4 text-sm md:grid">
                            <span className="font-mono text-[13px] text-ink-2">{o.invoiceNo}</span>
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className={`truncate font-semibold ${st === "cancelled" ? "line-through" : ""}`}>{name}</span>
                              {o.source === "voice" && <Icon name="mic" className="h-3.5 w-3.5 shrink-0 text-saffron" />}
                              {r?.area && <span className="truncate text-xs text-ink-3">{r.area}</span>}
                            </span>
                            <span className="text-ink-3 num">{time(o.createdAt)}</span>
                            <span className="text-right text-ink-2 num">{o.items.length}</span>
                            <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${STATUS_TEXT[st]}`}>
                              <span className="h-1.5 w-1.5 rounded-full bg-current" />{label[st]}
                            </span>
                            <span className={`text-right font-bold num ${st === "cancelled" ? "line-through" : ""}`}>{amt}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
