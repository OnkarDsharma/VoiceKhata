"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { DAY, startOfDay } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { can, useCurrentUser, useStore } from "@/lib/store";

// Phase 1 pilot success measures, computed from real usage on this workspace.
export default function MetricsPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const me = useCurrentUser();
  const [now] = useState(Date.now);

  const m = useMemo(() => {
    const since = startOfDay(now) - 29 * DAY;
    const orders = s.orders.filter((o) => o.createdAt >= since);
    const digital = orders.length;
    const voice = orders.filter((o) => o.source === "voice").length;
    const timed = orders.filter((o) => o.captureMs).map((o) => o.captureMs!).sort((a, b) => a - b);
    const median = timed.length ? timed[Math.floor(timed.length / 2)] : null;
    const under2 = timed.length ? timed.filter((t) => t < 120_000).length / timed.length : null;
    const logs = s.voiceLogs.filter((l) => l.at >= since && !l.kinds.includes("unknown"));
    const accurate = logs.length ? logs.filter((l) => !l.corrected).length / logs.length : null;
    const actors = new Set<string>();
    const activeToday = new Set<string>();
    const today = startOfDay(now);
    for (const o of s.orders) if (o.createdBy) { if (o.createdAt >= now - 7 * DAY) actors.add(o.createdBy); if (o.createdAt >= today) activeToday.add(o.createdBy); }
    for (const v of s.visits) { if (v.at >= now - 7 * DAY) actors.add(v.userId); if (v.at >= today) activeToday.add(v.userId); }
    for (const o of s.orders) if (o.delivery?.userId && (o.delivery.at ?? 0) >= today) activeToday.add(o.delivery.userId);
    const team = s.users.filter((u) => u.active).length;
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = today - (13 - i) * DAY;
      const list = s.orders.filter((o) => o.createdAt >= d && o.createdAt < d + DAY);
      return { d, total: list.length, voice: list.filter((o) => o.source === "voice").length };
    });
    return { digital, voice, median, under2, accurate, logs: logs.length, team, activeToday: activeToday.size, actors: actors.size, days, learned: s.learned.length };
  }, [s, now]);

  if (!can(me?.role, "metrics")) return <Card className="mt-4">{L("सिर्फ़ मालिक के लिए", "Owner only")}</Card>;
  const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);
  const max = Math.max(1, ...m.days.map((d) => d.total));

  const rows = [
    { label: L("आवाज़ से ऑर्डर", "Orders captured by voice"), value: pct(m.digital ? m.voice / m.digital : null), target: "> 90%", ok: m.digital ? m.voice / m.digital >= 0.9 : null, sub: `${m.voice}/${m.digital}` },
    { label: L("बोलने से बिल तक (median)", "Speak → invoice (median)"), value: m.median ? `${Math.round(m.median / 1000)}s` : "—", target: "< 2 min", ok: m.median ? m.median < 120_000 : null, sub: `${pct(m.under2)} ${L("2 मिनट के अंदर", "under 2 min")}` },
    { label: L("बिना सुधार के सही", "Voice accuracy (no correction)"), value: pct(m.accurate), target: "> 85%", ok: m.accurate == null ? null : m.accurate >= 0.85, sub: `${m.logs} ${L("बार बोला", "utterances")} · ${m.learned} ${L("शब्द सीखे", "words learned")}` },
    { label: L("आज सक्रिय टीम", "Team active today"), value: `${m.activeToday}/${m.team}`, target: "60%", ok: m.team ? m.activeToday / m.team >= 0.6 : null, sub: `${m.actors} ${L("इस हफ़्ते", "this week")}` },
  ];

  return (
    <div className="space-y-4 pt-2 lg:max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold">{L("पायलट मीट्रिक्स", "Pilot metrics")}</h1>
        <p className="text-sm text-ink-3">{L("पिछले 30 दिन · Phase 1 के लक्ष्य", "Last 30 days · Phase 1 success targets")}</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map((r) => (
          <Card key={r.label} className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-ink-2">{r.label}</p>
              <p className="text-xs text-ink-3">{r.sub}</p>
            </div>
            <div className="text-right">
              <p className={`text-2xl font-extrabold num ${r.ok == null ? "" : r.ok ? "text-leaf" : "text-saffron"}`}>{r.value}</p>
              <p className="text-[11px] text-ink-3">{L("लक्ष्य", "target")} {r.target}</p>
            </div>
          </Card>
        ))}
      </div>
      <Card>
        <p className="mb-3 text-sm font-bold">{L("रोज़ के ऑर्डर — आवाज़ बनाम बाकी", "Daily orders — voice vs other")}</p>
        <div className="flex h-28 items-end gap-1">
          {m.days.map((d) => (
            <div key={d.d} className="flex flex-1 flex-col justify-end" title={`${d.voice}/${d.total}`} style={{ height: "100%" }}>
              <div className="w-full rounded-t-sm bg-line" style={{ height: `${((d.total - d.voice) / max) * 100}%` }} />
              <div className="w-full bg-marigold" style={{ height: `${(d.voice / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-2 flex gap-4 text-xs text-ink-3"><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-marigold" />{L("आवाज़", "Voice")}</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-line" />{L("बाकी", "Other")}</span></div>
      </Card>
    </div>
  );
}
