"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Badge, Card, Icon, Sheet, toast } from "@/components/ui";
import { inr, orderTotals, retailerLedger } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { useMaps, useStore } from "@/lib/store";
import type { Payment } from "@/lib/types";

// Delivery staff: today's drops, proof of delivery (signature) and cash collected.
export default function DeliveriesPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const { retailerById } = useMaps();
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"pending" | "out" | "done">("pending");
  const liveOrders = s.orders.filter((o) => !o.voidedAt);
  // urgent bills first, then oldest first
  const byPriority = (a: (typeof s.orders)[number], b: (typeof s.orders)[number]) => Number(!!b.urgent) - Number(!!a.urgent) || a.createdAt - b.createdAt;
  const pending = liveOrders.filter((o) => ["pending", "failed", undefined].includes(o.delivery?.status)).sort(byPriority);
  const out = liveOrders.filter((o) => o.delivery?.status === "out").sort(byPriority);
  const done = liveOrders.filter((o) => o.delivery?.status === "delivered").sort((a, b) => (b.delivery?.at ?? 0) - (a.delivery?.at ?? 0)).slice(0, 30);
  const list = tab === "pending" ? pending : tab === "out" ? out : done;
  const dispatchAll = () => {
    if (!confirm(L(`${pending.length} बिल गाड़ी में लोड करें? स्टॉक गोदाम से घटेगा।`, `Load ${pending.length} bills onto the vehicle? Stock leaves the godown.`))) return;
    pending.forEach((o) => s.setDelivery(o.id, { status: "out" }));
    toast(L(`${pending.length} बिल रवाना`, `${pending.length} bills dispatched`));
    setTab("out");
  };
  const cashToday = s.payments.filter((p) => p.source === "delivery" && p.createdAt >= new Date().setHours(0, 0, 0, 0)).reduce((a, p) => a + p.amount, 0);

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">{L("डिलीवरी", "Deliveries")}</h1>
          <p className="text-sm text-ink-3">{pending.length} {L("बाकी", "pending")} · {L("आज कैश", "cash today")} <b className="num">{inr(cashToday)}</b></p>
        </div>
        <Link href="/order" className="min-h-10 flex items-center gap-1 rounded-full bg-marigold px-3 py-1.5 text-sm font-bold text-white"><Icon name="mic" className="h-4 w-4" />{L("बोलिए", "Speak")}</Link>
      </div>
      <p className="rounded-xl bg-marigold-2 px-3 py-2 text-sm text-saffron">🎤 “Sharma ka maal deliver ho gaya, 3000 cash mila”</p>
      <div className="flex gap-2 text-sm font-semibold">
        {(["pending", "out", "done"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`min-h-10 rounded-full border px-3 py-1 ${tab === t ? "border-ink bg-ink text-white" : "border-line bg-card"}`}>
            {t === "pending" ? `${L("लोड करना है", "To dispatch")} · ${pending.length}` : t === "out" ? `${L("रास्ते में", "Out")} · ${out.length}` : L("हो गई", "Delivered")}
          </button>
        ))}
        {tab === "pending" && pending.length > 0 && <button onClick={dispatchAll} className="ml-auto min-h-10 rounded-full bg-ink px-3 py-1 text-white">🚚 {L("सब लोड करें", "Dispatch all")}</button>}
      </div>
      <ul className="grid overflow-hidden rounded-2xl bg-card ring-1 ring-line lg:grid-cols-2 [&>li]:border-b [&>li]:border-line lg:[&>li:nth-child(odd)]:border-r">
        {list.map((o) => {
          const r = retailerById[o.retailerId];
          return (
            <li key={o.id}>
              <button onClick={() => setOpen(o.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-paper/60">
                <span className={`grid h-10 w-10 place-items-center rounded-full ${o.delivery?.status === "delivered" ? "bg-leaf-2 text-leaf" : o.delivery?.status === "failed" ? "bg-khata-2 text-khata" : "bg-marigold-2 text-saffron"}`}><Icon name={o.delivery?.status === "delivered" ? "check" : "truck"} /></span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{lang === "hi" ? r?.nameHi : r?.name}</b>
                  <span className="text-xs text-ink-3">{o.invoiceNo} · {r?.area} · {o.items.length} {L("आइटम", "items")}</span>
                </span>
                <span className="text-right">
                  <b className="block num">{inr(orderTotals(o).total)}</b>
                  {o.delivery?.status === "failed" && <Badge tone="bad">{L("नहीं हुई", "failed")}</Badge>}
                  {o.urgent && <Badge tone="bad">⚡ {L("जल्दी", "urgent")}</Badge>}
                  {o.delivery?.signature && <Badge tone="ok">✍</Badge>}
                </span>
              </button>
            </li>
          );
        })}
        {!list.length && <Card className="text-center text-ink-3">{L("कुछ नहीं बचा 🎉", "Nothing here 🎉")}</Card>}
      </ul>
      <DeliverySheet orderId={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function DeliverySheet({ orderId, onClose }: { orderId: string | null; onClose: () => void }) {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const { productById, retailerById } = useMaps();
  const [cash, setCash] = useState("");
  const [mode, setMode] = useState<Payment["mode"]>("cash");
  const [sig, setSig] = useState<string | null>(null);
  const o = s.orders.find((x) => x.id === orderId);
  if (!o) return null;
  const r = retailerById[o.retailerId];
  const bal = retailerLedger(r.id, s.orders, s.payments, s.openings).balance;
  const delivered = o.delivery?.status === "delivered";

  const complete = (ok: boolean) => {
    s.setDelivery(o.id, { status: ok ? "delivered" : "failed", cashCollected: Number(cash) || undefined, signature: sig ?? undefined });
    const amt = Number(cash);
    if (ok && amt > 0) s.addPayment(r.id, amt, mode, "delivery", o.invoiceNo, o.id);
    toast(ok ? `✓ ${L("डिलीवर", "Delivered")}${amt ? ` · ${inr(amt)}` : ""}` : L("डिलीवरी नहीं हुई — नोट किया", "Marked as failed"), ok ? "ok" : "warn");
    setCash(""); setSig(null); onClose();
  };

  return (
    <Sheet open={!!orderId} onClose={onClose} title={`${o.invoiceNo} · ${r.name}`}>
      <div className="space-y-3 px-1">
        <ul className="divide-y divide-line text-sm">
          {o.items.map((it, i) => <li key={i} className="flex justify-between py-1.5"><span>{productById[it.productId]?.name}</span><b className="num">{it.qty} {productById[it.productId]?.unit}</b></li>)}
        </ul>
        <p className="flex justify-between text-sm"><span className="text-ink-3">{L("बिल", "Bill")} {inr(orderTotals(o).total)}</span><span className="text-ink-3">{L("कुल बाकी", "Total due")} <b className="text-ink num">{inr(bal)}</b></span></p>
        {delivered ? (
          <div className="rounded-xl bg-leaf-2 p-3 text-sm text-leaf">
            ✓ {L("डिलीवर", "Delivered")} {o.delivery?.at && new Date(o.delivery.at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
            {o.delivery?.cashCollected ? ` · ${inr(o.delivery.cashCollected)}` : ""}
            {o.delivery?.signature && (
              // eslint-disable-next-line @next/next/no-img-element -- data URL signature
              <img src={o.delivery.signature} alt="Signature" className="mt-2 h-20 rounded-lg bg-white" />
            )}
          </div>
        ) : (
          <>
            <div className="flex gap-2">
              <input value={cash} onChange={(e) => setCash(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={L("कैश / UPI मिला ₹", "Collected ₹")} className="min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2.5 font-bold num outline-none focus:border-marigold" />
              {(["cash", "upi"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={`rounded-xl border px-3 text-sm font-semibold ${mode === m ? "border-ink bg-ink text-white" : "border-line"}`}>{m === "cash" ? L("नकद", "Cash") : "UPI"}</button>)}
            </div>
            <SignaturePad onChange={setSig} label={L("दुकानदार के साइन", "Retailer signature")} />
            {o.delivery?.status !== "out" && (
              <button onClick={() => { s.setDelivery(o.id, { status: "out" }); toast(L("गाड़ी में लोड — स्टॉक गोदाम से घटा", "Dispatched — stock left the godown")); onClose(); }} className="min-h-12 w-full rounded-2xl border-2 border-ink font-bold">
                🚚 {L("गाड़ी में लोड करें (रवाना)", "Load & dispatch")}
              </button>
            )}
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => complete(false)} className="rounded-2xl border border-khata/30 py-3 font-bold text-khata">{L("नहीं हुई", "Failed")}</button>
              <button onClick={() => complete(true)} className="col-span-2 rounded-2xl bg-leaf py-3 font-bold text-white">✓ {L("डिलीवर हो गया", "Delivered")}</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

function SignaturePad({ onChange, label }: { onChange: (dataUrl: string | null) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.strokeStyle = "#1d2438";
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * ref.current!.width, ((e.clientY - r.top) / r.height) * ref.current!.height];
  };
  const down = (e: React.PointerEvent) => { drawing.current = true; ref.current!.setPointerCapture(e.pointerId); const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); setEmpty(false); };
  const up = () => { if (!drawing.current) return; drawing.current = false; onChange(ref.current!.toDataURL("image/png")); };
  const clear = () => { ref.current!.getContext("2d")!.clearRect(0, 0, 600, 200); setEmpty(true); onChange(null); };
  return (
    <div>
      <div className="flex justify-between text-xs font-semibold text-ink-3"><span>{label}</span>{!empty && <button onClick={clear}>✕</button>}</div>
      <canvas ref={ref} width={600} height={200} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
        className="mt-1 h-28 w-full touch-none rounded-xl border border-dashed border-line bg-white" aria-label={label} />
    </div>
  );
}
