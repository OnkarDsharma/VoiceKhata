"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Khatu } from "@/components/Khatu";
import { Card, Icon, toast } from "@/components/ui";
import { inr } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { detect, FIELDS, readFile, readPhoto, template, toProducts, toRetailers, type Grid, type Kind } from "@/lib/importer";
import { can, useCurrentUser, useStore } from "@/lib/store";

export default function ImportPage() {
  const { lang } = useT();
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);
  const s = useStore();
  const user = useCurrentUser();
  const [kind, setKind] = useState<Kind>("products");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [map, setMap] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const first = typeof window !== "undefined" && window.location.search.includes("first=1");

  if (!can(user?.role, "import")) return <Card className="mt-4">{L("सिर्फ़ मालिक इम्पोर्ट कर सकते हैं।", "Only the owner can import data.")}</Card>;

  const load = (g: Grid) => {
    const d = detect(g, kind);
    setGrid(g); setHeaderRow(d.headerRow); setMap(d.mapping);
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy(L("फ़ाइल पढ़ रहे हैं…", "Reading file…"));
    try { load(await readFile(f)); } catch (e) { toast(`${e instanceof Error ? e.message : e}`, "warn"); } finally { setBusy(null); }
  };
  const onPhoto = async (f?: File) => {
    if (!f) return;
    setBusy(L("फ़ोटो से अक्षर पढ़ रहे हैं… (पहली बार ~1 मिनट)", "Reading the photo… (first time ~1 min)"));
    try { load(await readPhoto(f, (p) => setBusy(`OCR ${Math.round(p * 100)}%`))); } catch (e) { toast(`OCR: ${e instanceof Error ? e.message : e}`, "warn"); } finally { setBusy(null); }
  };

  const parsed = grid ? (kind === "products" ? toProducts(grid, headerRow, map) : toRetailers(grid, headerRow, map)) : [];
  const missing = FIELDS[kind].filter((f) => f.required && map[f.key] == null);
  const header = grid?.[headerRow] ?? [];

  const doImport = (replace: boolean) => {
    if (kind === "products") s.upsertProducts(parsed as ReturnType<typeof toProducts>, replace);
    else s.upsertRetailers(parsed as ReturnType<typeof toRetailers>, replace);
    toast(`✓ ${parsed.length} ${kind === "products" ? L("सामान", "products") : L("दुकानें", "shops")} ${L("जुड़ गए", "imported")}`);
    setGrid(null);
    if (first && kind === "products") setKind("retailers");
  };
  const download = () => {
    const blob = new Blob([template(kind)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `voicekhata-${kind}-template.csv`; a.click();
  };

  return (
    <div className="space-y-4 pt-2 lg:max-w-4xl">
      <div className="flex items-center gap-3">
        <Khatu state={busy ? "thinking" : grid ? "happy" : "idle"} size={64} />
        <div>
          <h1 className="text-2xl font-extrabold">{L("डेटा इम्पोर्ट", "Import data")}</h1>
          <p className="text-sm text-ink-3">{s.products.length} {L("सामान", "products")} · {s.retailers.length} {L("दुकानें", "shops")}</p>
        </div>
      </div>

      <div className="flex rounded-2xl border border-line bg-card p-1 font-bold">
        {(["products", "retailers"] as const).map((k) => (
          <button key={k} onClick={() => { setKind(k); setGrid(null); }} className={`flex-1 rounded-xl py-2 ${kind === k ? "bg-ink text-white" : "text-ink-2"}`}>
            {k === "products" ? L("सामान / रेट लिस्ट", "Products / rates") : L("दुकानें / पार्टी", "Shops / parties")}
          </button>
        ))}
      </div>

      {!grid && (
        <div className="grid gap-3">
          <button onClick={() => fileRef.current?.click()} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4 text-left">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-leaf-2 text-leaf"><Icon name="upload" /></span>
            <span><b className="block">Excel / CSV / Tally</b><span className="text-sm text-ink-3">{L("Tally: Display → Stock Summary / Ledger → Export → Excel", "Tally: Stock Summary or Ledgers → Export → Excel")}</span></span>
          </button>
          <button onClick={() => photoRef.current?.click()} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4 text-left">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-indigo/10 text-indigo"><Icon name="camera" /></span>
            <span><b className="block">{L("रेट लिस्ट की फ़ोटो", "Photo of a rate list")}</b><span className="text-sm text-ink-3">{L("हिंदी + English, फ़ोन में ही पढ़ा जाता है", "Hindi + English, read on the phone itself")}</span></span>
          </button>
          <button onClick={download} className="text-sm font-semibold text-saffron">{L("खाली टेम्पलेट डाउनलोड करें (CSV)", "Download a blank template (CSV)")}</button>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,text/csv" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={photoRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      )}
      {busy && <Card className="text-center font-semibold text-indigo">{busy}</Card>}

      {grid && (
        <>
          <Card>
            <p className="mb-2 text-sm font-bold">{L("कॉलम मिलाइए", "Match columns")} <span className="font-normal text-ink-3">· {L("हेडर लाइन", "header row")} {headerRow + 1}</span></p>
            <div className="grid grid-cols-2 gap-2">
              {FIELDS[kind].map((f) => (
                <label key={f.key} className="text-xs">
                  <span className={`font-semibold ${f.required && map[f.key] == null ? "text-khata" : "text-ink-2"}`}>{f.label}{f.required ? " *" : ""}</span>
                  <select value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value === "" ? undefined! : Number(e.target.value) })} className="mt-0.5 w-full rounded-lg border border-line bg-paper px-2 py-1.5 text-sm">
                    <option value="">—</option>
                    {header.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </Card>
          <Card>
            <p className="mb-2 text-sm font-bold">{L("झलक", "Preview")} · {parsed.length} {L("लाइन", "rows")}</p>
            <ul className="divide-y divide-line text-sm">
              {parsed.slice(0, 8).map((x) => (
                <li key={x.id} className="flex justify-between gap-2 py-1.5">
                  <span className="min-w-0 truncate font-semibold">{x.name}</span>
                  <span className="shrink-0 text-ink-2 num">
                    {"price" in x ? `${inr(x.price)}/${x.unit} · ${x.gst}% · ${x.stock}` : [x.area, x.phone, x.gstin].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
            {parsed.length > 8 && <p className="pt-1 text-xs text-ink-3">+{parsed.length - 8} {L("और", "more")}</p>}
          </Card>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setGrid(null)} className="rounded-2xl border border-line bg-card py-3 font-bold">{L("रद्द", "Cancel")}</button>
            <button disabled={!!missing.length || !parsed.length} onClick={() => doImport(false)} className="rounded-2xl bg-leaf py-3 font-bold text-white disabled:opacity-40">{L("जोड़िए", "Add / update")}</button>
          </div>
          <button disabled={!!missing.length || !parsed.length} onClick={() => confirm(L("पुरानी लिस्ट हटाकर यही रखें?", "Replace the whole list with this file?")) && doImport(true)} className="w-full text-sm font-semibold text-khata disabled:opacity-40">
            {L("पूरी लिस्ट बदलिए", "Replace entire list")}
          </button>
        </>
      )}
      {first && !grid && s.products.length > 0 && s.retailers.length > 0 && (
        <Link href="/order" className="block rounded-2xl bg-ink py-3.5 text-center text-lg font-bold text-white">{L("तैयार! पहला ऑर्डर बोलिए →", "All set! Speak your first order →")}</Link>
      )}
    </div>
  );
}
