"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Card, Icon } from "@/components/ui";
import { inr, lowStock } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { stockReply } from "@/lib/replies";
import { useStore } from "@/lib/store";
import { speak } from "@/lib/voice";

export default function StockPage() {
  const { t, lang } = useT();
  const products = useStore((s) => s.products);
  const replyLang = useStore((s) => s.replyLang);
  const [onlyLow, setOnlyLow] = useState(false);
  const low = lowStock(products);
  const list = (onlyLow ? low : [...products].sort((a, b) => a.stock / a.reorder - b.stock / b.reorder));
  const value = products.reduce((s, p) => s + p.stock * p.price, 0);

  return (
    <div className="space-y-3 pt-2">
      <Card className="ruled">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm font-semibold text-ink-3">{lang === "hi" ? "गोदाम का माल" : "Stock value"}</p>
            <p className="text-3xl font-extrabold num">{inr(value)}</p>
          </div>
          <Badge tone={low.length ? "bad" : "ok"}>{low.length} {t("lowStock")}</Badge>
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={() => speak(stockReply(null, products, replyLang), replyLang)} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-semibold text-white"><Icon name="speaker" className="h-4 w-4" />{t("readAloud")}</button>
          <Link href="/order" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold"><Icon name="mic" className="h-4 w-4" />“Maggi kitna bacha?”</Link>
        </div>
      </Card>
      <div className="flex gap-2 text-sm font-semibold">
        {[false, true].map((v) => (
          <button key={String(v)} onClick={() => setOnlyLow(v)} className={`rounded-full border px-3 py-1 ${onlyLow === v ? "border-ink bg-ink text-white" : "border-line bg-card"}`}>{v ? t("lowStock") : t("all")}</button>
        ))}
      </div>
      <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0 xl:grid-cols-3">
        {list.map((p) => {
          const pct = Math.min(100, (p.stock / (p.reorder * 3)) * 100);
          const isLow = p.stock <= p.reorder;
          return (
            <li key={p.id} className="rounded-2xl border border-line bg-card p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate font-bold">{lang === "hi" ? p.nameHi : p.name}</span>
                  <span className="text-xs text-ink-3">{p.pack} · {inr(p.price)}/{p.unit} · HSN {p.hsn}</span>
                </span>
                <span className={`shrink-0 text-right font-extrabold num ${isLow ? "text-khata" : ""}`}>{p.stock} <span className="text-xs font-semibold text-ink-3">{p.unit}</span></span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper">
                <div className={`h-full rounded-full ${isLow ? "bg-khata" : pct < 60 ? "bg-marigold" : "bg-leaf"}`} style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-ink-3">{t("reorderLevel")}: {p.reorder}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
