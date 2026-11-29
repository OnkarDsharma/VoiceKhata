"use client";

import Link from "next/link";
import { Badge } from "@/components/ui";
import { inr, orderTotals, startOfDay } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useMaps, useStore } from "@/lib/store";

export default function OrdersPage() {
  const { lang } = useT();
  const orders = useStore((s) => s.orders);
  const { retailerById } = useMaps();
  const sorted = [...orders].sort((a, b) => b.createdAt - a.createdAt);
  const groups = new Map<number, typeof sorted>();
  for (const o of sorted) {
    const d = startOfDay(o.createdAt);
    groups.set(d, [...(groups.get(d) ?? []), o]);
  }
  const voiceShare = orders.length ? Math.round((orders.filter((o) => o.source === "voice").length / orders.length) * 100) : 0;

  return (
    <div className="space-y-4 pt-2 lg:max-w-4xl">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-extrabold">{lang === "hi" ? "बिल" : "Bills"}</h1>
        <span className="text-sm text-ink-3">{orders.length} · 🎤 {voiceShare}% {lang === "hi" ? "आवाज़ से" : "by voice"}</span>
      </div>
      {[...groups.entries()].map(([day, list]) => (
        <section key={day}>
          <h2 className="mb-1.5 flex justify-between text-xs font-bold uppercase tracking-wide text-ink-3">
            <span>{new Date(day).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
            <span className="num">{inr(list.reduce((s, o) => s + orderTotals(o).total, 0))}</span>
          </h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {list.map((o) => {
              const r = retailerById[o.retailerId];
              return (
                <li key={o.id}>
                  <Link href={`/invoice#${o.id}`} className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{lang === "hi" ? r?.nameHi : r?.name}</span>
                      <span className="text-xs text-ink-3">{o.invoiceNo} · {new Date(o.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} · {o.items.length} items</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {o.source === "voice" && <Badge tone="warn">🎤</Badge>}
                      <span className="font-bold num">{inr(orderTotals(o).total)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
