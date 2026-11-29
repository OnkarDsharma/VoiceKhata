"use client";

import { useMemo, useState } from "react";
import { Khatu } from "@/components/Khatu";
import { Badge, Card, toast } from "@/components/ui";
import { inr, live } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { can, useCurrentUser, useMaps, useStore } from "@/lib/store";
import type { LearnedAlias, ShopRate } from "@/lib/types";

const fmt = (t?: number) => (t ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const MEANINGS = ["credit", "cash", "upi", "urgent"] as const;
const MEANING_LABEL: Record<string, { hi: string; en: string }> = {
  credit: { hi: "उधार खाते में", en: "On credit (khata)" },
  cash: { hi: "नकद सौदा — अभी भुगतान", en: "Cash sale — paid now" },
  upi: { hi: "UPI से भुगतान (जाँच बाकी)", en: "Paid by UPI (to verify)" },
  urgent: { hi: "जल्दी डिलीवरी", en: "Urgent delivery" },
};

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
  const name = (id?: string) => s.users.find((u) => u.id === id)?.name ?? (id === "u-owner" ? "Owner" : "—");
  const pn = (id: string) => (lang === "hi" ? productById[id]?.nameHi : productById[id]?.name) ?? id;
  const rn = (id: string) => (lang === "hi" ? retailerById[id]?.nameHi : retailerById[id]?.name) ?? id;

  const target = (l: LearnedAlias) =>
    l.kind === "product" ? pn(l.targetId)
      : l.kind === "retailer" ? rn(l.targetId)
        : l.kind === "unit" ? L(`1 ${l.spoken ?? l.phrase} = ${l.value} पैकेट${l.targetId !== "*" ? ` (${pn(l.targetId)})` : " (हर सामान)"}`, `1 ${l.spoken ?? l.phrase} = ${l.value} packets${l.targetId !== "*" ? ` (${pn(l.targetId)})` : " (any product)"}`)
          : MEANING_LABEL[l.targetId]?.[lang] ?? l.targetId;

  const byKind = (k: LearnedAlias["kind"][]) => s.learned.filter((l) => k.includes(l.kind));
  const pending = s.learned.filter((l) => l.status === "pending");
  const vocab = byKind(["product", "retailer"]).filter((l) => (l.status ?? "approved") === "approved");
  const units = byKind(["unit"]).filter((l) => l.status !== "revoked");
  const phrases = byKind(["phrase"]).filter((l) => l.status !== "revoked");
  const revoked = s.learned.filter((l) => l.status === "revoked");
  const rates = s.rates.filter((r) => r.status !== "revoked");

  const habits = useMemo(() => s.retailers.map((r) => {
    const bills = live(s.orders).filter((o) => o.retailerId === r.id);
    const tally = new Map<string, { n: number; qty: number }>();
    for (const o of bills) for (const it of o.items) {
      const t = tally.get(it.productId) ?? { n: 0, qty: 0 };
      tally.set(it.productId, { n: t.n + 1, qty: t.qty + it.qty });
    }
    return { r, bills: bills.length, top: [...tally.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2) };
  }).filter((h) => h.bills >= 3).sort((a, b) => b.bills - a.bills).slice(0, 8), [s.retailers, s.orders]);

  const status = (st?: string) =>
    st === "pending" ? <Badge tone="warn">{L("मंज़ूरी बाकी", "Awaiting approval")}</Badge>
      : st === "revoked" ? <Badge tone="bad">{L("हटाया", "Removed")}</Badge>
        : <Badge tone="ok">{L("मंज़ूर", "Approved")}</Badge>;

  const term = (l: LearnedAlias) => (
    <li key={l.kind + l.phrase} className="px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">“{l.spoken ?? l.phrase}” <span className="font-normal text-ink-3">→</span> {target(l)}</p>
          <p className="mt-0.5 text-xs text-ink-3">
            {l.at ? <>{L("सिखाया", "Taught by")} {name(l.by)} · {fmt(l.at)}</> : L("शुरुआती शब्द", "Built-in")}
            {l.reviewedBy && l.status !== "pending" && l.at > 0 && <> · {l.status === "revoked" ? L("हटाया", "removed by") : L("मंज़ूर", "approved by")} {name(l.reviewedBy)}</>}
          </p>
          {l.example && <p className="truncate text-xs italic text-ink-3">“{l.example}”</p>}
          {l.status === "pending" && <p className="text-xs text-ink-2">{L(`अभी सिर्फ़ ${name(l.by)} के फ़ोन पर — मंज़ूरी के बाद पूरी टीम को`, `Only on ${name(l.by)}'s phone until approved`)}</p>}
        </div>
        {status(l.status)}
      </div>
      {l.status !== "revoked" && (
        <div className="mt-2 flex gap-2">
          {owner && l.status === "pending" && (
            <button onClick={() => { s.approve(l.kind, l.phrase); toast(L("मंज़ूर — टीम को मिल जाएगा", "Approved — shared with the team")); }} className="min-h-10 rounded-xl bg-leaf px-4 text-sm font-semibold text-white">{L("मंज़ूर करें", "Approve")}</button>
          )}
          {(owner || l.by === me?.id) && (
            <button onClick={() => { s.revoke(l.kind, l.phrase); toast(L("हटा दिया — पुराने बिल नहीं बदलेंगे", "Removed — past bills are unchanged"), "warn"); }} className="min-h-10 rounded-xl px-3 text-sm font-semibold text-ink-2 ring-1 ring-line">
              {l.status === "pending" ? L("अस्वीकार", "Reject") : L("वापस लें", "Undo")}
            </button>
          )}
        </div>
      )}
    </li>
  );

  const rateRow = (x: ShopRate) => {
    const p = productById[x.productId];
    return (
      <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">{rn(x.retailerId)} · {pn(x.productId)}</p>
          <p className="text-xs text-ink-3">
            <b className="text-ink num">{inr(x.price)}</b>/{p?.unit} ({L("कैटलॉग", "list")} {inr(p?.price ?? 0)}) · {name(x.by)} · {fmt(x.at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status(x.status)}
          {owner && x.status === "pending" && <button onClick={() => { s.approveRate(x.id); toast(L("रेट मंज़ूर", "Rate approved")); }} className="min-h-10 rounded-xl bg-leaf px-3 text-sm font-semibold text-white">{L("मंज़ूर", "Approve")}</button>}
          {(owner || x.by === me?.id) && <button onClick={() => { s.revokeRate(x.id); toast(L("रेट हटाया", "Rate removed"), "warn"); }} className="min-h-10 rounded-xl px-3 text-sm font-semibold text-ink-2 ring-1 ring-line">{x.status === "pending" ? L("अस्वीकार", "Reject") : L("हटाएँ", "Remove")}</button>}
        </div>
      </li>
    );
  };


  return (
    <div className="space-y-7 pt-2 lg:max-w-4xl">
      <div className="flex items-center gap-4">
        <Khatu state="idle" size={78} />
        <div>
          <h1 className="text-2xl font-bold">{L("कारोबार की याद", "Business memory")}</h1>
          <p className="text-sm text-ink-2">{L("Khatu आपके कारोबार की भाषा, इकाइयाँ और रेट याद रखता है — एक बार सिखाइए, पूरी टीम के लिए।", "Khatu remembers your business's words, units and rates — teach once, the whole team benefits.")}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-2xl bg-card text-center ring-1 ring-line sm:grid-cols-4 sm:divide-y-0">
        {[
          [vocab.length, L("शब्द", "Terms")], [units.length, L("इकाइयाँ", "Units")], [rates.filter((x) => x.status === "approved").length, L("दुकान रेट", "Shop rates")], [pending.length + rates.filter((x) => x.status === "pending").length, L("मंज़ूरी बाकी", "To approve")],
        ].map(([n, label], i) => (
          <div key={i} className="p-3"><p className={`text-2xl font-bold num ${i === 3 && Number(n) > 0 ? "text-saffron" : ""}`}>{n}</p><p className="text-xs text-ink-3">{label}</p></div>
        ))}
      </div>

      {(pending.length > 0 || rates.some((x) => x.status === "pending")) && (
        <section>
          <H t={L("मंज़ूरी के लिए", "Waiting for approval")} />
          <List>
            {pending.map((l) => term(l))}
            {rates.filter((x) => x.status === "pending").map((x) => rateRow(x))}
          </List>
        </section>
      )}

      <section>
        <H t={L("सीखे हुए नाम", "Learned names")} sub={L("सामान और दुकानें", "products and shops")} />
        {vocab.length ? <List>{vocab.map((l) => term(l))}</List> : (
          <Card className="text-sm text-ink-2">{L("अभी कुछ नहीं। बोलिए “Gupta ko 2 box laal wala sabun” — Khatu पूछेगा कौनसा साबुन; एक बार बताइए, फिर हमेशा याद।", "Nothing yet. Say “Gupta ko 2 box laal wala sabun” — Khatu asks which soap; tell it once and it remembers.")}</Card>
        )}
      </section>

      <section>
        <H t={L("अपनी इकाइयाँ", "Your units")} sub={L("बंडल, लड़ी, पुड़ा…", "bandal, ladi, puda…")} />
        {units.length > 0 && <List>{units.map((l) => term(l))}</List>}
        <AddUnit />
      </section>

      <section>
        <H t={L("कारोबार के वाक्य", "Business expressions")} sub={L("जैसे “khata mein daal do”", "like “khata mein daal do”")} />
        {phrases.length > 0 && <List>{phrases.map((l) => term(l))}</List>}
        <AddPhrase />
      </section>

      <section>
        <H t={L("दुकानों के तय रेट", "Shop rates")} sub={L("बिल पर अपने-आप लगते हैं", "applied to bills automatically")} />
        {rates.filter((x) => x.status === "approved").length > 0 && <List>{rates.filter((x) => x.status === "approved").map((x) => rateRow(x))}</List>}
        <AddRate />
      </section>

      <section>
        <H t={L("दुकानों की आदतें", "Shop habits")} sub={L("बिलों से अपने-आप", "learned from bills")} />
        <List>
          {habits.map(({ r, bills, top }) => (
            <li key={r.id} className="px-4 py-3 text-sm">
              <b>{lang === "hi" ? r.nameHi : r.name}</b> <span className="text-ink-3">· {bills} {L("बिल", "bills")}</span>
              <p className="text-ink-2">{L("आमतौर पर", "Usually")}: {top.map(([pid, t]) => `${pn(pid)} ×${Math.round(t.qty / t.n)}`).join(", ")}</p>
            </li>
          ))}
        </List>
        <p className="mt-1.5 text-xs text-ink-3">{L("जब नाम दो सामान से मिलता है, Khatu इसी आदत से तय करता है — और बताता है क्यों।", "When a name fits two products, Khatu uses this habit to decide — and says why.")}</p>
      </section>

      {revoked.length > 0 && (
        <section>
          <button onClick={() => setShowHistory(!showHistory)} className="min-h-10 text-sm font-semibold text-ink-2 underline">{showHistory ? L("इतिहास छुपाएँ", "Hide history") : L(`हटाए गए (${revoked.length})`, `Removed items (${revoked.length})`)}</button>
          {showHistory && <div className="mt-2"><List>{revoked.map((l) => term(l))}</List></div>}
        </section>
      )}
    </div>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-line">{children}</ul>;
}
function H({ t, sub }: { t: string; sub?: string }) {
  return <h2 className="mb-2 text-[17px] font-bold">{t}{sub && <span className="ml-2 text-sm font-normal text-ink-3">{sub}</span>}</h2>;
}

const inputCls = "h-11 rounded-xl border border-line bg-card px-3 outline-none focus:border-marigold";

function AddUnit() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const [word, setWord] = useState("");
  const [n, setN] = useState("");
  const [pid, setPid] = useState("*");
  const save = () => {
    if (!word.trim() || !Number(n)) return;
    const e = s.learn("unit", word.trim().toLowerCase(), pid, undefined, Number(n));
    toast(e?.status === "pending" ? L("मंज़ूरी के लिए भेजा", "Sent for approval") : L(`याद रखा: 1 ${word} = ${n} पैकेट`, `Saved: 1 ${word} = ${n} packets`), "learn");
    setWord(""); setN("");
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <span>1</span>
      <input value={word} onChange={(e) => setWord(e.target.value)} placeholder={L("शब्द (बंडल)", "word (bandal)")} className={`${inputCls} w-32`} />
      <span>=</span>
      <input value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="12" className={`${inputCls} w-20 num`} />
      <span>{L("पैकेट", "packets")}</span>
      <select value={pid} onChange={(e) => setPid(e.target.value)} className={`${inputCls} max-w-48`}>
        <option value="*">{L("हर सामान", "any product")}</option>
        {s.products.map((p) => <option key={p.id} value={p.id}>{lang === "hi" ? p.nameHi : p.name}</option>)}
      </select>
      <button onClick={save} className="h-11 rounded-xl bg-ink px-4 font-semibold text-white">{L("सिखाएँ", "Teach")}</button>
    </div>
  );
}

function AddPhrase() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const [text, setText] = useState("");
  const [meaning, setMeaning] = useState<(typeof MEANINGS)[number]>("credit");
  const save = () => {
    if (text.trim().split(" ").length < 2) { toast(L("कम से कम दो शब्द लिखिए", "Use at least two words"), "warn"); return; }
    const e = s.learn("phrase", text.trim().toLowerCase(), meaning);
    toast(e?.status === "pending" ? L("मंज़ूरी के लिए भेजा", "Sent for approval") : L("याद रखा", "Saved"), "learn");
    setText("");
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={L("जैसे: baad mein de denge", "e.g. baad mein de denge")} className={`${inputCls} min-w-56 flex-1`} />
      <span>=</span>
      <select value={meaning} onChange={(e) => setMeaning(e.target.value as (typeof MEANINGS)[number])} className={inputCls}>
        {MEANINGS.map((m) => <option key={m} value={m}>{MEANING_LABEL[m][lang]}</option>)}
      </select>
      <button onClick={save} className="h-11 rounded-xl bg-ink px-4 font-semibold text-white">{L("सिखाएँ", "Teach")}</button>
    </div>
  );
}

function AddRate() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const [rid, setRid] = useState("");
  const [pid, setPid] = useState("");
  const [price, setPrice] = useState("");
  const p = s.products.find((x) => x.id === pid);
  const save = () => {
    if (!rid || !pid || !Number(price)) return;
    const r = s.setRate(rid, pid, Number(price));
    toast(r.status === "pending" ? L("रेट मंज़ूरी के लिए भेजा", "Rate sent for approval") : L("रेट याद रखा", "Rate saved"), "learn");
    setPrice("");
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <select value={rid} onChange={(e) => setRid(e.target.value)} className={`${inputCls} max-w-52`}>
        <option value="">{L("दुकान", "Shop")}</option>
        {s.retailers.map((r) => <option key={r.id} value={r.id}>{lang === "hi" ? r.nameHi : r.name}</option>)}
      </select>
      <select value={pid} onChange={(e) => setPid(e.target.value)} className={`${inputCls} max-w-52`}>
        <option value="">{L("सामान", "Product")}</option>
        {s.products.map((x) => <option key={x.id} value={x.id}>{lang === "hi" ? x.nameHi : x.name}</option>)}
      </select>
      <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder={p ? `₹${p.price}` : "₹"} className={`${inputCls} w-24 num`} />
      <button onClick={save} className="h-11 rounded-xl bg-ink px-4 font-semibold text-white">{L("सेव", "Save")}</button>
    </div>
  );
}
