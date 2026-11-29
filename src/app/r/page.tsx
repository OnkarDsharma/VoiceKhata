"use client";

import { Icon } from "@/components/ui";
import { UpiQr } from "@/components/UpiQr";
import { inr } from "@/lib/domain";
import { decodePayload } from "@/lib/share";
import { useHash } from "@/lib/useHash";
import { speak } from "@/lib/voice";

// The retailer's side: opened from the WhatsApp link on Sharma ji's phone.
// Everything needed is inside the URL hash, so it works on any device without login.
export default function RetailerView() {
  const hash = useHash();
  const p = hash ? decodePayload(hash) : null;

  if (!p)
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <p className="font-display text-3xl text-saffron">VoiceKhata</p>
        <p className="mt-4 text-ink-2">{hash ? "Link invalid — ask your distributor to resend the bill." : "Open a bill link shared on WhatsApp."}</p>
      </main>
    );

  const upi = `upi://pay?${new URLSearchParams({ pa: p.u, pn: p.d, am: p.b.toFixed(2), cu: "INR", tn: p.n }).toString()}`;
  const upiBill = `upi://pay?${new URLSearchParams({ pa: p.u, pn: p.d, am: p.g.toFixed(2), cu: "INR", tn: p.n }).toString()}`;
  const say = () => speak(`${p.rh} जी, ${p.d} का आपका कुल ${Math.round(p.b)} रुपये बाकी है। इस बिल का ${Math.round(p.g)} रुपये।`, "hi");

  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-4 px-4 py-5">
      <header className="flex items-center justify-between">
        <span className="font-display text-2xl text-saffron">VoiceKhata</span>
        <span className="text-xs text-ink-3">{new Date(p.t).toLocaleDateString("en-IN")}</span>
      </header>

      <section className="rounded-3xl bg-ink p-5 text-white shadow-xl">
        <p className="text-sm opacity-70">{p.d} → {p.r}</p>
        <p className="mt-3 text-sm opacity-80">कुल बाकी · Total due</p>
        <p className="text-4xl font-extrabold num">{inr(p.b)}</p>
        <button onClick={say} className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 font-semibold">
          <Icon name="speaker" className="h-5 w-5" /> कितना बाकी? सुनिए
        </button>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h1 className="font-bold">Bill {p.n}</h1>
          <span className="text-lg font-extrabold num">{inr(p.g)}</span>
        </div>
        <ul className="divide-y divide-line text-sm">
          {p.i.map(([name, qty, unit, amt], i) => (
            <li key={i} className="flex justify-between gap-3 py-2"><span>{name} <span className="text-ink-3">× {qty} {unit}</span></span><span className="num">{inr(amt, 2)}</span></li>
          ))}
        </ul>
        <p className="mt-2 text-right text-xs text-ink-3">GST included: {inr(p.x, 2)}</p>
      </section>

      <section className="grid grid-cols-2 gap-2">
        <a href={upiBill} className="rounded-2xl bg-leaf py-3.5 text-center font-bold text-white">Pay bill {inr(p.g)}</a>
        <a href={upi} className="rounded-2xl border-2 border-leaf py-3.5 text-center font-bold text-leaf">Pay all {inr(p.b)}</a>
      </section>
      <section className="flex items-center gap-4 rounded-2xl border border-line bg-card p-4">
        <UpiQr link={upiBill} size={110} />
        <div className="text-sm">
          <p className="font-bold">Scan with any UPI app</p>
          <p className="font-mono text-ink-2">{p.u}</p>
          <p className="mt-2 text-xs text-ink-3">GPay · PhonePe · Paytm · BHIM</p>
        </div>
      </section>
      <p className="rounded-2xl bg-marigold-2 p-3 text-center text-sm text-saffron">
        🎤 जल्द आ रहा है: WhatsApp पर voice note भेजकर ऑर्डर कीजिए
      </p>
    </main>
  );
}
