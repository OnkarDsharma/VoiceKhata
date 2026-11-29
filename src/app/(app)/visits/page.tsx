"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, Icon, Sheet, toast } from "@/components/ui";
import { DAY, daysSince, inr, retailerLedger, startOfDay } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useCurrentUser, useStore } from "@/lib/store";
import { OUTCOME, outcomeLabel } from "@/lib/labels";
import type { Visit } from "@/lib/types";

// The salesman's beat: who to visit today, follow-ups due, and a quick visit log.
export default function VisitsPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const [now] = useState(Date.now);
  const [open, setOpen] = useState<string | null>(null);
  const today = startOfDay(now);

  const data = useMemo(() => {
    const lastTouch = new Map<string, number>();
    for (const o of s.orders) lastTouch.set(o.retailerId, Math.max(lastTouch.get(o.retailerId) ?? 0, o.createdAt));
    for (const v of s.visits) lastTouch.set(v.retailerId, Math.max(lastTouch.get(v.retailerId) ?? 0, v.at));
    const todayVisits = s.visits.filter((v) => v.at >= today).sort((a, b) => b.at - a.at);
    const visitedToday = new Set([...todayVisits.map((v) => v.retailerId), ...s.orders.filter((o) => o.createdAt >= today).map((o) => o.retailerId)]);
    const followUps = s.visits.filter((v) => v.outcome === "follow_up" && v.followUpAt && v.followUpAt <= today + DAY && !visitedToday.has(v.retailerId));
    const beat = s.retailers
      .filter((r) => !visitedToday.has(r.id))
      .map((r) => ({ r, last: lastTouch.get(r.id) ?? null, bal: retailerLedger(r.id, s.orders, s.payments, s.openings).balance }))
      .sort((a, b) => (a.last ?? 0) - (b.last ?? 0));
    return { todayVisits, visitedToday, followUps, beat };
  }, [s.orders, s.visits, s.retailers, s.payments, s.openings, today]);

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">{L("आज की बीट", "Today's beat")}</h1>
          <p className="text-sm text-ink-3">{me?.name} · {data.visitedToday.size} {L("दुकानें हो गईं", "shops covered")}</p>
        </div>
        <Link href="/order" className="min-h-10 flex items-center gap-1 rounded-full bg-marigold px-3 py-1.5 text-sm font-bold text-white"><Icon name="mic" className="h-4 w-4" />{L("बोलकर लिखें", "Log by voice")}</Link>
      </div>
      <p className="rounded-xl bg-marigold-2 px-3 py-2 text-sm text-saffron">🎤 “Gupta ki dukan band thi” · “Verma ke yahan visit kiya, kal order denge”</p>

      {data.followUps.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-3">{L("आज फिर जाना है", "Follow-ups due")}</h2>
          <ul className="grid overflow-hidden rounded-2xl bg-card ring-1 ring-line lg:grid-cols-2 [&>li]:border-b [&>li]:border-line lg:[&>li:nth-child(odd)]:border-r">
            {data.followUps.map((v) => {
              const r = s.retailers.find((x) => x.id === v.retailerId);
              return r && (
                <li key={v.id}><button onClick={() => setOpen(r.id)} className="min-h-14 w-full px-4 py-3 text-left hover:bg-paper/60"><b>{lang === "hi" ? r.nameHi : r.name}</b><span className="block text-xs text-ink-3">“{v.note}”</span></button></li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-3">{L("बाकी दुकानें — सबसे पुरानी पहले", "Still to visit — longest gap first")}</h2>
        <ul className="grid overflow-hidden rounded-2xl bg-card ring-1 ring-line lg:grid-cols-2 [&>li]:border-b [&>li]:border-line lg:[&>li:nth-child(odd)]:border-r">
          {data.beat.map(({ r, last, bal }) => {
            const d = daysSince(last, now);
            return (
              <li key={r.id}>
                <button onClick={() => setOpen(r.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper/60">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate">{lang === "hi" ? r.nameHi : r.name}</b>
                    <span className="text-xs text-ink-3">{r.area} · {d == null ? L("कभी नहीं", "never") : `${d} ${L("दिन पहले", "days ago")}`}</span>
                  </span>
                  {d != null && d >= 7 && <Badge tone="warn">{L("छूट रहा", "overdue")}</Badge>}
                  {bal > 0 && <span className="text-sm font-semibold num text-ink-2">{inr(bal)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {data.todayVisits.length > 0 && (
        <Card>
          <p className="mb-2 text-sm font-bold">{L("आज की विज़िट", "Visits today")}</p>
          <ul className="divide-y divide-line text-sm">
            {data.todayVisits.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0"><b className="block truncate">{s.retailers.find((r) => r.id === v.retailerId)?.name}</b><span className="block truncate text-xs text-ink-3">{v.note}</span></span>
                <Badge tone={OUTCOME[v.outcome].tone}>{outcomeLabel(v.outcome, lang)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <VisitSheet rid={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function VisitSheet({ rid, onClose }: { rid: string | null; onClose: () => void }) {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const [note, setNote] = useState("");
  const r = s.retailers.find((x) => x.id === rid);
  if (!r) return null;
  const log = (outcome: Visit["outcome"]) => {
    s.addVisit({ retailerId: r.id, outcome, note: note.trim() || outcomeLabel(outcome, lang), followUpAt: outcome === "follow_up" ? startOfDay(new Date().getTime()) + DAY : undefined });
    toast(`✓ ${r.name}: ${outcomeLabel(outcome, lang)}`);
    setNote(""); onClose();
  };
  return (
    <Sheet open={!!rid} onClose={onClose} title={lang === "hi" ? r.nameHi : r.name}>
      <div className="space-y-3 px-1">
        <p className="text-sm text-ink-3">{r.owner} · {r.area}</p>
        <Link href="/order" className="flex items-center justify-center gap-2 rounded-2xl bg-marigold py-3 font-bold text-white"><Icon name="mic" />{L("ऑर्डर बोलिए", "Speak an order")}</Link>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={L("नोट (वैकल्पिक)", "Note (optional)")} className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 outline-none focus:border-marigold" />
        <div className="grid grid-cols-3 gap-2">
          {(["no_order", "follow_up", "closed"] as const).map((o) => (
            <button key={o} onClick={() => log(o)} className="rounded-xl border border-line bg-card py-2.5 text-sm font-semibold">{outcomeLabel(o, lang)}</button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
