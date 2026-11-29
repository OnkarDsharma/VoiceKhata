"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Khatu } from "@/components/Khatu";
import { Icon, Skeleton, toast, Toaster, useHydrated } from "@/components/ui";
import { STATES, validateGstin } from "@/lib/gst";
import { useStore } from "@/lib/store";
import { parseJoinCode, syncNow, useIntegrations } from "@/lib/sync";

type Step = "choose" | "setup" | "join";

export default function Welcome() {
  const ready = useHydrated();
  const router = useRouter();
  const s = useStore();
  const integ = useIntegrations();
  const [step, setStep] = useState<Step>("choose");
  const lang = s.lang;
  const L = (hi: string, en: string) => (lang === "hi" ? hi : en);

  if (!ready) return <Skeleton />;

  const demo = () => { s.startDemo(); router.replace("/"); };

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 py-6">
      <Toaster />
      <div className="flex items-center justify-between">
        <span className="font-display text-2xl text-saffron">VoiceKhata</span>
        <div className="flex rounded-full border border-line bg-card p-0.5 text-xs font-bold">
          {(["hi", "en"] as const).map((l) => (
            <button key={l} onClick={() => s.setLang(l)} aria-pressed={lang === l} className={`rounded-full px-3 py-1 ${lang === l ? "bg-ink text-white" : "text-ink-2"}`}>{l === "hi" ? "हिं" : "EN"}</button>
          ))}
        </div>
      </div>

      {step === "choose" && (
        <section className="rise mt-6 text-center">
          <Khatu state="happy" size={150} />
          <h1 className="mt-3 text-3xl font-extrabold leading-tight">{L("बोलो, बिल बनाओ", "Speak. Bill. Done.")}</h1>
          <p className="mt-2 text-ink-2">{L("ऑर्डर, बिल, स्टॉक और उधार — सब आवाज़ से। हिंदी, Hinglish में।", "Orders, GST bills, stock and udhaar — all by voice, in Hindi or Hinglish.")}</p>
          <div className="mt-6 space-y-3 text-left">
            <Choice icon="play" title={L("डेमो देखिए", "Try the demo")} sub={L("Rajesh Traders, इंदौर — 15 दुकानें, 30 सामान", "Rajesh Traders, Indore — 15 shops, 30 products")} onClick={demo} primary />
            <Choice icon="book" title={L("अपना बिज़नेस शुरू कीजिए", "Set up my business")} sub={L("GSTIN, सामान की लिस्ट (Excel / Tally / फ़ोटो)", "GSTIN, catalogue from Excel / Tally / photo")} onClick={() => setStep("setup")} />
            <Choice icon="users" title={L("टीम में जुड़िए", "Join my team")} sub={L("मालिक से मिला कोड डालिए", "Enter the code from your owner")} onClick={() => setStep("join")} disabled={!integ.sync} note={!integ.sync ? L("क्लाउड सिंक इस सर्वर पर बंद है", "Cloud sync isn't enabled on this server") : undefined} />
          </div>
        </section>
      )}
      {step === "setup" && <Setup onBack={() => setStep("choose")} onDone={() => router.replace("/import?first=1")} />}
      {step === "join" && <Join onBack={() => setStep("choose")} onDone={() => router.replace("/")} />}
    </main>
  );
}

function Choice({ icon, title, sub, onClick, primary, disabled, note }: { icon: string; title: string; sub: string; onClick: () => void; primary?: boolean; disabled?: boolean; note?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} className={`flex w-full items-center gap-3 rounded-2xl p-4 text-left disabled:opacity-50 ${primary ? "bg-ink text-white shadow-lg" : "border border-line bg-card"}`}>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${primary ? "bg-marigold" : "bg-marigold-2 text-saffron"}`}><Icon name={icon} /></span>
      <span className="flex-1">
        <b className="block text-lg leading-tight">{title}</b>
        <span className={`text-sm ${primary ? "opacity-75" : "text-ink-3"}`}>{note ?? sub}</span>
      </span>
      <Icon name="arrow" className="h-5 w-5 opacity-60" />
    </button>
  );
}

function Field({ label, value, onChange, placeholder, error, hint, inputMode, maxLength }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; error?: string; hint?: string; inputMode?: "numeric" | "text"; maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-ink-2">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode} maxLength={maxLength}
        className={`mt-0.5 w-full rounded-xl border bg-card px-3 py-2.5 outline-none focus:border-marigold ${error ? "border-khata" : "border-line"}`} />
      {(error || hint) && <span className={`mt-0.5 block text-xs ${error ? "text-khata" : "text-ink-3"}`}>{error ?? hint}</span>}
    </label>
  );
}

function Setup({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const s = useStore();
  const L = (hi: string, en: string) => (s.lang === "hi" ? hi : en);
  const [f, setF] = useState({ name: "", owner: "", gstin: "", address: "", city: "", pin: "", upi: "", ownerPin: "" });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: k === "gstin" ? v.toUpperCase().replace(/\s/g, "") : v });
  const g = f.gstin ? validateGstin(f.gstin) : null;
  const gErr = g && !g.ok ? ({ format: L("GSTIN 15 अक्षर का होता है, जैसे 23ABCDE1234F1Z5", "GSTIN is 15 characters, e.g. 23ABCDE1234F1Z5"), state: L("राज्य कोड गलत", "Unknown state code"), checksum: L("आखिरी अक्षर (checksum) मेल नहीं खाता — दोबारा जाँचिए", "Check digit doesn't match — please re-check"), empty: "" } as Record<string, string>)[g.reason!] : undefined;
  const valid = f.name.trim() && f.owner.trim() && g?.ok && /^\d{4}$/.test(f.ownerPin) && /^[\w.-]+@[\w]+$/.test(f.upi);

  const submit = () => {
    if (!valid || !g?.stateCode) return;
    s.startLive(
      { name: f.name.trim(), owner: f.owner.trim(), gstin: f.gstin, stateCode: g.stateCode, address: f.address.trim(), city: f.city.trim(), pin: f.pin.trim(), phone: "", upi: f.upi.trim() },
      { name: f.owner.trim(), pin: f.ownerPin },
    );
    toast(L("बिज़नेस बन गया! अब सामान की लिस्ट डालिए", "Business created! Now add your catalogue"));
    onDone();
  };

  return (
    <section className="rise mt-4 space-y-3">
      <button onClick={onBack} className="text-sm font-semibold text-ink-3">← {L("वापस", "Back")}</button>
      <div className="flex items-center gap-3">
        <Khatu state="listening" size={70} />
        <h1 className="text-2xl font-extrabold">{L("आपका बिज़नेस", "Your business")}</h1>
      </div>
      <Field label={L("फ़र्म का नाम", "Business name")} value={f.name} onChange={set("name")} placeholder="Sharma Distributors" />
      <Field label={L("मालिक का नाम", "Owner name")} value={f.owner} onChange={set("owner")} placeholder="Rajesh" />
      <Field label="GSTIN" value={f.gstin} onChange={set("gstin")} placeholder="23ABCDE1234F1Z5" maxLength={15} error={gErr}
        hint={g?.ok ? `✓ ${STATES[g.stateCode!]}` : L("राज्य अपने-आप GSTIN से पता चलेगा", "State is read from the GSTIN")} />
      <Field label={L("पता", "Address")} value={f.address} onChange={set("address")} placeholder="12, Siyaganj Main Road" />
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("शहर", "City")} value={f.city} onChange={set("city")} placeholder="Indore" />
        <Field label="PIN code" value={f.pin} onChange={(v) => set("pin")(v.replace(/\D/g, ""))} inputMode="numeric" maxLength={6} placeholder="452007" />
      </div>
      <Field label="UPI ID" value={f.upi} onChange={set("upi")} placeholder="business@okhdfcbank" hint={L("बिल पर QR इसी से बनेगा", "Bills will carry a QR for this UPI ID")} />
      <Field label={L("आपका 4 अंकों का PIN", "Your 4-digit PIN")} value={f.ownerPin} onChange={(v) => set("ownerPin")(v.replace(/\D/g, ""))} inputMode="numeric" maxLength={4} hint={L("फ़ोन खोलने के लिए", "Unlocks the app on shared phones")} />
      <button onClick={submit} disabled={!valid} className="w-full rounded-2xl bg-leaf py-3.5 text-lg font-bold text-white disabled:opacity-40">{L("आगे बढ़िए →", "Continue →")}</button>
    </section>
  );
}

function Join({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const s = useStore();
  const L = (hi: string, en: string) => (s.lang === "hi" ? hi : en);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const join = async () => {
    const w = parseJoinCode(code);
    if (!w) { toast(L("कोड सही नहीं है", "That code isn't valid"), "warn"); return; }
    setBusy(true);
    // start from an empty live workspace, then pull everything from the cloud
    s.startLive({ ...s.distributor, name: "…" }, { name: "temp", pin: "0000" });
    useStore.setState({ users: [], currentUserId: null });
    s.setWorkspace(w);
    const r = await syncNow();
    setBusy(false);
    if (!r.ok) { toast(`Sync: ${r.error}`, "warn"); useStore.getState().reset(); return; }
    toast(L(`जुड़ गए! ${r.pulled} रिकॉर्ड आए`, `Joined! ${r.pulled} records downloaded`));
    onDone();
  };
  return (
    <section className="rise mt-4 space-y-3">
      <button onClick={onBack} className="text-sm font-semibold text-ink-3">← {L("वापस", "Back")}</button>
      <div className="flex items-center gap-3">
        <Khatu state="idle" size={70} />
        <h1 className="text-2xl font-extrabold">{L("टीम में जुड़िए", "Join your team")}</h1>
      </div>
      <p className="text-sm text-ink-2">{L("मालिक के फ़ोन पर: और → टीम → जोड़ने का कोड", "On the owner's phone: More → Team → Join code")}</p>
      <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={3} placeholder="ws_xxxxxxxx.xxxxxxxx" className="w-full rounded-xl border border-line bg-card p-3 font-mono text-sm outline-none focus:border-marigold" />
      <button onClick={join} disabled={busy || !code.trim()} className="w-full rounded-2xl bg-ink py-3.5 text-lg font-bold text-white disabled:opacity-40">{busy ? "…" : L("जुड़िए", "Join")}</button>
    </section>
  );
}
