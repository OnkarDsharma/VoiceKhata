"use client";

import { useMemo, useState } from "react";
import { inr, retailerLedger } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { phonetic } from "@/lib/nlu/normalize";
import { useStore } from "@/lib/store";
import type { Retailer } from "@/lib/types";
import { Badge, Sheet } from "./ui";

function useFilter<T>(list: T[], text: (x: T) => string, q: string) {
  return useMemo(() => {
    const k = phonetic(q);
    if (!k) return list;
    return list.filter((x) => phonetic(text(x)).includes(k));
  }, [list, text, q]);
}

export function ProductPicker({ open, onClose, onPick, suggestions = [], heard }: {
  open: boolean; onClose: () => void; onPick: (id: string) => void; suggestions?: string[]; heard?: string;
}) {
  const { t, lang } = useT();
  const products = useStore((s) => s.products);
  const [q, setQ] = useState("");
  const text = useMemo(() => (p: (typeof products)[number]) => `${p.name} ${p.nameHi} ${p.aliases.join(" ")}`, []);
  const filtered = useFilter(products, text, q);
  const sugg = suggestions.map((id) => products.find((p) => p.id === id)).filter(Boolean) as typeof products;
  const pick = (id: string) => { onPick(id); setQ(""); onClose(); };
  return (
    <Sheet open={open} onClose={onClose} title={t("pickProduct")}>
      {heard && <p className="mb-2 px-2 text-sm text-ink-2">{t("heard")}: <b>“{heard}”</b> — {t("learnedHint")}</p>}
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="mb-2 w-full rounded-xl border border-line bg-paper px-3 py-2.5 outline-none focus:border-marigold" />
      {!q && sugg.length > 0 && (
        <div className="mb-2">
          <p className="px-2 pb-1 text-xs font-bold uppercase tracking-wide text-ink-3">{lang === "hi" ? "शायद ये?" : "Did you mean"}</p>
          {sugg.map((p) => <Row key={p.id} title={lang === "hi" ? p.nameHi : p.name} sub={`${p.name} · ${p.pack}`} right={inr(p.price)} onClick={() => pick(p.id)} highlight />)}
        </div>
      )}
      {filtered.map((p) => <Row key={p.id} title={lang === "hi" ? p.nameHi : p.name} sub={`${p.pack} · ${p.unit}`} right={inr(p.price)} onClick={() => pick(p.id)} />)}
    </Sheet>
  );
}

export function RetailerPicker({ open, onClose, onPick, heard }: { open: boolean; onClose: () => void; onPick: (id: string) => void; heard?: string }) {
  const { t, lang } = useT();
  const s = useStore();
  const [q, setQ] = useState("");
  const filtered = useFilter(s.retailers, retailerText, q);
  const pick = (id: string) => { onPick(id); setQ(""); onClose(); };
  return (
    <Sheet open={open} onClose={onClose} title={t("pickRetailer")}>
      {heard && <p className="mb-2 px-2 text-sm text-ink-2">{t("heard")}: <b>“{heard}”</b> — {t("learnedHint")}</p>}
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="mb-2 w-full rounded-xl border border-line bg-paper px-3 py-2.5 outline-none focus:border-marigold" />
      {filtered.map((r) => {
        const bal = retailerLedger(r.id, s.orders, s.payments, s.openings).balance;
        return <Row key={r.id} title={lang === "hi" ? r.nameHi : r.name} sub={`${r.owner} · ${r.area}`} right={bal > 0 ? <Badge tone="warn">{inr(bal)}</Badge> : undefined} onClick={() => pick(r.id)} />;
      })}
    </Sheet>
  );
}

const retailerText = (r: Retailer) => `${r.name} ${r.nameHi} ${r.owner} ${r.area} ${r.aliases.join(" ")}`;

function Row({ title, sub, right, onClick, highlight }: { title: string; sub: string; right?: React.ReactNode; onClick: () => void; highlight?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-paper ${highlight ? "bg-marigold-2/60" : ""}`}>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{title}</span>
        <span className="block truncate text-xs text-ink-3">{sub}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-ink-2 num">{right}</span>
    </button>
  );
}
