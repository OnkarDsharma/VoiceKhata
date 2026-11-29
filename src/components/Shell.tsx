"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { Icon, Toaster } from "./ui";

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { t, lang } = useT();
  const setLang = useStore((s) => s.setLang);
  const name = useStore((s) => s.distributor.name);
  const tabs = [
    { href: "/", icon: "home", label: t("home") },
    { href: "/orders", icon: "print", label: lang === "hi" ? "बिल" : "Bills" },
    { href: "/order", icon: "mic", label: t("speak"), primary: true },
    { href: "/dues", icon: "book", label: t("dues") },
    { href: "/stock", icon: "box", label: t("stock") },
  ];
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <Toaster />
      <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-paper/90 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="font-display text-2xl leading-none text-saffron">VoiceKhata</span>
          <span className="truncate text-xs font-medium text-ink-3">{name}</span>
        </Link>
        <div className="flex rounded-full border border-line bg-card p-0.5 text-xs font-bold" role="group" aria-label="Language">
          {(["hi", "en"] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              className={`rounded-full px-3 py-1 ${lang === l ? "bg-ink text-white" : "text-ink-2"}`}
            >
              {l === "hi" ? "हिं" : "EN"}
            </button>
          ))}
        </div>
      </header>
      <main className="flex-1 px-4 pb-28">{children}</main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="grid grid-cols-5">
          {tabs.map((tab) => {
            const active = tab.href === "/" ? path === "/" : path === tab.href || (tab.href === "/orders" && path.startsWith("/invoice"));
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
