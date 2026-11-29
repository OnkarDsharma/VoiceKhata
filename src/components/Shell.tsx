"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { can, useCurrentUser, useStore } from "@/lib/store";
import { useOnline } from "@/lib/sync";
import { Icon, Toaster } from "./ui";

type Tab = { href: string; icon: string; label: string; primary?: boolean; match?: string[] };

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { t, lang } = useT();
  const setLang = useStore((s) => s.setLang);
  const name = useStore((s) => s.distributor.name);
  const user = useCurrentUser();
  const online = useOnline();
  const workspace = useStore((s) => s.workspace);
  const sync = useStore((s) => s.sync);
  const role = user?.role ?? "owner";
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);

  const mic: Tab = { href: "/order", icon: "mic", label: t("speak"), primary: true };
  const more: Tab = { href: "/more", icon: "gear", label: L("और", "More"), match: ["/more", "/import", "/team", "/metrics", "/stock", "/mascot", "/memory", "/activity"] };
  const tabs: Tab[] =
    role === "salesman"
      ? [{ href: "/visits", icon: "map", label: L("बीट", "Beat") }, { href: "/orders", icon: "print", label: L("बिल", "Bills"), match: ["/orders", "/invoice"] }, mic, { href: "/dues", icon: "book", label: t("dues") }, more]
      : role === "delivery"
        ? [{ href: "/deliveries", icon: "truck", label: L("डिलीवरी", "Deliver") }, { href: "/orders", icon: "print", label: L("बिल", "Bills"), match: ["/orders", "/invoice"] }, mic, { href: "/dues", icon: "book", label: t("dues") }, more]
        : [{ href: "/", icon: "home", label: t("home") }, { href: "/orders", icon: "print", label: L("बिल", "Bills"), match: ["/orders", "/invoice"] }, mic, { href: "/dues", icon: "book", label: t("dues") }, more];

  // Desktop sidebar: every destination at once (no "More" hop needed on a big screen)
  const side: Tab[] = [
    ...tabs.filter((x) => !x.primary && x.href !== "/more"),
    ...(role !== "delivery" && !tabs.some((x) => x.href === "/visits") ? [{ href: "/visits", icon: "map", label: L("बीट", "Beat") }] : []),
    ...(role !== "salesman" && !tabs.some((x) => x.href === "/deliveries") ? [{ href: "/deliveries", icon: "truck", label: L("डिलीवरी", "Deliveries") }] : []),
    { href: "/stock", icon: "box", label: t("stock") },
    ...(can(role, "import") ? [{ href: "/import", icon: "upload", label: L("इम्पोर्ट", "Import") }] : []),
    ...(can(role, "team") ? [{ href: "/team", icon: "users", label: L("टीम", "Team") }] : []),
    { href: "/memory", icon: "bulb", label: L("कारोबार की याद", "Business memory") },
    ...(can(role, "metrics") ? [{ href: "/metrics", icon: "chart", label: L("मीट्रिक्स", "Metrics") }] : []),
    ...(can(role, "metrics") ? [{ href: "/activity", icon: "book", label: L("गतिविधि", "Activity log") }] : []),
    { href: "/more", icon: "gear", label: L("सेटिंग्स", "Settings") },
  ];
  const isActive = (tab: Tab) => (tab.href === "/" ? path === "/" : (tab.match && tab.href !== "/more" ? tab.match : [tab.href]).some((m) => path === m || path.startsWith(m + "/")));

  const syncDot = !online ? "bg-khata" : workspace ? (sync.lastError ? "bg-marigold" : "bg-leaf") : "bg-ink-3";
  const syncTitle = !online ? L("ऑफ़लाइन — ऑर्डर फ़ोन में सेव हो रहे हैं", "Offline — orders are saved on this phone")
    : workspace ? (sync.lastError ? `Sync: ${sync.lastError}` : L("क्लाउड सिंक चालू", "Cloud sync on")) : L("सिर्फ़ इस फ़ोन पर", "This device only");

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col lg:max-w-7xl lg:flex-row">
      <Toaster />
      {/* ---------- desktop sidebar ---------- */}
      <aside className="no-print sticky top-0 hidden h-dvh w-62 shrink-0 flex-col border-r border-line px-3.5 py-6 lg:flex">
        <Link href="/" className="px-2">
          <span className="block font-display text-3xl leading-none text-saffron">VoiceKhata</span>
          <span className="mt-1 block truncate text-xs font-medium text-ink-3">{name}</span>
        </Link>
        <Link href="/order" className={`mt-6 flex items-center gap-3 rounded-2xl px-4 py-3 font-bold text-white shadow-md ${path === "/order" ? "bg-saffron" : "bg-marigold hover:bg-saffron"}`}>
          <Icon name="mic" className="h-6 w-6" />
          <span>{t("speak")} <span className="block text-xs font-medium opacity-80">{L("ऑर्डर · पेमेंट · सवाल", "Orders · payments · questions")}</span></span>
        </Link>
        <nav className="mt-4 flex-1 overflow-y-auto" aria-label="Main">
          <ul className="space-y-0.5">
            {side.map((tab) => (
              <li key={tab.href}>
                <Link href={tab.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${isActive(tab) ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:bg-card/60"}`}>
                  <Icon name={tab.icon} className="h-5 w-5" />{tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-3 border-t border-line pt-4">
          <Link href="/more" className="min-h-10 flex items-center gap-2 rounded-xl px-2 py-1 text-sm" title={syncTitle}>
            <span className="relative grid h-8 w-8 place-items-center rounded-full bg-marigold-2 font-bold text-saffron">
              {user?.name[0] ?? "?"}
              <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-paper ${syncDot}`} />
            </span>
            <span className="min-w-0"><b className="block truncate">{user?.name}</b><span className="block truncate text-xs text-ink-3">{syncTitle}</span></span>
          </Link>
          <div className="flex rounded-full border border-line bg-card p-0.5 text-xs font-bold" role="group" aria-label="Language">
            {(["hi", "en"] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={`flex-1 rounded-full py-1 ${lang === l ? "bg-ink text-white" : "text-ink-2"}`}>
                {l === "hi" ? "हिंदी" : "English"}
              </button>
            ))}
          </div>
        </div>
      </aside>
      <header className="no-print sticky top-0 z-30 flex lg:hidden items-center justify-between gap-2 bg-paper/90 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur">
        <Link href="/" className="flex min-w-0 items-baseline gap-2">
          <span className="font-display text-2xl leading-none text-saffron">VoiceKhata</span>
          <span className="truncate text-xs font-medium text-ink-3">{name}</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/more" className="flex items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pl-0.5 pr-2 text-xs font-bold" title={syncTitle}>
            <span className="relative grid h-6 w-6 place-items-center rounded-full bg-marigold-2 text-saffron">
              {user?.name[0] ?? "?"}
              <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-card ${syncDot}`} />
            </span>
            {!online && <span className="text-khata">{L("ऑफ़लाइन", "Offline")}</span>}
          </Link>
          <div className="flex rounded-full border border-line bg-card p-0.5 text-xs font-bold" role="group" aria-label="Language">
            {(["hi", "en"] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={`rounded-full px-2.5 py-1 ${lang === l ? "bg-ink text-white" : "text-ink-2"}`}>
                {l === "hi" ? "हिं" : "EN"}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main className="min-w-0 flex-1 px-4 pb-28 lg:px-10 lg:pb-10 lg:pt-6">{children}</main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t lg:hidden border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="grid grid-cols-5">
          {tabs.map((tab) => {
            const active = tab.href === "/" ? path === "/" : (tab.match ?? [tab.href]).some((m) => path === m || path.startsWith(m + "/"));
            if (tab.primary)
              return (
                <li key={tab.href} className="flex justify-center">
                  <Link href={tab.href} className="-mt-5 flex flex-col items-center gap-0.5" aria-label={tab.label}>
                    <span className={`grid h-14 w-14 place-items-center rounded-full text-white shadow-lg ring-4 ring-paper ${active ? "bg-saffron" : "bg-marigold"}`}>
                      <Icon name="mic" className="h-7 w-7" />
                    </span>
                    <span className="text-[11px] font-bold text-saffron">{tab.label}</span>
                  </Link>
                </li>
              );
            return (
              <li key={tab.href}>
                <Link href={tab.href} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${active ? "text-ink" : "text-ink-3"}`}>
                  <Icon name={tab.icon} className="h-6 w-6" />
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
