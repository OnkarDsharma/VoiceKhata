"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, Icon, Sheet, toast } from "@/components/ui";
import { inr, lowStock, stockLevels } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { stockReply } from "@/lib/replies";
import { can, useCurrentUser, useStore } from "@/lib/store";
import { speak } from "@/lib/voice";

// Stock is derived: on-hand = opening + moves (deliveries out, counts);
// available = on-hand − booked on undelivered bills.
export default function StockPage() {
  const { t, lang } = useT();
  const s = useStore();
  const me = useCurrentUser();
  const [onlyLow, setOnlyLow] = useState(false);
  const [counting, setCounting] = useState<string | null>(null);
  const levels = useMemo(() => stockLevels(s.products, s.orders, s.stockMoves), [s.products, s.orders, s.stockMoves]);
  const low = lowStock(s.products, levels);
  const av = (id: string) => levels[id]?.available ?? 0;
  const list = onlyLow ? low : [...s.products].sort((a, b) => av(a.id) / a.reorder - av(b.id) / b.reorder);
  const value = s.products.reduce((sum, p) => sum + Math.max(0, levels[p.id]?.onHand ?? 0) * p.price, 0);
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);

  return (
    <div className="space-y-3 pt-2">
      <Card className="ruled">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm font-semibold text-ink-3">{L("गोदाम का माल", "Stock value (on hand)")}</p>
            <p className="text-3xl font-extrabold num">{inr(value)}</p>
          </div>
          <Badge tone={low.length ? "bad" : "ok"}>{low.length} {t("lowStock")}</Badge>
        </div>
        <p className="mt-1 text-xs text-ink-3">{L("उपलब्ध = गोदाम में − जो बिलों में बुक है (डिलीवरी पर घटता है)", "Available = on hand − booked on undelivered bills (stock leaves on delivery)")}</p>
        <div className="mt-3 flex gap-2">
          <button onClick={() => speak(stockReply(null, s.products, s.replyLang, levels), s.replyLang)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-semibold text-white"><Icon name="speaker" className="h-4 w-4" />{t("readAloud")}</button>
          <Link href="/order" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold"><Icon name="mic" className="h-4 w-4" />“Maggi kitna bacha?”</Link>
        </div>
      </Card>
      <div className="flex gap-2 text-sm font-semibold">
        {[false, true].map((v) => (
          <button key={String(v)} onClick={() => setOnlyLow(v)} className={`min-h-9 rounded-full border px-3 py-1 ${onlyLow === v ? "border-ink bg-ink text-white" : "border-line bg-card"}`}>{v ? t("lowStock") : t("all")}</button>
        ))}
      </div>
      <ul className="grid overflow-hidden rounded-2xl bg-card ring-1 ring-line lg:grid-cols-2 [&>li]:border-b [&>li]:border-line lg:[&>li:nth-child(odd)]:border-r">
        {list.map((p) => {
          const lv = levels[p.id];
          const pct = Math.max(0, Math.min(100, (lv.available / (p.reorder * 3)) * 100));
          const isLow = lv.available <= p.reorder;
          return (
            <li key={p.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate font-bold">{lang === "hi" ? p.nameHi : p.name}</span>
                  <span className="text-xs text-ink-3">{p.pack} · {inr(p.price)}/{p.unit}</span>
                </span>
                <span className={`shrink-0 text-right font-extrabold num ${isLow ? "text-khata" : ""}`}>{lv.available} <span className="text-xs font-semibold text-ink-3">{L("उपलब्ध", "avail.")}</span></span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper">
                <div className={`h-full rounded-full ${isLow ? "bg-khata" : pct < 60 ? "bg-marigold" : "bg-leaf"}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-ink-3">
                <span className="num">{L("गोदाम", "On hand")} {lv.onHand} · {L("बुक", "Booked")} {lv.reserved} · {t("reorderLevel")} {p.reorder}</span>
                {can(me?.role, "settings") && <button onClick={() => setCounting(p.id)} className="font-semibold text-indigo underline">{L("गिनती", "Count")}</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <CountSheet pid={counting} onClose={() => setCounting(null)} />
    </div>
  );
}

/** Physical count: records the difference as an append-only adjustment (never overwrites). */
function CountSheet({ pid, onClose }: { pid: string | null; onClose: () => void }) {
  const { lang } = useT();
  const s = useStore();
  const [val, setVal] = useState("");
  const p = s.products.find((x) => x.id === pid);
  if (!p) return null;
  const lv = stockLevels(s.products, s.orders, s.stockMoves)[p.id];
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const save = () => {
    const n = Number(val);
    if (!Number.isFinite(n) || val === "") return;
    const d = s.countStock(p.id, n, "Physical count");
    toast(d ? `${L("अंतर दर्ज", "Difference recorded")}: ${d > 0 ? "+" : ""}${d} ${p.unit}` : L("गिनती किताब से मिलती है ✓", "Count matches the books ✓"), d ? "warn" : "ok");
    setVal(""); onClose();
  };
  return (
    <Sheet open={!!pid} onClose={onClose} title={`${L("गिनती", "Stock count")} · ${lang === "hi" ? p.nameHi : p.name}`}>
      <div className="space-y-3 px-1">
        <p className="text-sm text-ink-2">{L("किताब के हिसाब से गोदाम में", "Books say on hand")}: <b className="num">{lv.onHand} {p.unit}</b></p>
        <input autoFocus value={val} onChange={(e) => setVal(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={L("असल में गिने", "Actually counted")} className="w-full rounded-xl border border-line bg-paper px-3 py-3 text-xl font-bold num outline-none focus:border-marigold" />
        <p className="text-xs text-ink-3">{L("अंतर एक अलग एंट्री के रूप में दर्ज होगा — पुराना रिकॉर्ड नहीं बदलेगा।", "The difference is saved as a separate adjustment — nothing is overwritten.")}</p>
        <button onClick={save} className="min-h-12 w-full rounded-xl bg-ink font-bold text-white">{L("दर्ज करें", "Record count")}</button>
      </div>
    </Sheet>
  );
}
