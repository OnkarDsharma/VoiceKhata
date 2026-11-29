"use client";

import { useMemo, useState } from "react";
import { Khatu } from "@/components/Khatu";
import { Badge, Card, toast } from "@/components/ui";
import { live } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { can, useCurrentUser, useMaps, useStore } from "@/lib/store";
import type { LearnedAlias } from "@/lib/types";

const fmt = (t?: number) => (t ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

// "Your business remembers": everything Khatu has learned about how *this*
// distributor talks and trades — explainable, approved, reversible.
export default function MemoryPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const { productById, retailerById } = useMaps();
  const [showHistory, setShowHistory] = useState(false);
  const owner = can(me?.role, "approve");
  const name = (id?: string) => s.users.find((u) => u.id === id)?.name ?? "—";
  const target = (l: LearnedAlias) => (l.kind === "product" ? (lang === "hi" ? productById[l.targetId]?.nameHi : productById[l.targetId]?.name) : retailerById[l.targetId]?.name) ?? l.targetId;

  const pending = s.learned.filter((l) => l.status === "pending");
  const approved = s.learned.filter((l) => (l.status ?? "approved") === "approved");
  const revoked = s.learned.filter((l) => l.status === "revoked");

  // Shop habits, derived from verified bill history (nothing to maintain by hand)
  const habits = useMemo(() => {
    return s.retailers.map((r) => {
      const bills = live(s.orders).filter((o) => o.retailerId === r.id);
      const tally = new Map<string, { n: number; qty: number }>();
      for (const o of bills) for (const it of o.items) {
        const t = tally.get(it.productId) ?? { n: 0, qty: 0 };
        tally.set(it.productId, { n: t.n + 1, qty: t.qty + it.qty });
      }
      const top = [...tally.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2);
      return { r, bills: bills.length, top };
    }).filter((h) => h.bills >= 3).sort((a, b) => b.bills - a.bills).slice(0, 8);
  }, [s.retailers, s.orders]);

  const Term = ({ l }: { l: LearnedAlias }) => (
    <li className="rounded-2xl border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-3">{L("बोला गया शब्द", "Spoken phrase")}</p>
          <p className="text-lg font-bold">“{l.phrase}”</p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-ink-3">{l.kind === "product" ? L("कैटलॉग में", "Catalogue match") : L("दुकान", "Shop")}</p>
          <p className="font-semibold">{target(l)}</p>
        </div>
        {l.status === "pending" ? <Badge tone="warn">{L("मंज़ूरी बाकी", "Awaiting approval")}</Badge> : l.status === "revoked" ? <Badge tone="bad">{L("हटाया", "Removed")}</Badge> : <Badge tone="ok">{L("मंज़ूर", "Approved")}</Badge>}
      </div>
      <p className="mt-2 text-xs text-ink-3">
        {L("सिखाया", "Taught by")} {name(l.by)} · {fmt(l.at)}
        {l.reviewedBy && l.status !== "pending" && <> · {l.status === "revoked" ? L("हटाया", "removed by") : L("मंज़ूर किया", "approved by")} {name(l.reviewedBy)} · {fmt(l.reviewedAt)}</>}
      </p>
      {l.example && <p className="mt-1 truncate text-xs italic text-ink-3">“{l.example}”</p>}
      <p className="mt-1 text-xs text-ink-2">
        {l.status === "pending" ? L(`अभी सिर्फ़ ${name(l.by)} के फ़ोन पर — मंज़ूरी के बाद पूरी टीम को`, `For now only on ${name(l.by)}'s phone — the whole team gets it once approved`)
          : l.status === "approved" || !l.status ? L("पूरी टीम के लिए उपलब्ध", "Available to the whole team") : ""}
      </p>
      {l.status !== "revoked" && (
        <div className="mt-3 flex gap-2">
          {owner && l.status === "pending" && (
            <button onClick={() => { s.approve(l.kind, l.phrase); toast(L("मंज़ूर — टीम को मिल जाएगा", "Approved — shared with the team")); }} className="min-h-10 flex-1 rounded-xl bg-leaf px-3 font-semibold text-white">{L("मंज़ूर करें", "Approve")}</button>
          )}
          {(owner || l.by === me?.id) && (
            <button onClick={() => { s.revoke(l.kind, l.phrase); toast(L("हटा दिया — पुराने बिल नहीं बदलेंगे", "Removed — past bills are unchanged"), "warn"); }} className="min-h-10 rounded-xl border border-line px-3 font-semibold text-ink-2">
              {l.status === "pending" ? L("अस्वीकार", "Reject") : L("वापस लें", "Undo")}
            </button>
          )}
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-5 pt-2 lg:max-w-5xl">
      <div className="flex items-center gap-4">
        <Khatu state="idle" size={78} />
        <div>
          <h1 className="text-2xl font-extrabold">{L("कारोबार की याद", "Business memory")}</h1>
          <p className="text-sm text-ink-2">{L("Khatu आपके कारोबार की भाषा याद रखता है — हर सुधार एक बार, पूरी टीम के लिए।", "Khatu remembers how your business talks — correct it once, and the whole team benefits.")}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-card text-center">
        <div className="p-3"><p className="text-2xl font-extrabold num">{approved.length}</p><p className="text-xs text-ink-3">{L("शब्द याद", "Terms known")}</p></div>
        <div className="p-3"><p className={`text-2xl font-extrabold num ${pending.length ? "text-saffron" : ""}`}>{pending.length}</p><p className="text-xs text-ink-3">{L("मंज़ूरी बाकी", "Awaiting approval")}</p></div>
        <div className="p-3"><p className="text-2xl font-extrabold num">{habits.length}</p><p className="text-xs text-ink-3">{L("दुकानों की आदतें", "Shop habits")}</p></div>
      </div>

      {pending.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-bold">{L("मंज़ूरी के लिए", "Waiting for approval")}</h2>
          <ul className="grid gap-3 lg:grid-cols-2">{pending.map((l) => <Term key={l.kind + l.phrase} l={l} />)}</ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-bold">{L("सीखे हुए शब्द", "Learned vocabulary")}</h2>
        {approved.length ? (
          <ul className="grid gap-3 lg:grid-cols-2">{approved.map((l) => <Term key={l.kind + l.phrase} l={l} />)}</ul>
        ) : (
          <Card className="text-sm text-ink-2">
            {L("अभी कुछ नहीं सीखा। बोलिए “Gupta ko 2 box laal wala sabun” — Khatu पूछेगा कौनसा साबुन, आप एक बार बताइए, फिर हमेशा याद।", "Nothing learned yet. Say “Gupta ko 2 box laal wala sabun” — Khatu will ask which soap; tell it once and it remembers for good.")}
          </Card>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold">{L("दुकानों की आदतें", "Shop habits")} <span className="font-normal text-ink-3">· {L("बिलों से अपने-आप", "learned automatically from bills")}</span></h2>
        <ul className="grid gap-2 lg:grid-cols-2">
          {habits.map(({ r, bills, top }) => (
            <li key={r.id} className="rounded-2xl border border-line bg-card px-4 py-3 text-sm">
              <b>{lang === "hi" ? r.nameHi : r.name}</b> <span className="text-ink-3">· {bills} {L("बिल", "bills")}</span>
              <p className="text-ink-2">
                {L("आमतौर पर", "Usually")}: {top.map(([pid, t]) => `${lang === "hi" ? productById[pid]?.nameHi : productById[pid]?.name} ×${Math.round(t.qty / t.n)}`).join(", ")}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-ink-3">{L("जब नाम दो सामान से मिलता है (जैसे पारले-जी 80g या 250g), Khatu इसी आदत से तय करता है — और बताता है क्यों।", "When a name fits two products (e.g. Parle-G 80g vs 250g), Khatu uses this habit to decide — and says why.")}</p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold">{L("पैक साइज़ (कैटलॉग से)", "Pack sizes (from your catalogue)")}</h2>
        <div className="flex flex-wrap gap-2 text-xs">
          {s.products.filter((p) => /^\d+\s*[×x]/.test(p.pack)).slice(0, 14).map((p) => (
            <span key={p.id} className="rounded-full border border-line bg-card px-3 py-1">1 {p.unit} {lang === "hi" ? p.nameHi : p.name} = {p.pack.split(/[×x]/)[0].trim()} {L("पैकेट", "packets")}</span>
          ))}
        </div>
        <p className="mt-1 text-xs text-ink-3">{L("“48 packet Parle-G” बोलें तो Khatu 1 कार्टन समझेगा।", "Say “48 packet Parle-G” and Khatu books 1 carton.")}</p>
      </section>

      {revoked.length > 0 && (
        <section>
          <button onClick={() => setShowHistory(!showHistory)} className="text-sm font-semibold text-ink-2 underline">{showHistory ? L("इतिहास छुपाएँ", "Hide history") : L(`हटाए गए शब्द (${revoked.length})`, `Removed terms (${revoked.length})`)}</button>
          {showHistory && <ul className="mt-2 grid gap-3 lg:grid-cols-2">{revoked.map((l) => <Term key={l.kind + l.phrase} l={l} />)}</ul>}
        </section>
      )}
    </div>
  );
}
