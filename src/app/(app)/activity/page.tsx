"use client";

import { useState } from "react";
import { Card } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { AuditEvent } from "@/lib/types";

const GROUPS: Record<string, AuditEvent["type"][]> = {
  all: [],
  money: ["payment.create", "payment.verify", "payment.void"],
  bills: ["order.create", "order.void", "order.share"],
  field: ["delivery.update", "visit.create"],
  stock: ["stock.count", "import"],
  memory: ["memory.learn", "memory.approve", "memory.revoke"],
};
const ICON: Record<string, string> = { order: "🧾", payment: "₹", delivery: "🚚", visit: "📍", stock: "📦", memory: "🧠", import: "⬆" };

// Append-only audit trail: every bill, payment, delivery, count and memory change —
// who did it, when, and from where (voice, manual, gateway, sync).
export default function ActivityPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const [g, setG] = useState("all");
  const name = (id?: string) => s.users.find((u) => u.id === id)?.name ?? "—";
  const list = [...s.events].filter((e) => g === "all" || GROUPS[g].includes(e.type)).sort((a, b) => b.at - a.at).slice(0, 300);
  const label: Record<string, string> = { all: L("सब", "All"), money: L("पैसा", "Money"), bills: L("बिल", "Bills"), field: L("फ़ील्ड", "Field"), stock: L("स्टॉक", "Stock"), memory: L("याद", "Memory") };

  return (
    <div className="space-y-4 pt-2 lg:max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold">{L("गतिविधि का रिकॉर्ड", "Activity log")}</h1>
        <p className="text-sm text-ink-2">{L("हर एंट्री हमेशा रहती है। सुधार नई एंट्री से होता है — कुछ मिटाया नहीं जाता।", "Every entry is permanent. Corrections are new entries — nothing is deleted or overwritten.")}</p>
      </div>
      <div className="flex flex-wrap gap-2 text-sm font-semibold">
        {Object.keys(GROUPS).map((k) => (
          <button key={k} onClick={() => setG(k)} className={`min-h-9 rounded-full border px-3 py-1 ${g === k ? "border-ink bg-ink text-white" : "border-line bg-card"}`}>{label[k]}</button>
        ))}
      </div>
      {list.length ? (
        <ol className="divide-y divide-line rounded-2xl border border-line bg-card">
          {list.map((e) => (
            <li key={e.id} className="flex items-start gap-3 px-4 py-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper text-sm">{ICON[e.type.split(".")[0]] ?? "•"}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{e.summary}</span>
                <span className="block text-xs text-ink-3">
                  {name(e.by)} · {new Date(e.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  {e.source && <> · {e.source === "voice" ? "🎤 voice" : e.source}</>}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <Card className="text-sm text-ink-2">{L("अभी कोई गतिविधि नहीं। ऑर्डर, पेमेंट या डिलीवरी दर्ज होते ही यहाँ दिखेगी।", "No activity yet. Orders, payments and deliveries appear here as they're recorded.")}</Card>
      )}
    </div>
  );
}
